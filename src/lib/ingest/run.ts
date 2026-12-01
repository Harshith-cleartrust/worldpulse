import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { buildClassifier } from "./classify";
import { fetchGdelt } from "./gdelt";
import { fetchNewsApi } from "./newsapi";
import { CLUSTER_THRESHOLD, canonicalUrl, contentFingerprint, jaccard, normalizedTitle, sha1, titleTokens } from "./normalize";
import { fetchFeed } from "./rss";
import { aiConfigured, summarize } from "./summarize";
import type { FetchOutcome, RawArticle } from "./types";

const MAX_AGE_MS = 3 * 24 * 3600e3;     // older items are not stored, so old stories never enter the feed as new
const FUTURE_SKEW_MS = 2 * 3600e3;      // items dated in the future are rejected
const CLUSTER_WINDOW_MS = 48 * 3600e3;
const LOCK_MS = 5 * 60e3;               // a claimed provider is released after 5 minutes even if a worker dies
const MAX_BACKOFF_SEC = 30 * 60;
const MAX_SUMMARIES_PER_RUN = 15;
const num = (v: string | undefined, d: number) => (v && Number.isFinite(+v) && +v > 0 ? +v : d);

interface ProviderDef { key: string; label: string; intervalSec: number; fetch: (s: { etag: string | null; lastModified: string | null }) => Promise<FetchOutcome> }

/** Providers come from configuration and the database (feeds), never from hardcoded articles. */
async function providerDefs(): Promise<ProviderDef[]> {
  const enabled = new Set((process.env.INGEST_PROVIDERS ?? "gdelt,rss,newsapi").split(",").map(s => s.trim()));
  const [leaders, feeds] = await Promise.all([
    prisma.leader.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    prisma.newsSource.findMany({ where: { enabled: true, feedUrl: { not: null } } })
  ]);
  const queries = leaders.map(l => ({ label: l.slug, query: l.newsQuery }));
  const defs: ProviderDef[] = [];
  if (enabled.has("gdelt") && queries.length)
    defs.push({ key: "gdelt", label: "GDELT", intervalSec: num(process.env.GDELT_INTERVAL_SEC, 300), fetch: () => fetchGdelt(queries) });
  if (enabled.has("newsapi") && process.env.NEWSAPI_KEY && queries.length)
    defs.push({ key: "newsapi", label: "NewsAPI", intervalSec: num(process.env.NEWSAPI_INTERVAL_SEC, 2700), fetch: () => fetchNewsApi(queries) });
  if (enabled.has("rss"))
    for (const f of feeds) {
      const urls = f.feedUrl!.split(/\n+/).map(s => s.trim()).filter(Boolean);
      for (const [i, feedUrl] of urls.entries())
        defs.push({
          key: urls.length === 1 ? `rss:${f.domain}` : `rss:${f.domain}:${i + 1}`,
          label: urls.length === 1 ? f.name : `${f.name} (${i + 1})`,
          intervalSec: num(process.env.RSS_INTERVAL_SEC, 120),
          fetch: s => fetchFeed({ name: f.name, domain: f.domain, feedUrl }, s)
        });
    }
  return defs;
}

/** Official government domains → leader slug. Posts from these count even without naming the leader. */
export const OFFICIAL_LEADER_DOMAINS: Record<string, string> = {
  "whitehouse.gov": "trump",
  "en.kremlin.ru": "putin",
  "kremlin.ru": "putin",
  "pib.gov.in": "modi",
  "pmindia.gov.in": "modi",
  "mea.gov.in": "modi"
};

export interface TickResult {
  logId: string; status: string; providers: string[]; fetched: number; inserted: number; duplicates: number; updated: number;
  irrelevant: number; summarized: number; errors: { provider: string; message: string }[]; insertedIds: string[];
}

/**
 * One scheduler tick: claims every provider that is due (row-level lock, safe with several workers or cron),
 * fetches it, stores new articles and reschedules it. `force` ignores the schedule (admin "run now", CLI).
 */
export async function runTick(opts: { trigger: string; force?: boolean } = { trigger: "worker" }): Promise<TickResult | { skipped: string }> {
  const defs = await providerDefs();
  const now = new Date();
  await prisma.$transaction([
    prisma.providerState.updateMany({ where: { key: { notIn: defs.map(d => d.key) } }, data: { enabled: false } }),
    ...defs.map(d => prisma.providerState.upsert({
      where: { key: d.key }, update: { label: d.label, intervalSec: d.intervalSec, enabled: true },
      create: { key: d.key, label: d.label, intervalSec: d.intervalSec }
    }))
  ]);
  if (!defs.length) return { skipped: "no providers configured" };

  // Claim due providers atomically
  const claimed: ProviderDef[] = [];
  for (const d of defs) {
    const r = await prisma.providerState.updateMany({
      where: { key: d.key, ...(opts.force ? {} : { nextRunAt: { lte: now } }), OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
      data: { lockedUntil: new Date(Date.now() + LOCK_MS), lastAttemptAt: now }
    });
    if (r.count === 1) claimed.push(d);
  }
  if (!claimed.length) return { skipped: "no provider is due yet" };

  const log = await prisma.ingestionLog.create({ data: { trigger: opts.trigger, providers: claimed.map(c => c.key) } });
  const ctx = await buildContext();
  const errors: { provider: string; message: string }[] = [];
  const totals = { fetched: 0, inserted: 0, duplicates: 0, updated: 0, irrelevant: 0 };
  const insertedIds: string[] = [];
  const toSummarize: { id: string; title: string; description: string }[] = [];
  let succeeded = 0;
  let chain: Promise<unknown> = Promise.resolve(); // storage is serialized so dedupe and clustering stay consistent

  const runOne = async (d: ProviderDef) => {
    const state = await prisma.providerState.findUnique({ where: { key: d.key } });
    try {
      const out = await d.fetch({ etag: state?.etag ?? null, lastModified: state?.lastModified ?? null });
      const stats = await (chain = chain.then(() => processItems(out.items, ctx))) as Stats;
      totals.fetched += out.items.length; totals.inserted += stats.inserted; totals.duplicates += stats.duplicates;
      totals.updated += stats.updated; totals.irrelevant += stats.irrelevant;
      insertedIds.push(...stats.newIds.map(n => n.id)); toSummarize.push(...stats.newIds.filter(n => n.description) as typeof toSummarize);
      if (out.warning) errors.push({ provider: d.key, message: out.warning });
      succeeded++;
      await prisma.providerState.update({ where: { key: d.key }, data: {
        lockedUntil: null, lastSuccessAt: new Date(), lastError: out.warning ?? null, consecutiveFailures: 0,
        lastItemCount: out.items.length, etag: out.etag ?? null, lastModified: out.lastModified ?? null,
        nextRunAt: new Date(Date.now() + d.intervalSec * 1000)
      } });
    } catch (e) {
      const message = (e as Error).message.slice(0, 400);
      errors.push({ provider: d.key, message });
      const fails = (state?.consecutiveFailures ?? 0) + 1;
      await prisma.providerState.update({ where: { key: d.key }, data: {
        lockedUntil: null, lastError: message, consecutiveFailures: fails,
        nextRunAt: new Date(Date.now() + Math.min(d.intervalSec * 2 ** Math.min(fails - 1, 6), MAX_BACKOFF_SEC) * 1000)
      } });
    }
  };

  const queue = [...claimed];
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => { for (let d = queue.shift(); d; d = queue.shift()) await runOne(d); }));

  let summarized = 0;
  if (aiConfigured()) {
    for (const n of toSummarize.slice(-MAX_SUMMARIES_PER_RUN)) {
      try {
        const s = await summarize(n.title, n.description);
        if (s) { await prisma.article.update({ where: { id: n.id }, data: { aiSummary: s, aiModel: process.env.AI_MODEL, summaryStatus: "PENDING_REVIEW" } }); summarized++; }
      } catch (e) { errors.push({ provider: "ai", message: (e as Error).message }); break; }
    }
  }

  const status = succeeded === claimed.length && !errors.length ? "SUCCESS" : succeeded > 0 ? "PARTIAL" : "FAILED";
  await prisma.ingestionLog.update({ where: { id: log.id }, data: {
    finishedAt: new Date(), status, ...totals, summarized, errors: errors as unknown as Prisma.InputJsonValue
  } });
  return { logId: log.id, status, providers: claimed.map(c => c.key), ...totals, summarized, errors, insertedIds };
}

/** Back-compat: run every provider now. */
export const runIngestion = () => runTick({ trigger: "cli", force: true });

type Ctx = Awaited<ReturnType<typeof buildContext>>;
interface Stats { inserted: number; duplicates: number; updated: number; irrelevant: number; newIds: { id: string; title: string; description?: string }[] }

async function buildContext() {
  const [leaders, countries, categories, recent] = await Promise.all([
    prisma.leader.findMany({ where: { active: true } }), prisma.country.findMany(), prisma.category.findMany(),
    prisma.article.findMany({ where: { publishedAt: { gt: new Date(Date.now() - CLUSTER_WINDOW_MS) }, isLead: true }, select: { id: true, title: true, clusterKey: true } })
  ]);
  return {
    classify: buildClassifier(
      leaders.map(l => ({ id: l.id, slug: l.slug, countryCode: l.countryCode, keywords: l.keywords, contextTerms: l.contextTerms })),
      countries.map(c => ({ code: c.code, aliases: c.aliases })),
      categories.map(c => ({ slug: c.slug, keywords: c.keywords })),
      OFFICIAL_LEADER_DOMAINS
    ),
    pool: recent.map(r => ({ ...r, tokens: titleTokens(r.title) }))
  };
}

/** Classify, dedupe and store provider items. Existing articles only get metadata updates; publishedAt is never changed. */
export async function processItems(items: RawArticle[], ctx: Ctx): Promise<Stats> {
  const s: Stats = { inserted: 0, duplicates: 0, updated: 0, irrelevant: 0, newIds: [] };
  const sorted = [...items].sort((a, b) => +a.publishedAt - +b.publishedAt); // first-published becomes the story lead
  for (const a of sorted) {
    const age = Date.now() - +a.publishedAt;
    if (!(age <= MAX_AGE_MS && age >= -FUTURE_SKEW_MS)) { s.irrelevant++; continue; }
    const c = ctx.classify(a.title, a.description, a.sourceDomain);
    if (!c) { s.irrelevant++; continue; }

    const urlHash = sha1(canonicalUrl(a.url));
    const titleHash = sha1(normalizedTitle(a.title));
    const fingerprint = contentFingerprint(a.title, a.description);
    const source = await prisma.newsSource.upsert({ where: { domain: a.sourceDomain }, update: {}, create: { domain: a.sourceDomain, name: a.sourceName } });

    const existing = await prisma.article.findFirst({
      where: { OR: [{ urlHash }, ...(a.providerId ? [{ providerId: a.providerId, sourceId: source.id }] : []), { sourceId: source.id, titleHash }, { fingerprint }] },
      select: { id: true, urlHash: true, title: true, description: true, imageUrl: true, sourceUpdated: true }
    });
    if (existing) {
      const data: Prisma.ArticleUpdateInput = {};
      if (a.description && a.description !== existing.description && a.description.length >= (existing.description?.length ?? 0)) data.description = a.description;
      if (a.imageUrl && !existing.imageUrl) data.imageUrl = a.imageUrl;
      if (a.sourceUpdated && (!existing.sourceUpdated || +a.sourceUpdated > +existing.sourceUpdated)) data.sourceUpdated = a.sourceUpdated;
      if (existing.urlHash === urlHash && a.title !== existing.title) data.title = a.title; // publisher edited the headline
      if (Object.keys(data).length) { await prisma.article.update({ where: { id: existing.id }, data }); s.updated++; }
      else s.duplicates++;
      continue;
    }

    const tokens = titleTokens(a.title);
    let best: Ctx["pool"][number] | null = null, bestScore = 0;
    for (const p of ctx.pool) { const sc = jaccard(tokens, p.tokens); if (sc > bestScore) { bestScore = sc; best = p; } }
    const joins = best && bestScore >= CLUSTER_THRESHOLD ? best : null;
    const clusterKey = joins ? joins.clusterKey : urlHash.slice(0, 16);
    try {
      const created = await prisma.article.create({ data: {
        url: a.url, urlHash, providerId: a.providerId, fingerprint, titleHash, clusterKey, isLead: !joins,
        title: a.title, description: a.description, imageUrl: a.imageUrl, language: a.language,
        publishedAt: a.publishedAt, sourceUpdated: a.sourceUpdated, provider: a.provider, sourceId: source.id,
        leaders: { connect: c.leaderIds.map(id => ({ id })) }, countries: { connect: c.countryCodes.map(code => ({ code })) },
        categories: { connect: c.categorySlugs.map(slug => ({ slug })) }
      } });
      s.inserted++;
      if (joins) await prisma.article.update({ where: { id: joins.id }, data: { coverage: { increment: 1 } } });
      else ctx.pool.push({ id: created.id, title: a.title, clusterKey, tokens });
      s.newIds.push({ id: created.id, title: a.title, description: a.description && a.description.length > 80 ? a.description : undefined });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") s.duplicates++;
      else throw e;
    }
  }
  return s;
}

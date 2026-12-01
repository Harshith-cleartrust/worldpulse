/* End-to-end verification against REAL providers and your database. Run where the server has internet access:
     npm run verify                      # steps 1-6, then waits up to 6 min for the worker (7-8)
     SITE_URL=https://your.site npm run verify   # also checks the live update stream (9)
   Options: VERIFY_WAIT_MIN=10. Exits non-zero if any step fails. Nothing here creates or uses sample articles. */
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { fetchGdelt } from "../src/lib/ingest/gdelt";
import { canonicalUrl, sha1 } from "../src/lib/ingest/normalize";
import { fetchFeed } from "../src/lib/ingest/rss";
import { OFFICIAL_LEADER_DOMAINS, processItems } from "../src/lib/ingest/run";
import { buildClassifier } from "../src/lib/ingest/classify";
import { titleTokens } from "../src/lib/ingest/normalize";
import { getNews } from "../src/lib/queries";
import type { RawArticle } from "../src/lib/ingest/types";

type R = { step: string; ok: boolean | null; detail: string };
const results: R[] = [];
const rec = (step: string, ok: boolean | null, detail: string) => { results.push({ step, ok, detail }); console.log(`${ok === null ? "…  " : ok ? "PASS" : "FAIL"}  ${step}: ${detail}`); };
const WAIT_MS = (Number(process.env.VERIFY_WAIT_MIN) || 6) * 60e3;

async function main() {
  const t0 = new Date();
  const leaders = await prisma.leader.findMany({ where: { active: true } });
  const feeds = await prisma.newsSource.findMany({ where: { enabled: true, feedUrl: { not: null } } });
  if (!leaders.length) throw new Error("No leaders in the database. Run `npm run db:seed` first.");

  // 1-2. Real provider requests
  const raw: RawArticle[] = [];
  try {
    const g = await fetchGdelt(leaders.map(l => ({ label: l.slug, query: l.newsQuery })));
    raw.push(...g.items);
    rec("1. External provider request (GDELT)", true, `${g.items.length} items returned${g.warning ? `; warning: ${g.warning}` : ""}`);
  } catch (e) { rec("1. External provider request (GDELT)", false, (e as Error).message); }
  let feedOk = 0;
  for (const f of feeds) {
    try { const o = await fetchFeed({ name: f.name, domain: f.domain, feedUrl: f.feedUrl! }, {}); raw.push(...o.items); feedOk++; console.log(`      feed ${f.name}: ${o.items.length} items`); }
    catch (e) { console.log(`      feed ${f.name}: FAILED ${(e as Error).message}`); }
  }
  rec("1. External provider request (RSS feeds)", feedOk > 0, `${feedOk} of ${feeds.length} feeds responded`);

  // 2-5. Store through the same code path the worker uses
  const [countries, categories, recent] = await Promise.all([prisma.country.findMany(), prisma.category.findMany(),
    prisma.article.findMany({ where: { isLead: true, publishedAt: { gt: new Date(Date.now() - 48 * 3600e3) } }, select: { id: true, title: true, clusterKey: true } })]);
  const classify = buildClassifier(leaders.map(l => ({ id: l.id, slug: l.slug, countryCode: l.countryCode, keywords: l.keywords, contextTerms: l.contextTerms })),
    countries.map(c => ({ code: c.code, aliases: c.aliases })), categories.map(c => ({ slug: c.slug, keywords: c.keywords })), OFFICIAL_LEADER_DOMAINS);
  const ctx = { classify, pool: recent.map(r => ({ ...r, tokens: titleTokens(r.title) })) };
  const relevant = raw.filter(a => classify(a.title, a.description, a.sourceDomain) && Date.now() - +a.publishedAt < 3 * 24 * 3600e3);
  if (!relevant.length) { rec("2. Real article retrieved", false, `${raw.length} items fetched, none about a tracked leader in the last 3 days`); return; }
  const sample = relevant.sort((a, b) => +b.publishedAt - +a.publishedAt)[0];
  rec("2. Real article retrieved", true, `"${sample.title}" (${sample.sourceName}, ${sample.url})`);

  const first = await processItems(raw, ctx);
  const row = await prisma.article.findUnique({ where: { urlHash: sha1(canonicalUrl(sample.url)) }, include: { leaders: true } })
    ?? await prisma.article.findFirst({ where: { title: sample.title }, include: { leaders: true } });
  rec("4. Stored in PostgreSQL", !!row, row ? `article ${row.id} (this run: ${first.inserted} new, ${first.duplicates} already stored, ${first.updated} updated)` : "not found after storing");
  if (!row) return;
  rec("3. Original publication date preserved", +row.publishedAt === +sample.publishedAt, `provider ${sample.publishedAt.toISOString()} · stored ${row.publishedAt.toISOString()}`);
  const expected = leaders.filter(l => classify(sample.title, sample.description, sample.sourceDomain)!.leaderIds.includes(l.id));
  const inTracker = await Promise.all(expected.map(async l => (await getNews({ leader: l.slug, take: 50 })).items.some(i => i.id === row.id || i.related.some(r => r.id === row.id))));
  rec("5. Appears in the correct tracker", inTracker.every(Boolean), expected.map((l, i) => `${l.slug}: ${inTracker[i] ? "yes" : "no"}`).join(", "));

  // 6. Duplicate protection
  const before = await prisma.article.count();
  const second = await processItems(raw, ctx);
  const after = await prisma.article.count();
  rec("6. Duplicate not inserted", second.inserted === 0 && after === before, `second pass: ${second.inserted} inserted, ${second.duplicates} duplicates, ${second.updated} metadata updates; rows ${before} → ${after}`);

  // 7-9. Background worker and live updates
  const tWait = new Date();
  const stream = process.env.SITE_URL ? watchStream(`${process.env.SITE_URL.replace(/\/$/, "")}/api/stream?since=${tWait.toISOString()}`) : null;
  console.log(`      waiting up to ${WAIT_MS / 60e3} min for the background worker…`);
  let run = null, fresh = null;
  for (const end = Date.now() + WAIT_MS; Date.now() < end && !(run && fresh); ) {
    run ??= await prisma.ingestionLog.findFirst({ where: { trigger: { in: ["worker", "cron"] }, startedAt: { gt: t0 }, finishedAt: { not: null } }, orderBy: { startedAt: "asc" } });
    fresh ??= await prisma.article.findFirst({ where: { fetchedAt: { gt: tWait } }, orderBy: { fetchedAt: "asc" }, include: { source: true } });
    if (!(run && fresh)) await new Promise(r => setTimeout(r, 10_000));
  }
  rec("7. Background job ran again automatically", !!run, run ? `${run.trigger} run at ${run.startedAt.toISOString()} (${run.status})` : "no worker/cron run seen. Is `npm run worker` running against this database?");
  rec("8. Newly published article appeared automatically", fresh ? true : null,
    fresh ? `"${fresh.title}" (${fresh.source.name}, published ${fresh.publishedAt.toISOString()}, stored ${fresh.fetchedAt.toISOString()})`
          : "no new article was published by the sources during the wait. Inconclusive, not a failure: rerun with VERIFY_WAIT_MIN=15");
  if (stream) {
    const ev = await Promise.race([stream, new Promise<null>(r => setTimeout(() => r(null), 5000))]);
    rec("9. Frontend update stream delivered the new article", ev ? true : fresh ? false : null, ev ? `SSE 'articles' event: ${ev}` : fresh ? "no SSE event received" : "nothing new to deliver during the wait");
  } else rec("9. Frontend update stream", null, "skipped: set SITE_URL to check the deployed site's /api/stream");
}

async function watchStream(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: { Accept: "text/event-stream" } });
    const reader = res.body!.getReader(); const dec = new TextDecoder(); let buf = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) return null;
      buf += dec.decode(value, { stream: true });
      const m = /event: articles\ndata: (.+)\n/.exec(buf);
      if (m) { reader.cancel().catch(() => {}); const j = JSON.parse(m[1]); return `${j.count} new: "${j.items[0]?.title}"`; }
    }
  } catch (e) { return null; }
}

main().catch(e => { rec("verification", false, (e as Error).message); })
  .finally(async () => {
    await prisma.$disconnect();
    const failed = results.filter(r => r.ok === false).length, unknown = results.filter(r => r.ok === null).length;
    console.log(`\n${results.length - failed - unknown} passed, ${failed} failed, ${unknown} inconclusive/skipped`);
    process.exit(failed ? 1 : 0);
  });

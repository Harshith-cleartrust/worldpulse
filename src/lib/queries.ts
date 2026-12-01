import { Prisma } from "@prisma/client";
import { prisma } from "./db";

export interface NewsFilter {
  leader?: string; country?: string; category?: string; q?: string;
  countriesAll?: string[]; excludeId?: string;
  from?: string; to?: string; sort?: "latest" | "relevance"; page?: number; take?: number;
}

export const articleInclude = {
  source: true, leaders: { select: { slug: true, name: true } },
  countries: { select: { code: true, name: true } }, categories: { select: { slug: true, name: true } }
} satisfies Prisma.ArticleInclude;
export type ArticleWithRelations = Prisma.ArticleGetPayload<{ include: typeof articleInclude }>;

export async function getNews(f: NewsFilter) {
  const take = Math.min(f.take ?? 20, 50);
  const page = Math.max(1, f.page ?? 1);
  const where: Prisma.ArticleWhereInput = {
    isLead: true, hidden: false,
    // Current affairs feed is leader-scoped: every story must be linked to at least one tracked leader.
    leaders: f.leader ? { some: { slug: f.leader } } : { some: {} },
    ...(f.country && { countries: { some: { code: f.country } } }),
    ...(f.category && { categories: { some: { slug: f.category } } }),
    ...(f.countriesAll?.length && { AND: f.countriesAll.map(code => ({ countries: { some: { code } } })) }),
    ...(f.excludeId && { id: { not: f.excludeId } }),
    ...(f.q && { OR: [{ title: { contains: f.q, mode: "insensitive" } }, { description: { contains: f.q, mode: "insensitive" } }] }),
    ...((f.from || f.to) && { publishedAt: {
      ...(f.from && { gte: new Date(f.from) }),
      ...(f.to && { lte: new Date(new Date(f.to).getTime() + 86400e3 - 1) })
    } })
  };
  const orderBy: Prisma.ArticleOrderByWithRelationInput[] =
    f.sort === "relevance" ? [{ coverage: "desc" }, { publishedAt: "desc" }] : [{ publishedAt: "desc" }];
  const [items, total] = await Promise.all([
    prisma.article.findMany({ where, orderBy, take, skip: (page - 1) * take, include: articleInclude }),
    prisma.article.count({ where })
  ]);
  // Related coverage for each story
  const multi = items.filter(i => i.coverage > 1).map(i => i.clusterKey);
  const related = multi.length
    ? await prisma.article.findMany({
        where: { clusterKey: { in: multi }, isLead: false, hidden: false },
        orderBy: { publishedAt: "asc" }, select: { id: true, clusterKey: true, url: true, title: true, publishedAt: true, source: { select: { name: true } } }
      })
    : [];
  return {
    items: items.map(i => ({ ...i, related: related.filter(r => r.clusterKey === i.clusterKey) })),
    total, page, pages: Math.max(1, Math.ceil(total / take))
  };
}
export type NewsItem = Awaited<ReturnType<typeof getNews>>["items"][number];

/** A provider counts as connected if it succeeded within this many minutes. */
export const FRESH_MIN = 10;

export type FeedState = "not_configured" | "connected" | "delayed" | "provider_error";
export interface ProviderInfo { key: string; label: string; lastSuccess: string | null; lastAttempt: string | null; error: string | null; failing: boolean; fetching: boolean }
export interface FeedStatus {
  state: FeedState; fetching: boolean; lastSuccess: string | null; lastAttempt: string | null;
  latestPublished: string | null; latestFetched: string | null; providers: ProviderInfo[]; serverTime: string;
}
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** Status derived only from real provider runs. Nothing here is ever "live" without a recent successful fetch. */
export async function getStatus(leader?: string): Promise<FeedStatus> {
  const leaderWhere = { hidden: false, ...(leader && { leaders: { some: { slug: leader } } }) };
  const [rows, latestPub, latestFetch] = await Promise.all([
    prisma.providerState.findMany({ where: { enabled: true }, orderBy: { key: "asc" } }),
    prisma.article.findFirst({ where: leaderWhere, orderBy: { publishedAt: "desc" }, select: { publishedAt: true } }),
    prisma.article.findFirst({ where: leaderWhere, orderBy: { fetchedAt: "desc" }, select: { fetchedAt: true } })
  ]);
  const now = Date.now();
  const max = (ds: (Date | null)[]) => ds.reduce<Date | null>((m, d) => (d && (!m || d > m) ? d : m), null);
  const lastSuccess = max(rows.map(r => r.lastSuccessAt));
  const lastAttempt = max(rows.map(r => r.lastAttemptAt));
  const fresh = !!lastSuccess && now - +lastSuccess <= FRESH_MIN * 60e3;
  let state: FeedState;
  if (!rows.length || !lastAttempt) state = "not_configured";
  else if (fresh) state = "connected";
  else if (rows.every(r => r.consecutiveFailures > 0)) state = "provider_error";
  else state = "delayed";
  return {
    state, fetching: rows.some(r => r.lockedUntil && +r.lockedUntil > now),
    lastSuccess: iso(lastSuccess), lastAttempt: iso(lastAttempt),
    latestPublished: iso(latestPub?.publishedAt), latestFetched: iso(latestFetch?.fetchedAt),
    providers: rows.map(r => ({ key: r.key, label: r.label, lastSuccess: iso(r.lastSuccessAt), lastAttempt: iso(r.lastAttemptAt),
      error: r.lastError, failing: r.consecutiveFailures > 0, fetching: !!r.lockedUntil && +r.lockedUntil > now })),
    serverTime: new Date(now).toISOString()
  };
}

/** The top story: the most-covered story of the last 12 hours, or the newest one if none has wider coverage. */
export async function getTopStory(leader?: string) {
  const where: Prisma.ArticleWhereInput = {
    isLead: true, hidden: false,
    leaders: leader ? { some: { slug: leader } } : { some: {} }
  };
  const covered = await prisma.article.findFirst({
    where: { ...where, coverage: { gte: 2 }, publishedAt: { gt: new Date(Date.now() - 12 * 3600e3) } },
    orderBy: [{ coverage: "desc" }, { publishedAt: "desc" }], include: articleInclude
  });
  const pick = covered ?? await prisma.article.findFirst({ where, orderBy: { publishedAt: "desc" }, include: articleInclude });
  if (!pick) return null;
  const related = pick.coverage > 1
    ? await prisma.article.findMany({ where: { clusterKey: pick.clusterKey, isLead: false, hidden: false }, orderBy: { publishedAt: "asc" },
        select: { id: true, clusterKey: true, url: true, title: true, publishedAt: true, source: { select: { name: true } } } })
    : [];
  return { article: { ...pick, related }, reason: covered ? `Most covered story of the last 12 hours · ${covered.coverage} sources` : "Newest story" };
}

export interface Topic { key: string; label: string; category?: string; countries?: string[] }
export function topicsOf(leader: { topics: unknown }): Topic[] {
  const t = Array.isArray(leader.topics) ? (leader.topics as Topic[]) : [];
  return t.length ? t : [{ key: "latest", label: "Latest" }];
}

export const getLeaders = () => prisma.leader.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });

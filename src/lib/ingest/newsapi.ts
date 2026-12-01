import { httpGet } from "./http";
import { domainOf } from "./normalize";
import type { FetchOutcome, RawArticle } from "./types";

/** Optional (NEWSAPI_KEY). The free plan allows 100 requests a day and is for development only. */
export async function fetchNewsApi(queries: { label: string; query: string }[]): Promise<FetchOutcome> {
  const key = process.env.NEWSAPI_KEY!;
  const from = new Date(Date.now() - 24 * 3600e3).toISOString();
  const items: RawArticle[] = [];
  const failures: string[] = [];
  for (const q of queries) {
    try {
      const { text } = await httpGet(`https://newsapi.org/v2/everything?${new URLSearchParams({ q: q.query, language: "en", sortBy: "publishedAt", pageSize: "50", from })}`,
        { headers: { "X-Api-Key": key } });
      const body = JSON.parse(text) as { articles?: { source?: { name?: string }; title?: string; description?: string; url?: string; urlToImage?: string; publishedAt?: string }[] };
      for (const a of body.articles ?? []) {
        if (!a.url || !a.title || !a.publishedAt || a.title === "[Removed]") continue;
        const d = domainOf(a.url);
        items.push({ url: a.url, providerId: a.url, title: a.title, description: a.description ?? undefined, imageUrl: a.urlToImage ?? undefined,
          language: "en", publishedAt: new Date(a.publishedAt), sourceName: a.source?.name || d, sourceDomain: d, provider: "newsapi" });
      }
    } catch (e) {
      failures.push(`${q.label}: ${(e as Error).message}`);
    }
  }
  if (failures.length === queries.length) throw new Error(failures.join("; "));
  return { items, warning: failures.length ? failures.join("; ") : undefined };
}

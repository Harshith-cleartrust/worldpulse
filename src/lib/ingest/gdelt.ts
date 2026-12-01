import { httpGet, sleep } from "./http";
import { domainOf } from "./normalize";
import type { FetchOutcome, RawArticle } from "./types";

/** GDELT DOC 2.0 API: free, no key. Its index updates every 15 minutes; it returns headline, link and time (no body text). */
export const GDELT_ENDPOINT = "https://api.gdeltproject.org/api/v2/doc/doc";

export function parseSeenDate(s: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s); // 20251127T103000Z
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null;
}

interface GdeltArticle { url: string; title: string; seendate: string; socialimage?: string; domain?: string }

export async function fetchGdelt(queries: { label: string; query: string }[]): Promise<FetchOutcome> {
  const items: RawArticle[] = [];
  const failures: string[] = [];
  const timespan = process.env.GDELT_TIMESPAN || "3d";
  for (const [i, q] of queries.entries()) {
    if (i > 0) await sleep(6000); // GDELT asks for at most one request every 5 seconds
    const url = `${process.env.GDELT_ENDPOINT || GDELT_ENDPOINT}?${new URLSearchParams({
      query: `${q.query} sourcelang:english`, mode: "ArtList", format: "json", maxrecords: "75", sort: "DateDesc", timespan
    })}`;
    let lastErr: Error | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (attempt > 0) await sleep(6500);
        const { text } = await httpGet(url, { timeoutMs: 30000 });
        let json: { articles?: GdeltArticle[] };
        try { json = JSON.parse(text); } catch { throw new Error(`non-JSON response: ${text.slice(0, 100)}`); }
        for (const a of json.articles ?? []) {
          // GDELT's seendate is when GDELT first saw the article; it is the closest available publication time.
          const publishedAt = parseSeenDate(a.seendate);
          if (!a.url || !a.title || !publishedAt) continue;
          const domain = a.domain?.toLowerCase().replace(/^www\./, "") || domainOf(a.url);
          items.push({ url: a.url, providerId: a.url, title: a.title.trim(), imageUrl: a.socialimage || undefined, language: "en",
            publishedAt, sourceName: domain, sourceDomain: domain, provider: "gdelt" });
        }
        lastErr = undefined;
        break;
      } catch (e) {
        lastErr = e as Error;
      }
    }
    if (lastErr) failures.push(`${q.label}: ${lastErr.message}`);
  }
  if (failures.length === queries.length) throw new Error(failures.join("; "));
  return { items, warning: failures.length ? failures.join("; ") : undefined };
}

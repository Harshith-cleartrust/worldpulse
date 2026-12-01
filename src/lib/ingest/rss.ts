import { XMLParser } from "fast-xml-parser";
import { httpGet, httpGetCurl } from "./http";
import { domainOf, stripHtml } from "./normalize";
import type { FetchOutcome, RawArticle } from "./types";

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text" });

type X = Record<string, unknown>;
const text = (v: unknown): string | undefined => {
  if (v == null) return undefined;
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === "object") return text((v as X)["#text"]);
  return undefined;
};
const arr = <T,>(v: T | T[] | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const date = (v?: string) => { if (!v) return undefined; const d = new Date(v.trim()); return isNaN(+d) ? undefined : d; };

function atomLink(v: unknown): string | undefined {
  for (const l of arr(v as X | X[])) {
    if (typeof l === "string") return l;
    const rel = l["@_rel"];
    if (!rel || rel === "alternate") return l["@_href"] as string;
  }
  return undefined;
}

function image(item: X): string | undefined {
  const media = (item["media:content"] ?? item["media:thumbnail"]) as X | X[] | undefined;
  const m = arr(media)[0];
  if (m?.["@_url"]) return m["@_url"] as string;
  const enc = arr(item.enclosure as X | X[])[0];
  if (enc?.["@_url"] && String(enc["@_type"] ?? "").startsWith("image")) return enc["@_url"] as string;
  return undefined;
}

/** Parse RSS 2.0 or Atom into RawArticles. Exported for tests. Undated items use fetch time. */
export function parseFeed(xml: string, feed: { name: string; domain: string }, fetchedAt = new Date()): RawArticle[] {
  const cleaned = xml.replace(/^\uFEFF/, "");
  const doc = parser.parse(cleaned) as X;
  const rss = (doc.rss as X | undefined)?.channel as X | undefined;
  const atom = doc.feed as X | undefined;
  const items = rss ? arr(rss.item as X | X[]) : atom ? arr(atom.entry as X | X[]) : [];
  const out: RawArticle[] = [];
  for (const it of items) {
    const title = stripHtml(text(it.title), 300);
    const link = rss ? text(it.link) ?? text(it.guid) : atomLink(it.link);
    const published = date(text(it.pubDate) ?? text(it.published) ?? text(it["dc:date"]) ?? text(it.updated)) ?? fetchedAt;
    if (!title || !link) continue;
    out.push({
      url: link.trim(), title, providerId: (text(it.guid) ?? text(it.id) ?? link).trim(),
      description: stripHtml(text(it.description) ?? text(it.summary) ?? text(it["content:encoded"]) ?? text(it.content)),
      imageUrl: image(it), language: "en", publishedAt: published,
      sourceUpdated: date(text(it.updated)),
      sourceName: feed.name, sourceDomain: feed.domain || domainOf(link), provider: "rss"
    });
  }
  return out;
}

/** Fetch one feed with a conditional request. 304 Not Modified means nothing new. */
export async function fetchFeed(feed: { name: string; domain: string; feedUrl: string }, state: { etag?: string | null; lastModified?: string | null }): Promise<FetchOutcome> {
  let r;
  try {
    r = await httpGet(feed.feedUrl, { etag: state.etag, lastModified: state.lastModified });
  } catch (e) {
    const msg = (e as Error).message;
    // Some hosts block Node's TLS fingerprint; retry once with curl.
    if (/HTTP 403|HTTP 401|timed out|fetch failed/i.test(msg)) r = await httpGetCurl(feed.feedUrl);
    else throw e;
  }
  if (r.status === 304) return { items: [], notModified: true, etag: state.etag, lastModified: state.lastModified };
  let items = parseFeed(r.text, feed);
  if (!items.length && !/<(rss|feed|rdf)/i.test(r.text.slice(0, 2000))) {
    // Cloudflare/HTML interstitial returned as 200 — try curl once.
    r = await httpGetCurl(feed.feedUrl);
    items = parseFeed(r.text, feed);
    if (!items.length && !/<(rss|feed|rdf)/i.test(r.text.slice(0, 2000))) throw new Error("response is not an RSS or Atom feed");
  }
  return { items, etag: r.etag, lastModified: r.lastModified };
}

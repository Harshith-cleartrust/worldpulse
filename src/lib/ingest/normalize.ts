import { createHash } from "node:crypto";

const TRACKING = /^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|ref_src$|cmpid$|ocid$|outputType$)/i;

export const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");

/** Canonical form of an article URL so the same story via different links dedupes. */
export function canonicalUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = "";
    u.hostname = u.hostname.toLowerCase().replace(/^www\.|^m\.|^amp\./, "");
    u.protocol = "https:";
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    let path = u.pathname.replace(/\/amp\/?$/, "/").replace(/\/+$/, "");
    if (!path) path = "/";
    u.pathname = path;
    return u.toString();
  } catch {
    return raw.trim();
  }
}

export function domainOf(raw: string): string {
  try { return new URL(raw).hostname.toLowerCase().replace(/^www\./, ""); } catch { return "unknown"; }
}

export function stripHtml(s?: string, max = 400): string | undefined {
  if (!s) return undefined;
  const t = s
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
  if (!t) return undefined;
  return t.length > max ? t.slice(0, max - 1).replace(/\s\S*$/, "") + "…" : t;
}

const STOP = new Set(("a an the of to in on for and or but with at by from as is are was were be been has have had " +
  "it its this that these those over after before amid into about says said say new will would could may might " +
  "his her their he she they we you not no up out more than vs live updates update news").split(" "));

export function titleTokens(title: string): Set<string> {
  return new Set(
    title.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9\s-]/g, " ").split(/[\s-]+/)
      .filter(w => w.length > 2 && !STOP.has(w))
  );
}

export const normalizedTitle = (title: string) => [...titleTokens(title)].join(" ");

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Similarity threshold for treating two headlines as coverage of the same story. */
export const CLUSTER_THRESHOLD = 0.45;

/** Content fingerprint: same headline + snippet under a different URL is the same article. */
export const contentFingerprint = (title: string, description?: string) =>
  sha1(`${normalizedTitle(title)}|${(description ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 300)}`);

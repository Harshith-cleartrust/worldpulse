/** Browser-like UA: some official feeds (e.g. PIB) return 403 to opaque bot strings. */
const UA =
  "Mozilla/5.0 (compatible; WorldPulseBot/0.4; +news-aggregation)" +
  (process.env.CONTACT_URL ? ` ${process.env.CONTACT_URL}` : "");

export interface HttpResult { status: number; text: string; etag: string | null; lastModified: string | null }

/** GET with timeout and optional conditional headers (ETag / Last-Modified) so unchanged feeds cost almost nothing. */
export async function httpGet(url: string, opts: { timeoutMs?: number; etag?: string | null; lastModified?: string | null; headers?: Record<string, string> } = {}): Promise<HttpResult> {
  const ctrl = new AbortController();
  const timeoutMs = opts.timeoutMs ?? 15000;
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      "User-Agent": UA,
      Accept: "application/rss+xml, application/xml, text/xml, application/json, */*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      ...opts.headers
    };
    if (opts.etag) headers["If-None-Match"] = opts.etag;
    if (opts.lastModified) headers["If-Modified-Since"] = opts.lastModified;
    const res = await fetch(url, { signal: ctrl.signal, headers, cache: "no-store" });
    const text = res.status === 304 ? "" : await res.text();
    if (res.status !== 304 && !res.ok) throw new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 100).replace(/\s+/g, " ")}` : ""}`);
    return { status: res.status, text, etag: res.headers.get("etag"), lastModified: res.headers.get("last-modified") };
  } catch (e) {
    const err = e as Error & { cause?: { code?: string; message?: string } };
    if (ctrl.signal.aborted) throw new Error(`timed out after ${timeoutMs} ms`);
    throw new Error(err.cause?.code ? `${err.message} (${err.cause.code})` : err.message);
  } finally {
    clearTimeout(t);
  }
}

export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Fallback GET via curl when Node fetch is blocked (Akamai/403 on some .gov feeds). */
export async function httpGetCurl(url: string, timeoutMs = 20000): Promise<HttpResult> {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const exec = promisify(execFile);
  try {
    const { stdout } = await exec("curl", [
      "-sL", "--max-time", String(Math.ceil(timeoutMs / 1000)),
      "-A", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "-H", "Accept: application/rss+xml, application/xml, text/xml, */*",
      "-H", "Accept-Language: en-US,en;q=0.9",
      url
    ], { maxBuffer: 8 * 1024 * 1024, encoding: "utf8" });
    if (!stdout || /<TITLE>Access Denied<\/TITLE>|Just a moment/i.test(stdout.slice(0, 500)))
      throw new Error("HTTP 403: blocked");
    return { status: 200, text: stdout, etag: null, lastModified: null };
  } catch (e) {
    throw new Error(`curl fallback failed: ${(e as Error).message.slice(0, 160)}`);
  }
}

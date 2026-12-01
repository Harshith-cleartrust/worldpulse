/* Pipeline test with a LOCAL test feed server. Proves the mechanics (storage, dates, trackers, dedupe,
   conditional requests, automatic re-runs, new-article pickup, live push) without any internet access.
   The headlines are marked [TEST FIXTURE]; they are not news and are deleted at the end.
   Use a disposable database:  DATABASE_URL=postgres://…/worldpulse_test SITE_URL=http://localhost:3100 npm run test:pipeline
   This does NOT verify real providers. Use `npm run verify` for that. */
import "dotenv/config";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { prisma } from "../src/lib/db";
import { getNews } from "../src/lib/queries";

const PORT = 4010, DOMAIN = "fixture.test";
const results: { step: string; ok: boolean; detail: string }[] = [];
const rec = (step: string, ok: boolean, detail: string) => { results.push({ step, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${step}: ${detail}`); };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until<T>(fn: () => Promise<T | null | undefined | false>, ms: number): Promise<T | null> {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(1000)) { const v = await fn(); if (v) return v; }
  return null;
}

// ---- local feed server (conditional GET with ETag) ----
type Item = { guid: string; title: string; description: string; pub: Date };
const now = Date.now();
const items: Item[] = [
  { guid: "fx-1", title: "[TEST FIXTURE] Modi opens test corridor", description: "Test item for pipeline checks.", pub: new Date(Math.floor((now - 20 * 60e3) / 1000) * 1000) },
  { guid: "fx-2", title: "[TEST FIXTURE] Football club signs striker", description: "A fan who once met Putin attended.", pub: new Date(Math.floor((now - 10 * 60e3) / 1000) * 1000) }
];
let build = 1; const hits = { total: 0, notModified: 0 };
const xml = () => `<?xml version="1.0"?><rss version="2.0"><channel><title>Fixture</title><lastBuildDate>${build}</lastBuildDate>${items.map(i =>
  `<item><guid>${i.guid}</guid><title>${i.title}</title><link>http://${DOMAIN}/${i.guid}</link><description>${i.description}</description><pubDate>${i.pub.toUTCString()}</pubDate></item>`).join("")}</channel></rss>`;
const server = createServer((req, res) => {
  hits.total++;
  const body = xml(), etag = `"${createHash("sha1").update(body).digest("hex").slice(0, 16)}"`;
  if (req.headers["if-none-match"] === etag) { hits.notModified++; res.writeHead(304, { ETag: etag }); return res.end(); }
  res.writeHead(200, { "Content-Type": "application/rss+xml", ETag: etag }); res.end(body);
});

let restore: () => Promise<unknown> = async () => {};
async function main() {
  await new Promise<void>(r => server.listen(PORT, "127.0.0.1", r));
  const wasEnabled = (await prisma.newsSource.findMany({ where: { enabled: true, domain: { not: DOMAIN } }, select: { id: true } })).map(s => s.id);
  restore = () => prisma.newsSource.updateMany({ where: { id: { in: wasEnabled } }, data: { enabled: true } });
  await prisma.newsSource.updateMany({ where: { domain: { not: DOMAIN } }, data: { enabled: false } });
  await prisma.newsSource.upsert({ where: { domain: DOMAIN }, update: { enabled: true, feedUrl: `http://127.0.0.1:${PORT}/feed.xml` },
    create: { domain: DOMAIN, name: "Local test feed", feedUrl: `http://127.0.0.1:${PORT}/feed.xml` } });
  const t0 = new Date();

  // Real worker process, same code as production, short intervals for the test
  const worker = spawn("npx", ["tsx", "src/worker.ts"], { env: { ...process.env, INGEST_PROVIDERS: "rss", RSS_INTERVAL_SEC: "8", TICK_SEC: "10" }, stdio: ["ignore", "pipe", "pipe"] });
  worker.stdout.on("data", d => process.stdout.write(`      ${d}`)); worker.stderr.on("data", d => process.stdout.write(`      ${d}`));

  try {
    const a1 = await until(() => prisma.article.findFirst({ where: { providerId: "fx-1" }, include: { leaders: true } }), 40_000);
    rec("1. Provider request succeeds", hits.total > 0 && !!(await prisma.providerState.findUnique({ where: { key: `rss:${DOMAIN}` } }))?.lastSuccessAt, `${hits.total} request(s) to the test feed, provider marked successful`);
    rec("2. Article retrieved", !!a1, a1 ? `"${a1.title}"` : "not stored within 40 s");
    if (!a1) return;
    rec("3. Publication date preserved", +a1.publishedAt === +items[0].pub, `feed ${items[0].pub.toISOString()} · stored ${a1.publishedAt.toISOString()}`);
    rec("4. Stored in PostgreSQL", true, `row ${a1.id}, fetchedAt ${a1.fetchedAt.toISOString()}`);
    const modi = (await getNews({ leader: "modi" })).items.some(i => i.id === a1.id), trump = (await getNews({ leader: "trump" })).items.some(i => i.id === a1.id);
    const passing = await prisma.article.findFirst({ where: { providerId: "fx-2" } });
    rec("5. Correct tracker only", modi && !trump && !passing, `Modi tracker: ${modi ? "yes" : "no"}, Trump tracker: ${trump ? "yes" : "no"}, passing-mention item stored: ${passing ? "yes" : "no"}`);

    await until(async () => hits.notModified > 0, 30_000);
    build++; // feed changes (new build date) but items are the same → full 200 response with known items
    const runsBefore = await prisma.ingestionLog.count({ where: { startedAt: { gt: t0 } } });
    await until(async () => (await prisma.ingestionLog.count({ where: { startedAt: { gt: t0 }, duplicates: { gt: 0 } } })) > 0, 30_000);
    const copies = await prisma.article.count({ where: { providerId: "fx-1" } });
    rec("6. Duplicate not inserted", copies === 1, `${copies} row for fx-1 after re-fetching; ${hits.notModified} unchanged fetches answered 304 (no download)`);

    const auto = await prisma.ingestionLog.findMany({ where: { startedAt: { gt: t0 }, trigger: "worker" }, orderBy: { startedAt: "asc" } });
    rec("7. Worker runs again automatically", auto.length >= 2, `${auto.length} worker runs so far (${runsBefore} before the duplicate check), no manual trigger`);

    // 8 + 9: publish a new item to the feed while a browser-style SSE client listens
    const since = new Date().toISOString();
    const site = process.env.SITE_URL?.replace(/\/$/, "");
    const sse = site ? listen(`${site}/api/stream?leader=putin&since=${since}`, 45_000) : Promise.resolve(null);
    await sleep(1500);
    items.push({ guid: "fx-3", title: "[TEST FIXTURE] Putin test statement on trade", description: "Second test item.", pub: new Date(Math.floor(Date.now() / 1000) * 1000) });
    const a3 = await until(() => prisma.article.findFirst({ where: { providerId: "fx-3" }, include: { leaders: true } }), 40_000);
    rec("8. New article picked up automatically", !!a3 && a3.leaders.some(l => l.slug === "putin"), a3 ? `stored ${Math.round((+a3.fetchedAt - +items[2].pub) / 1000)} s after it appeared in the feed, tracker: ${a3.leaders.map(l => l.slug).join(",")}` : "not stored within 40 s");
    if (site) { const ev = await sse; rec("9. Open pages notified (SSE)", !!ev && ev.includes("Putin test statement"), ev ?? "no event within 45 s"); }
    else console.log("SKIP  9. set SITE_URL to test the live stream");
  } finally {
    worker.kill("SIGTERM");
    await prisma.article.deleteMany({ where: { source: { domain: DOMAIN } } });
    await prisma.providerState.deleteMany({ where: { key: `rss:${DOMAIN}` } });
    await prisma.newsSource.delete({ where: { domain: DOMAIN } }).catch(() => {});
    await restore();
    server.close(); await prisma.$disconnect();
    const failed = results.filter(r => !r.ok).length;
    console.log(`\n${results.length - failed} passed, ${failed} failed. Test items deleted.`);
    process.exit(failed ? 1 : 0);
  }
}

async function listen(url: string, ms: number): Promise<string | null> {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal }); const rd = res.body!.getReader(); const dec = new TextDecoder(); let buf = "";
    for (;;) { const { value, done } = await rd.read(); if (done) return null; buf += dec.decode(value, { stream: true });
      const m = /event: articles\ndata: (.+)\n/.exec(buf); if (m) { ctrl.abort(); const j = JSON.parse(m[1]); return `'articles' event: ${j.count} new, "${j.items[0].title}"`; } }
  } catch { return null; } finally { clearTimeout(t); }
}
main();

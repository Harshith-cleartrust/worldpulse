/* Background ingestion worker: runs independently of visitors. Start with `npm run worker` on any always-on host.
   Every TICK_SEC it fetches whichever providers are due (RSS every 2 min, GDELT every 5 min by default). */
import "dotenv/config";
import { prisma } from "./lib/db";
import { runTick } from "./lib/ingest/run";

const TICK_MS = Math.max(10, Number(process.env.TICK_SEC) || 30) * 1000;
let stopping = false;

async function loop() {
  console.log(`[worker] started, tick every ${TICK_MS / 1000}s`);
  while (!stopping) {
    const t0 = Date.now();
    try {
      const r = await runTick({ trigger: "worker" });
      if ("skipped" in r) { if (process.env.WORKER_VERBOSE) console.log(`[worker] ${r.skipped}`); }
      else console.log(`[worker] ${new Date().toISOString()} ${r.status} providers=${r.providers.join(",")} fetched=${r.fetched} new=${r.inserted} dup=${r.duplicates} updated=${r.updated} skipped=${r.irrelevant}${r.errors.length ? ` errors=${JSON.stringify(r.errors)}` : ""}`);
    } catch (e) {
      console.error("[worker] tick failed:", (e as Error).message);
    }
    const wait = TICK_MS - (Date.now() - t0);
    if (wait > 0 && !stopping) await new Promise(r => setTimeout(r, wait));
  }
  await prisma.$disconnect();
}
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { stopping = true; console.log(`[worker] ${sig}, finishing current tick`); });
loop();

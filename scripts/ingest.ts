import "dotenv/config";
import { runIngestion } from "../src/lib/ingest/run";
import { prisma } from "../src/lib/db";
runIngestion().then(r => console.log(JSON.stringify(r, null, 2))).catch(e => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());

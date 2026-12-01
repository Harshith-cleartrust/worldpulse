import { NextResponse } from "next/server";
import { runTick } from "@/lib/ingest/run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Optional serverless trigger (the worker is preferred). Runs one scheduler tick: only providers that are due. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await runTick({ trigger: "cron" }));
  } catch (e) {
    console.error("ingestion failed", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

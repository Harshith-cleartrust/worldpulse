import { NextResponse } from "next/server";
import { getNews } from "@/lib/queries";

export const dynamic = "force-dynamic";

// Best-effort per-instance rate limit: 60 requests per minute per IP.
const hits = new Map<string, { n: number; t: number }>();
function limited(ip: string) {
  const now = Date.now(), h = hits.get(ip);
  if (!h || now - h.t > 60e3) { hits.set(ip, { n: 1, t: now }); return false; }
  return ++h.n > 60;
}
const clean = (v: string | null, re: RegExp) => (v && re.test(v) ? v : undefined);

export async function GET(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(ip)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const s = new URL(req.url).searchParams;
  const data = await getNews({
    leader: clean(s.get("leader"), /^[a-z0-9-]{1,40}$/), country: clean(s.get("country"), /^[A-Z]{2}$/),
    category: clean(s.get("category"), /^[a-z-]{1,40}$/), q: s.get("q")?.slice(0, 100) || undefined,
    from: clean(s.get("from"), /^\d{4}-\d{2}-\d{2}$/), to: clean(s.get("to"), /^\d{4}-\d{2}-\d{2}$/),
    sort: s.get("sort") === "relevance" ? "relevance" : "latest",
    page: Number(s.get("page")) || 1, take: Number(s.get("take")) || 20
  });
  return NextResponse.json(data, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } });
}

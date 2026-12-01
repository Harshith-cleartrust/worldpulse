import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { aiConfigured } from "@/lib/ingest/summarize";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const hits = new Map<string, { n: number; t: number }>();
const limited = (ip: string) => {
  const now = Date.now(), h = hits.get(ip);
  if (!h || now - h.t > 60e3) { hits.set(ip, { n: 1, t: now }); return false; }
  return ++h.n > 10;
};

const SYSTEM = `You explain one news story for a neutral political tracking site.
Use ONLY the numbered sources given. Never add facts, numbers, names, quotes or predictions that are not in them.
Return JSON only, no prose or code fences, with exactly these keys:
{"what": string, "why": string, "decided": string, "affected": string, "next": string, "confirmed": string[], "uncertain": string[], "cite": number[]}
- what: what happened, 1-2 sentences.
- why: why it matters, only as the sources describe it.
- decided: what the leader announced or decided. Say whether it is a statement, a proposal or an enacted decision, if the sources make that clear.
- affected: who could be affected, only as the sources say.
- next: next steps only if the sources describe them; otherwise "The sources don't say."
- confirmed: facts the sources state directly. uncertain: what the sources leave open or attribute to unnamed people.
- cite: the numbers of the sources you used.
If a field is not covered by the sources, write "The sources don't say." Keep the whole answer under 220 words. Neutral tone.`;

export type Explanation = { what: string; why: string; decided: string; affected: string; next: string; confirmed: string[]; uncertain: string[]; citations: { title: string; url: string; source: string; publishedAt: string }[]; model: string; generatedAt: string };

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(ip)) return NextResponse.json({ error: "Too many requests. Try again in a minute." }, { status: 429 });
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id || typeof id !== "string") return NextResponse.json({ error: "Missing article id." }, { status: 400 });

  const a = await prisma.article.findUnique({ where: { id }, include: { source: true } });
  if (!a || a.hidden) return NextResponse.json({ error: "Article not found." }, { status: 404 });
  if (a.explanation) return NextResponse.json(a.explanation);
  if (!aiConfigured()) return NextResponse.json({ error: "AI explanations aren’t configured on this site yet." }, { status: 503 });

  const related = await prisma.article.findMany({
    where: { clusterKey: a.clusterKey, id: { not: a.id }, hidden: false }, orderBy: { publishedAt: "asc" }, take: 5, include: { source: true }
  });
  const sources = [a, ...related];
  if (sources.every(s => !s.description))
    return NextResponse.json({ error: "There isn’t enough source text to explain this story. Read the original article instead." }, { status: 422 });

  const block = sources.map((s, i) =>
    `[${i + 1}] ${s.source.name}, published ${s.publishedAt.toISOString()}\nHeadline: ${s.title}\nSnippet: ${s.description ?? "(none)"}`).join("\n\n");

  try {
    const base = process.env.AI_BASE_URL!.replace(/\/+$/, "");
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.AI_API_KEY}` },
      body: JSON.stringify({ model: process.env.AI_MODEL, temperature: 0.1, max_tokens: 700,
        messages: [{ role: "system", content: SYSTEM }, { role: "user", content: block }] })
    });
    if (!res.ok) throw new Error(`AI endpoint HTTP ${res.status}`);
    const raw = ((await res.json()) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? "";
    const j = JSON.parse(raw.replace(/```json|```/g, "").trim()) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 800) : "The sources don't say.");
    const list = (v: unknown) => (Array.isArray(v) ? v.filter(x => typeof x === "string").slice(0, 6).map(x => (x as string).slice(0, 300)) : []);
    // Citations come only from our own stored sources, never from the model's text.
    const nums = Array.isArray(j.cite) ? [...new Set(j.cite.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= sources.length))] : [];
    const used = (nums.length ? nums : [1]).map(n => sources[n - 1]);
    const out: Explanation = {
      what: str(j.what), why: str(j.why), decided: str(j.decided), affected: str(j.affected), next: str(j.next),
      confirmed: list(j.confirmed), uncertain: list(j.uncertain),
      citations: used.map(s => ({ title: s.title, url: s.url, source: s.source.name, publishedAt: s.publishedAt.toISOString() })),
      model: process.env.AI_MODEL!, generatedAt: new Date().toISOString()
    };
    await prisma.article.update({ where: { id: a.id }, data: { explanation: out as unknown as Prisma.InputJsonValue, explainedAt: new Date() } });
    return NextResponse.json(out);
  } catch (e) {
    console.error("explain failed", e);
    return NextResponse.json({ error: "The explanation couldn’t be generated right now. Try again later." }, { status: 502 });
  }
}

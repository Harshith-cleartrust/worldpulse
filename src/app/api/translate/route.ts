import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { needsTranslation } from "@/lib/lang";
import { aiConfigured } from "@/lib/ingest/summarize";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const hits = new Map<string, { n: number; t: number }>();
const limited = (ip: string) => {
  const now = Date.now(), h = hits.get(ip);
  if (!h || now - h.t > 60e3) { hits.set(ip, { n: 1, t: now }); return false; }
  return ++h.n > 20;
};

async function viaAi(text: string): Promise<string | null> {
  if (!aiConfigured()) return null;
  const base = process.env.AI_BASE_URL!.replace(/\/+$/, "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.AI_API_KEY}` },
    body: JSON.stringify({
      model: process.env.AI_MODEL, temperature: 0, max_tokens: 400,
      messages: [
        { role: "system", content: "Translate the user text to clear English. Return only the translation, no quotes or commentary." },
        { role: "user", content: text }
      ]
    })
  });
  if (!res.ok) return null;
  const j = await res.json() as { choices?: { message?: { content?: string } }[] };
  return j.choices?.[0]?.message?.content?.trim() || null;
}

async function viaMyMemory(text: string): Promise<string | null> {
  const q = text.slice(0, 450);
  const url = `https://api.mymemory.translated.net/get?${new URLSearchParams({ q, langpair: "autodetect|en" })}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) return null;
  const j = await res.json() as { responseData?: { translatedText?: string }; responseStatus?: number };
  const out = j.responseData?.translatedText?.trim();
  if (!out || /INVALID SOURCE LANGUAGE|PLEASE SELECT/i.test(out)) return null;
  return out;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(ip)) return NextResponse.json({ error: "Too many requests. Try again in a minute." }, { status: 429 });
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id || typeof id !== "string") return NextResponse.json({ error: "Missing article id." }, { status: 400 });

  const a = await prisma.article.findUnique({ where: { id }, select: { id: true, title: true, description: true, hidden: true } });
  if (!a || a.hidden) return NextResponse.json({ error: "Article not found." }, { status: 404 });
  if (!needsTranslation(a.title) && !needsTranslation(a.description ?? ""))
    return NextResponse.json({ error: "This story is already in English." }, { status: 400 });

  const parts = [a.title, a.description?.trim()].filter(Boolean) as string[];
  const joined = parts.join("\n\n");
  let translated = await viaAi(joined);
  if (!translated) translated = await viaMyMemory(joined);
  if (!translated) return NextResponse.json({ error: "Translation isn’t available right now." }, { status: 503 });

  const [titleEn, ...rest] = translated.split(/\n\n+/);
  return NextResponse.json({
    title: titleEn.trim(),
    description: rest.length ? rest.join("\n\n").trim() : null
  });
}

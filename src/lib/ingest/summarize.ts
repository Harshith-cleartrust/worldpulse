/** Optional AI summaries through any OpenAI-compatible endpoint (AI_BASE_URL, AI_API_KEY, AI_MODEL). */
export const aiConfigured = () => !!(process.env.AI_BASE_URL && process.env.AI_API_KEY && process.env.AI_MODEL);

const SYSTEM = `You write neutral one-to-two sentence news summaries for a political tracking site.
Use ONLY the headline and snippet provided. Do not add facts, numbers, quotes, opinions or context that are not in the text.
If the text is too thin to summarise, reply exactly: INSUFFICIENT`;

export async function summarize(title: string, snippet: string): Promise<string | null> {
  if (!aiConfigured()) return null;
  const base = process.env.AI_BASE_URL!.replace(/\/+$/, "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.AI_API_KEY}` },
    body: JSON.stringify({
      model: process.env.AI_MODEL, temperature: 0.2, max_tokens: 140,
      messages: [{ role: "system", content: SYSTEM }, { role: "user", content: `Headline: ${title}\nSnippet: ${snippet}` }]
    }),
    cache: "no-store"
  });
  if (!res.ok) throw new Error(`AI endpoint HTTP ${res.status}`);
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const out = json.choices?.[0]?.message?.content?.trim();
  if (!out || out.includes("INSUFFICIENT")) return null;
  return out.slice(0, 500);
}

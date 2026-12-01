import { prisma } from "@/lib/db";
import { getStatus } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

const CHECK_MS = 5000, LIFETIME_MS = 270_000;

/**
 * Server-Sent Events. Pushes `articles` when stories stored after `since` exist (optionally for one leader)
 * and `status` when the feed status changes. Closes before platform time limits; the client reconnects with its last `since`.
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const leader = /^[a-z0-9-]{1,40}$/.test(u.searchParams.get("leader") ?? "") ? u.searchParams.get("leader")! : undefined;
  const sinceParam = u.searchParams.get("since");
  let since = sinceParam && !isNaN(Date.parse(sinceParam)) ? new Date(sinceParam) : new Date();
  const enc = new TextEncoder();
  let timer: ReturnType<typeof setTimeout> | undefined, closed = false;

  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (event: string, data: unknown) => { if (!closed) ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); };
      const close = () => { if (!closed) { closed = true; clearTimeout(timer); try { ctrl.close(); } catch {} } };
      req.signal.addEventListener("abort", close);
      ctrl.enqueue(enc.encode("retry: 3000\n\n"));
      const started = Date.now();
      let lastStatus = "";
      const check = async () => {
        if (closed) return;
        try {
          const fresh = await prisma.article.findMany({
            where: { isLead: true, hidden: false, fetchedAt: { gt: since }, ...(leader && { leaders: { some: { slug: leader } } }) },
            orderBy: { fetchedAt: "desc" }, take: 20, select: { id: true, title: true, publishedAt: true, fetchedAt: true }
          });
          if (fresh.length) {
            since = fresh[0].fetchedAt;
            send("articles", { count: fresh.length, since: since.toISOString(), items: fresh.map(f => ({ id: f.id, title: f.title, publishedAt: f.publishedAt })) });
          }
          const st = await getStatus(leader);
          const key = JSON.stringify({ ...st, serverTime: undefined });
          if (key !== lastStatus) { lastStatus = key; send("status", st); }
          else ctrl.enqueue(enc.encode(": ping\n\n"));
        } catch (e) {
          send("stream-error", { message: (e as Error).message });
        }
        if (Date.now() - started > LIFETIME_MS) { send("reconnect", { since: since.toISOString() }); close(); return; }
        timer = setTimeout(check, CHECK_MS);
      };
      await check();
    },
    cancel() { closed = true; clearTimeout(timer); }
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}

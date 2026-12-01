"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FeedStatus } from "@/lib/queries";

function ago(iso: string | null, now: number) {
  if (!iso) return null;
  const m = Math.round((now - Date.parse(iso)) / 60e3);
  if (m < 1) return "just now"; if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
const stamp = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Subscribes to /api/stream (Server-Sent Events). When new stories are stored, the server-rendered feed is refreshed
 * in place (no browser reload) and a short notice says how many arrived. Status comes from real provider runs.
 */
export function LiveStatus({ initial, leader, detailed = false }: { initial: FeedStatus; leader?: string; detailed?: boolean }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const [conn, setConn] = useState<"connecting" | "open" | "retrying">("connecting");
  const [now, setNow] = useState(Date.parse(initial.serverTime));
  const since = useRef(initial.serverTime);

  useEffect(() => { setS(initial); }, [initial]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    let es: EventSource | null = null, retry: ReturnType<typeof setTimeout> | undefined, dead = false;
    const open = () => {
      const q = new URLSearchParams({ since: since.current, ...(leader && { leader }) });
      es = new EventSource(`/api/stream?${q}`);
      es.onopen = () => setConn("open");
      es.addEventListener("status", e => { const j = JSON.parse((e as MessageEvent).data) as FeedStatus; setS(j); setNow(Date.parse(j.serverTime)); });
      es.addEventListener("articles", e => {
        const j = JSON.parse((e as MessageEvent).data) as { count: number; since: string };
        since.current = j.since;
        setNotice(`${j.count} new ${j.count === 1 ? "story" : "stories"} added`);
        router.refresh();
        setTimeout(() => setNotice(null), 6000);
      });
      es.addEventListener("reconnect", e => { since.current = JSON.parse((e as MessageEvent).data).since; es?.close(); if (!dead) open(); });
      es.onerror = () => { es?.close(); setConn("retrying"); if (!dead) retry = setTimeout(open, 5000); };
    };
    open();
    return () => { dead = true; es?.close(); clearTimeout(retry); };
  }, [leader, router]);

  const pill = {
    connected: <span className="pill green"><span className="live-dot" />Connected</span>,
    delayed: <span className="pill amber">Delayed</span>,
    provider_error: <span className="pill red">Provider error</span>,
    not_configured: <span className="pill amber">Not configured</span>
  }[s.state];
  return (
    <div className="status" data-feed-state={s.state}>
      <div className="status-row">
        {pill}
        {s.fetching && <span className="pill blue">Fetching updates…</span>}
        {s.state === "not_configured" && <span className="muted">No news provider has been run yet. Start the worker (README, “Go live”).</span>}
        {s.state === "delayed" && <span className="muted">No successful fetch in the last 10 minutes. {s.latestPublished ? "Showing the latest stored articles with their original dates." : "No articles have been retrieved yet."}</span>}
        {s.state === "provider_error" && <span className="muted">All providers are failing. {s.latestPublished ? "Showing previously retrieved articles." : "No articles have been retrieved yet."}</span>}
        <span className="faint" style={{ fontSize: 12 }}>{conn === "open" ? "Page updates automatically" : conn === "retrying" ? "Reconnecting to updates…" : ""}</span>
      </div>
      {detailed && s.state !== "not_configured" && (
        <dl className="status-grid">
          <div><dt>Last successful fetch</dt><dd>{s.lastSuccess ? <>{ago(s.lastSuccess, now)} <span className="faint">({stamp(s.lastSuccess)})</span></> : "None yet"}</dd></div>
          <div><dt>Latest article published</dt><dd>{s.latestPublished ? <>{ago(s.latestPublished, now)} <span className="faint">({stamp(s.latestPublished)})</span></> : "None yet"}</dd></div>
          <div><dt>Sources</dt><dd>{s.providers.length} configured</dd></div>
        </dl>
      )}
      {notice && <div className="pill green newbar" role="status">{notice}</div>}
    </div>
  );
}

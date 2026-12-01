import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { ago, fmtTime } from "@/lib/format";
import { aiConfigured } from "@/lib/ingest/summarize";
import { hideArticle, reviewSummary, runNow } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false } };

type Err = { provider: string; message: string };

export default async function Admin() {
  const [logs, feeds, pending, recent, counts] = await Promise.all([
    prisma.ingestionLog.findMany({ orderBy: { startedAt: "desc" }, take: 15 }),
    prisma.providerState.findMany({ orderBy: [{ enabled: "desc" }, { key: "asc" }] }),
    prisma.article.findMany({ where: { summaryStatus: "PENDING_REVIEW", hidden: false }, orderBy: { publishedAt: "desc" }, take: 20, include: { source: true } }),
    prisma.article.findMany({ where: { hidden: false }, orderBy: { publishedAt: "desc" }, take: 15, include: { source: true } }),
    prisma.article.count()
  ]);
  return (
    <section className="block"><div className="wrap">
      <div className="shead">
        <div><h1 style={{ fontSize: 30, margin: 0 }}>Admin</h1><p>{counts} articles stored · AI summaries {aiConfigured() ? "on" : "off (set AI_BASE_URL, AI_API_KEY, AI_MODEL)"} · NewsAPI {process.env.NEWSAPI_KEY ? "on" : "off"}</p></div>
        <form action={runNow}><button className="btn primary" type="submit">Run ingestion now</button></form>
      </div>

      <h2 style={{ fontSize: 18 }}>Ingestion history</h2>
      <div className="panel" style={{ overflowX: "auto" }}><table className="tbl"><thead><tr>
        <th>Started</th><th>Trigger</th><th>Status</th><th>Fetched</th><th>New</th><th>Duplicates</th><th>Updated</th><th>Not relevant / too old</th><th>Errors</th></tr></thead>
        <tbody>{logs.map(l => { const errs = l.errors as unknown as Err[]; return (
          <tr key={l.id}><td>{fmtTime(l.startedAt)}<div className="faint">{ago(l.startedAt)} · {l.providers.length} providers</div></td><td>{l.trigger}</td>
            <td><span className={`pill ${l.status === "SUCCESS" ? "green" : l.status === "FAILED" ? "red" : "amber"}`}>{l.status}</span></td>
            <td>{l.fetched}</td><td>{l.inserted}</td><td>{l.duplicates}</td><td>{l.updated}</td><td>{l.irrelevant}</td>
            <td style={{ fontSize: 12.5 }}>{errs.map((e, i) => <div key={i}><b>{e.provider}</b>: {e.message}</div>)}</td></tr>); })}
          {!logs.length && <tr><td colSpan={9} className="muted">No runs yet. Use “Run ingestion now”.</td></tr>}</tbody></table></div>

      <h2 style={{ fontSize: 18, marginTop: 32 }}>Providers and feeds</h2>
      <div className="panel" style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>Source</th><th>Every</th><th>Last success</th><th>Next run</th><th>Last result</th></tr></thead>
        <tbody>{feeds.map(f => <tr key={f.key} style={{ opacity: f.enabled ? 1 : .5 }}><td>{f.label}<div className="faint" style={{ fontSize: 12 }}>{f.key}{f.enabled ? "" : " · disabled"}</div></td>
          <td>{Math.round(f.intervalSec / 60)} min</td><td>{f.lastSuccessAt ? ago(f.lastSuccessAt) : "Never"}</td><td>{f.lockedUntil && +f.lockedUntil > Date.now() ? "Fetching now" : ago(f.nextRunAt).replace(" ago", "") + (+f.nextRunAt > Date.now() ? "" : " (due)")}</td>
          <td style={{ color: f.consecutiveFailures ? "var(--red)" : undefined }}>{f.consecutiveFailures ? `${f.lastError} (${f.consecutiveFailures} in a row)` : f.lastAttemptAt ? `OK · ${f.lastItemCount} items${f.lastError ? ` · ${f.lastError}` : ""}` : "Not run yet"}</td></tr>)}
          {!feeds.length && <tr><td colSpan={5} className="muted">No providers registered yet. They appear after the first worker tick.</td></tr>}</tbody></table></div>

      <h2 style={{ fontSize: 18, marginTop: 32 }}>AI summaries awaiting review ({pending.length})</h2>
      <div className="panel">{pending.map(a => (
        <div key={a.id} className="item" style={{ gridTemplateColumns: "1fr auto" }}><div>
          <h4><a href={a.url} target="_blank" rel="noopener noreferrer">{a.title}</a></h4>
          <p><b>Snippet:</b> {a.description}</p><div className="ai"><small>AI summary ({a.aiModel})</small>{a.aiSummary}</div>
          <div className="meta">{a.source.name} · {ago(a.publishedAt)}</div></div>
          <form action={reviewSummary} style={{ display: "flex", gap: 6, alignItems: "start" }}><input type="hidden" name="id" value={a.id} />
            <button className="btn" name="decision" value="APPROVED">Approve</button><button className="btn" name="decision" value="REJECTED">Reject</button></form>
        </div>))}
        {!pending.length && <div className="empty">Nothing to review.</div>}</div>

      <h2 style={{ fontSize: 18, marginTop: 32 }}>Newest articles</h2>
      <div className="panel">{recent.map(a => (
        <div key={a.id} className="item" style={{ gridTemplateColumns: "1fr auto" }}><div>
          <h4><a href={a.url} target="_blank" rel="noopener noreferrer">{a.title}</a></h4><div className="meta">{a.source.name} · {a.provider} · {ago(a.publishedAt)}</div></div>
          <form action={hideArticle}><input type="hidden" name="id" value={a.id} /><button className="btn" type="submit">Hide</button></form></div>))}</div>
    </div></section>
  );
}

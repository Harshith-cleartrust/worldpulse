"use client";
import { useState } from "react";

type Ex = { what: string; why: string; decided: string; affected: string; next: string; confirmed: string[]; uncertain: string[];
  citations: { title: string; url: string; source: string; publishedAt: string }[]; model: string; generatedAt: string };

const ROWS: [keyof Ex, string][] = [["what", "What happened?"], ["why", "Why is it important?"], ["decided", "What did the leader announce or decide?"], ["affected", "Who could be affected?"], ["next", "What could happen next?"]];

export function ExplainButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [data, setData] = useState<Ex | null>(null);
  const [err, setErr] = useState("");

  const toggle = async () => {
    const next = !open; setOpen(next);
    if (!next || state === "done" || state === "loading") return;
    setState("loading");
    try {
      const r = await fetch("/api/explain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "The explanation couldn’t be generated.");
      setData(j); setState("done");
    } catch (e) { setErr((e as Error).message); setState("error"); }
  };

  return (
    <div className="explain">
      <button className="chip" onClick={toggle} aria-expanded={open}>{open ? "Hide explanation" : "Explain this"}</button>
      {open && (
        <div className="explain-body" aria-live="polite">
          {state === "loading" && <p className="muted">Reading the sources…</p>}
          {state === "error" && <p className="muted">{err}</p>}
          {state === "done" && data && <>
            <small className="ai-label">AI-generated explanation from {data.citations.length} {data.citations.length === 1 ? "source" : "sources"}. Not reviewed by an editor.</small>
            {ROWS.map(([k, label]) => <div key={k}><h5>{label}</h5><p>{data[k] as string}</p></div>)}
            <div className="cols">
              <div><h5>Confirmed</h5>{data.confirmed.length ? <ul>{data.confirmed.map((c, i) => <li key={i}>{c}</li>)}</ul> : <p>The sources don’t say.</p>}</div>
              <div><h5>Still uncertain</h5>{data.uncertain.length ? <ul>{data.uncertain.map((c, i) => <li key={i}>{c}</li>)}</ul> : <p>The sources don’t say.</p>}</div>
            </div>
            <h5>Sources</h5>
            <ol className="cites">{data.citations.map(c => <li key={c.url}><a href={c.url} target="_blank" rel="noopener noreferrer">{c.source}</a>: {c.title} <span className="faint">(published {new Date(c.publishedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })})</span></li>)}</ol>
          </>}
        </div>
      )}
    </div>
  );
}

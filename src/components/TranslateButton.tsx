"use client";
import { useState } from "react";

export function TranslateButton({
  id, originalTitle, originalDescription, onTranslated
}: {
  id: string;
  originalTitle: string;
  originalDescription?: string | null;
  onTranslated: (v: { title: string; description: string | null } | null) => void;
}) {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [showingEn, setShowingEn] = useState(false);
  const [cache, setCache] = useState<{ title: string; description: string | null } | null>(null);
  const [err, setErr] = useState("");

  const run = async () => {
    if (showingEn) {
      setShowingEn(false);
      onTranslated(null);
      return;
    }
    if (cache) {
      setShowingEn(true);
      onTranslated(cache);
      return;
    }
    setState("loading"); setErr("");
    try {
      const r = await fetch("/api/translate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id })
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Translation failed.");
      const next = { title: j.title as string, description: (j.description as string | null) ?? originalDescription ?? null };
      setCache(next); setShowingEn(true); onTranslated(next); setState("done");
    } catch (e) {
      setErr((e as Error).message); setState("error");
    }
  };

  return (
    <span className="translate">
      <button className="chip" type="button" onClick={run} disabled={state === "loading"} aria-pressed={showingEn}>
        {state === "loading" ? "Translating…" : showingEn ? "Show original" : "Translate to English"}
      </button>
      {state === "error" && <span className="muted" style={{ marginLeft: 8, fontSize: 12.5 }}>{err}</span>}
    </span>
  );
}

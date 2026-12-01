"use client";
import { useState } from "react";
import { ago, fmtTime } from "@/lib/format";
import { needsTranslation } from "@/lib/lang";
import type { NewsItem } from "@/lib/queries";
import { ExplainButton } from "./ExplainButton";
import { TranslateButton } from "./TranslateButton";

const NEW_MS = 3 * 3600e3;

/** One story. `featured` renders the larger top-story layout with the reason it was chosen. */
export function ArticleCard({ a, featured }: { a: NewsItem; featured?: string }) {
  const isNew = Date.now() - +a.publishedAt < NEW_MS;
  const rel = a.source.reliability;
  const showAi = a.aiSummary && (a.summaryStatus === "APPROVED" || a.summaryStatus === "PENDING_REVIEW");
  const canTranslate = needsTranslation(a.title) || needsTranslation(a.description ?? "");
  const [view, setView] = useState<{ title: string; description: string | null } | null>(null);
  const title = view?.title ?? a.title;
  const description = view ? view.description : a.description;

  const body = (
    <div>
      {featured && <div className="feat-reason">{featured}</div>}
      <h4><a href={a.url} target="_blank" rel="noopener noreferrer">{title}</a></h4>
      {view && <p className="faint" style={{ marginTop: -2 }}>English translation · original language preserved in source link</p>}
      {showAi && !view ? (
        <div className="ai">
          <small>{a.summaryStatus === "APPROVED" ? "AI-generated summary · reviewed by an editor" : "AI-generated summary · not yet reviewed"}</small>
          {a.aiSummary}
        </div>
      ) : description ? (
        <p><span className="faint">{view ? "Translation: " : "Publisher’s summary: "}</span>{description}</p>
      ) : (
        <p className="faint">Headline only. Open the original article for details.</p>
      )}
      <div className="meta">
        {isNew && <span className="pill green">Published in the last 3 hours</span>}
        {a.leaders.map(l => <span key={l.slug} className="pill">{l.name}</span>)}
        {a.categories.map(c => <span key={c.slug} className="pill">{c.name}</span>)}
        {a.countries.length > 0 && <span>{a.countries.map(c => c.name).join(", ")}</span>}
      </div>
      <div className="meta" style={{ marginTop: 6 }}>
        <span>Published {fmtTime(a.publishedAt)}</span><span>·</span>
        <span>Source: <a href={a.url} target="_blank" rel="noopener noreferrer">{a.source.name} (original article)</a></span>
        {rel === "OFFICIAL" && <span className="pill blue">Official source</span>}
        {rel === "UNRATED" && <span className="pill">Unrated source</span>}
        {a.sourceUpdated && +a.sourceUpdated > +a.publishedAt + 60e3 && <span>· Updated {fmtTime(a.sourceUpdated)}</span>}
      </div>
      {a.related.length > 0 && (
        <details className="rel">
          <summary>Related coverage from {a.related.length} more {a.related.length === 1 ? "source" : "sources"}</summary>
          <ul>{a.related.map(r => <li key={r.id}><a href={r.url} target="_blank" rel="noopener noreferrer">{r.source.name}</a>: {r.title} <span className="faint">({ago(r.publishedAt)})</span></li>)}</ul>
        </details>
      )}
      <div className="card-actions">
        {canTranslate && (
          <TranslateButton
            id={a.id}
            originalTitle={a.title}
            originalDescription={a.description}
            onTranslated={setView}
          />
        )}
        <ExplainButton id={a.id} />
      </div>
    </div>
  );
  if (featured)
    return (
      <article className="featured">
        {a.imageUrl && <img className="feat-img" src={a.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />}
        <div className="feat-body">{body}</div>
      </article>
    );
  return (
    <article className="item">
      <div className="date"><b>{ago(a.publishedAt)}</b><time dateTime={a.publishedAt.toISOString()}>{fmtTime(a.publishedAt).split(",")[0]}</time></div>
      {body}
    </article>
  );
}

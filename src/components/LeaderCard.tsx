import Link from "next/link";
import type { Leader } from "@prisma/client";
import { ago, FLAGS, fmtDay } from "@/lib/format";

export function LeaderCard({ l, latest, countryName }: { l: Leader; latest?: { title: string; publishedAt: Date } | null; countryName: string }) {
  return (
    <Link className="lcard reveal" href={`/leaders/${l.slug}`} style={{ ["--accent" as string]: l.accent }} aria-label={`Open ${l.name} tracker`}>
      <div className="ph">
        <div className="float">{l.portrait && <img src={l.portrait} alt={`Illustrated portrait of ${l.name}`} />}</div>
        <div className="nm"><h3>{l.name}</h3><div><span className="flag" style={{ background: FLAGS[l.countryCode] ?? "var(--line2)" }} />{countryName}</div></div>
      </div>
      <div className="body">
        <div className="muted" style={{ fontSize: 12.5 }}>
          {l.role}{l.verifiedAt ? ` · verified ${fmtDay(l.verifiedAt)}` : " · office not yet verified by an editor"}
        </div>
        <div className="latest">
          {latest
            ? <><small>Latest news · {ago(latest.publishedAt)}</small><p>{latest.title}</p></>
            : <><small>Latest news</small><p className="muted">No articles ingested yet.</p></>}
        </div>
        <span className="btn">Explore {l.name.split(" ").pop()} Tracker</span>
      </div>
    </Link>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArticleCard } from "@/components/ArticleCard";
import { LeaderFigure } from "@/components/LeaderFigure";
import { LiveStatus } from "@/components/LiveStatus";
import { prisma } from "@/lib/db";
import { FLAGS, fmtDay, STATUS_LABEL } from "@/lib/format";
import { getLeaders, getNews, getStatus, getTopStory, topicsOf } from "@/lib/queries";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const l = await prisma.leader.findUnique({ where: { slug } });
  return { title: l ? `${l.name} Tracker` : "Leader not found" };
}

export default async function LeaderPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const leader = await prisma.leader.findUnique({ where: { slug }, include: { country: true } });
  if (!leader || !leader.active) notFound();

  const topics = topicsOf(leader);
  const topic = topics.find(t => t.key === sp.topic) ?? topics[0];
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const filtered = !!(q || topic.category || topic.countries);

  const [all, status, top] = await Promise.all([getLeaders(), getStatus(slug), filtered || page > 1 ? null : getTopStory(slug)]);
  const [news, policies] = await Promise.all([
    getNews({ leader: slug, q, category: topic.category, countriesAll: topic.countries, page, take: 15, excludeId: top?.article.id }),
    prisma.policy.findMany({ where: { leaders: { some: { id: leader.id } } }, orderBy: { announcedAt: "desc" }, include: { category: true } })
  ]);
  const href = (p: Record<string, string | undefined>) => {
    const s = new URLSearchParams(Object.entries({ topic: topic.key === "latest" ? undefined : topic.key, q, ...p }).filter(([, v]) => v) as [string, string][]).toString();
    return `/leaders/${slug}${s ? `?${s}` : ""}#news`;
  };

  return (
    <div style={{ ["--accent" as string]: leader.accent }}>
      <section className="lhero">
        <div className="wrap">
          <div className="crumbs">
            <Link href="/">← Back to Overview</Link>
            <nav className="switcher" aria-label="Switch leader">
              {all.map(l => <Link key={l.slug} href={`/leaders/${l.slug}`} aria-current={l.slug === slug ? "page" : undefined}>{l.name.split(" ").pop()}</Link>)}
            </nav>
          </div>
          {leader.fullBody
            ? <LeaderFigure slug={slug} src={leader.fullBody} name={leader.name} accent={leader.accent} />
            : <div />}
          <div className="linfo">
            <h1>{leader.name}</h1>
            <div className="muted" style={{ marginTop: 8, fontSize: 16 }}>
              <span className="flag" style={{ background: FLAGS[leader.countryCode] ?? "var(--line2)" }} />{leader.country.name} · {leader.role}
            </div>
            <div className="faint" style={{ fontSize: 13, marginTop: 4 }}>
              {leader.verifiedAt ? `Position verified by an editor on ${fmtDay(leader.verifiedAt)}` : "Position not yet verified by an editor"}
              {leader.termStart && ` · Current term began ${fmtDay(leader.termStart)}`}
            </div>
            <LiveStatus initial={status} leader={slug} detailed />
            <form className="lsearch" action={`/leaders/${slug}`} method="get" role="search">
              <input className="input" name="q" defaultValue={q} placeholder={`Search ${leader.name.split(" ").pop()} news`} aria-label={`Search ${leader.name} news`} />
              {topic.key !== "latest" && <input type="hidden" name="topic" value={topic.key} />}
              <button className="btn primary" type="submit">Search</button>
            </form>
          </div>
        </div>
      </section>

      <div className="wrap" id="news">
        <nav className="topics" aria-label="Topics">
          {topics.map(t => <Link key={t.key} className="chip" href={href({ topic: t.key === "latest" ? undefined : t.key, page: undefined })} aria-current={t.key === topic.key ? "true" : undefined}>{t.label}</Link>)}
        </nav>
        {q && <p className="muted" style={{ fontSize: 14 }}>Results for “{q}” · <Link className="link" href={href({ q: undefined })}>Clear search</Link></p>}
      </div>

      <div className="wrap grid2" style={{ marginTop: 16 }}>
        <section>
          {top && <ArticleCard a={top.article} featured={top.reason} />}
          <div className="panel">
            {news.items.length ? news.items.map(a => <ArticleCard key={a.id} a={a} />)
              : !top && <div className="empty">
                  <b>{status.state === "not_configured" ? "Not configured" : (q || topic.category || topic.countries) ? "No stories match" : "No articles retrieved yet"}</b>
                  {status.state === "not_configured" ? "No news provider has run yet, so there is nothing to show. Nothing is pre-filled." : (q || topic.category || topic.countries) ? "Try another topic or clear the search." : "Articles appear here as soon as a provider returns one about this leader."}
                </div>}
          </div>
          {news.pages > 1 && <div className="pager">
            {page > 1 && <Link className="btn" href={href({ page: String(page - 1) })}>Newer</Link>}
            <span className="muted">Page {page} of {news.pages}</span>
            {page < news.pages && <Link className="btn" href={href({ page: String(page + 1) })}>Older</Link>}
          </div>}
        </section>

        <aside>
          <div className="shead"><div><h2>Policy tracker</h2><p>Implemented only when an official source confirms it.</p></div></div>
          <div className="panel">
            {policies.map(p => { const [lab, cls] = STATUS_LABEL[p.status]; return (
              <div key={p.slug} className="item" style={{ gridTemplateColumns: "1fr" }}><div>
                <h4>{p.name}</h4><p>{p.description}</p>
                {p.statusNote && <p style={{ borderLeft: "2px solid var(--amber)", paddingLeft: 10 }}>{p.statusNote}</p>}
                <div className="meta"><span className={`pill ${cls}`}>{lab}</span><span className="pill">{p.category.name}</span><span>Announced {fmtDay(p.announcedAt, p.datePrecision)}</span>
<span>Source: <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer">{p.sourceName}</a></span></div>
              </div></div>); })}
            {!policies.length && <div className="empty"><b>No policies added yet</b>Policies are added by editors from official sources. Nothing is pre-filled.</div>}
          </div>
        </aside>
      </div>
    </div>
  );
}

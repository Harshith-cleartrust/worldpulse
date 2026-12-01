import Link from "next/link";
import type { Metadata } from "next";
import { ArticleCard } from "@/components/ArticleCard";
import { LiveStatus } from "@/components/LiveStatus";
import { prisma } from "@/lib/db";
import { getLeaders, getNews, getStatus } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Latest News" };

type SP = Record<string, string | undefined>;
const qs = (sp: SP, patch: SP) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) p.set(k, v);
  const s = p.toString(); return s ? `/news?${s}` : "/news";
};

export default async function NewsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const [status, leaders, countries, categories, news] = await Promise.all([
    getStatus(), getLeaders(), prisma.country.findMany({ orderBy: { name: "asc" } }), prisma.category.findMany({ orderBy: { name: "asc" } }),
    getNews({ leader: sp.leader, country: sp.country, category: sp.category, q: sp.q, from: sp.from, to: sp.to, sort: sp.sort === "relevance" ? "relevance" : "latest", page })
  ]);
  const base = { ...sp, page: undefined };
  const chip = (label: string, patch: SP, active: boolean) =>
    <Link key={label} className="chip" href={qs(base, patch)} aria-current={active ? "true" : undefined}>{label}</Link>;

  return (
    <section className="block"><div className="wrap">
      <div className="shead">
        <div><h1 style={{ fontSize: 30, margin: 0, letterSpacing: "-.02em" }}>Latest News</h1><p>Political and international developments involving Trump, Putin and Modi. Each headline links to its original publisher.</p></div>
      </div>
      <div style={{ marginBottom: 16 }}><LiveStatus initial={status} detailed /></div>

      <form method="get" action="/news">
        <div className="frow">
          <input className="input" name="q" defaultValue={sp.q} placeholder="Search headlines and summaries" aria-label="Search news" />
          <label className="muted" style={{ fontSize: 13 }}>From <input className="select" type="date" name="from" defaultValue={sp.from} /></label>
          <label className="muted" style={{ fontSize: 13 }}>To <input className="select" type="date" name="to" defaultValue={sp.to} /></label>
          <select className="select" name="sort" defaultValue={sp.sort ?? "latest"} aria-label="Sort">
            <option value="latest">Latest first</option><option value="relevance">Most covered</option>
          </select>
          {sp.leader && <input type="hidden" name="leader" value={sp.leader} />}
          {sp.country && <input type="hidden" name="country" value={sp.country} />}
          {sp.category && <input type="hidden" name="category" value={sp.category} />}
          <button className="btn primary" type="submit">Apply</button>
        </div>
      </form>
      <div className="frow">
        {chip("All", { leader: undefined, country: undefined, category: undefined }, !sp.leader && !sp.country && !sp.category)}
        {leaders.map(l => chip(l.name.split(" ").pop()!, { leader: sp.leader === l.slug ? undefined : l.slug }, sp.leader === l.slug))}
        {countries.filter(c => ["US", "RU", "IN"].includes(c.code)).map(c => chip(c.name === "United States" ? "US" : c.name, { country: sp.country === c.code ? undefined : c.code }, sp.country === c.code))}
        {categories.map(c => chip(c.name, { category: sp.category === c.slug ? undefined : c.slug }, sp.category === c.slug))}
      </div>

      <p className="faint" style={{ fontSize: 13, margin: "6px 0 10px" }}>{news.total} {news.total === 1 ? "story" : "stories"}</p>
      <div className="panel">
        {news.items.length ? news.items.map(a => <ArticleCard key={a.id} a={a} />)
          : <div className="empty"><b>No stories match these filters</b><Link className="link" href="/news">Clear filters</Link></div>}
      </div>
      {news.pages > 1 && (
        <div className="pager">
          {page > 1 && <Link className="btn" href={qs(sp, { page: String(page - 1) })}>Newer</Link>}
          <span className="muted">Page {page} of {news.pages}</span>
          {page < news.pages && <Link className="btn" href={qs(sp, { page: String(page + 1) })}>Older</Link>}
        </div>
      )}
    </div></section>
  );
}

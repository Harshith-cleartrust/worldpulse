import Link from "next/link";
import { ArticleCard } from "@/components/ArticleCard";
import { CharacterStage } from "@/components/CharacterStage";
import { LiveStatus } from "@/components/LiveStatus";
import { prisma } from "@/lib/db";
import { ago, FLAGS } from "@/lib/format";
import { getLeaders, getNews, getStatus, getTopStory } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [leaders, countries, status, top] = await Promise.all([getLeaders(), prisma.country.findMany(), getStatus(), getTopStory()]);
  const [latest, news] = await Promise.all([
    Promise.all(leaders.map(l => prisma.article.findFirst({ where: { hidden: false, leaders: { some: { id: l.id } } }, orderBy: { publishedAt: "desc" }, select: { publishedAt: true } }))),
    getNews({ take: 8, excludeId: top?.article.id })
  ]);

  return (
    <>
      <CharacterStage leaders={leaders.map((l, i) => ({
        slug: l.slug, name: l.name, role: l.role, accent: l.accent, fullBody: l.fullBody,
        countryName: countries.find(c => c.code === l.countryCode)?.name ?? l.countryCode,
        countryCode: l.countryCode,
        flag: FLAGS[l.countryCode] ?? "var(--line2)", latest: latest[i] ? ago(latest[i]!.publishedAt) : null
      }))} />

      <section className="block"><div className="wrap">
        <div className="shead">
          <div><h2>Latest news</h2><p>Recent political developments involving Trump, Putin and Modi, sorted by publication time.</p></div>
          <Link className="link" href="/news">All news</Link>
        </div>
        <LiveStatus initial={status} />
        <div style={{ marginTop: 16 }}>
          {top && <ArticleCard a={top.article} featured={top.reason} />}
          <div className="panel">
            {news.items.length ? news.items.map(a => <ArticleCard key={a.id} a={a} />)
              : !top && <div className="empty"><b>{status.state === "not_configured" ? "Not configured" : "No articles retrieved yet"}</b>{status.state === "not_configured" ? "No news provider has run yet. Start the worker (README, “Go live”). Nothing is pre-filled." : "Articles appear here as soon as a provider returns one."}</div>}
          </div>
        </div>
      </div></section>
    </>
  );
}

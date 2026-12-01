import type { Metadata } from "next";
import { LeaderCard } from "@/components/LeaderCard";
import { prisma } from "@/lib/db";
import { getLeaders } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Leaders" };

export default async function LeadersPage() {
  const [leaders, countries] = await Promise.all([getLeaders(), prisma.country.findMany()]);
  const latest = await Promise.all(leaders.map(l =>
    prisma.article.findFirst({ where: { hidden: false, leaders: { some: { id: l.id } } }, orderBy: { publishedAt: "desc" }, select: { title: true, publishedAt: true } })));
  return (
    <section className="block"><div className="wrap">
      <div className="shead"><div><h1 style={{ fontSize: 30, margin: 0 }}>Leaders</h1><p>New leaders are added as database records, with no code changes.</p></div></div>
      <div className="leaders">{leaders.map((l, i) => <LeaderCard key={l.id} l={l} latest={latest[i]} countryName={countries.find(c => c.code === l.countryCode)?.name ?? l.countryCode} />)}</div>
    </div></section>
  );
}

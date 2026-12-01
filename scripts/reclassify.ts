import "dotenv/config";
/* Re-apply current leader/country/category keywords to stored articles (after editing keywords). Run: npm run reclassify */
import { prisma } from "../src/lib/db";
import { buildClassifier } from "../src/lib/ingest/classify";
import { OFFICIAL_LEADER_DOMAINS } from "../src/lib/ingest/run";

async function main() {
  const [leaders, countries, categories] = await Promise.all([prisma.leader.findMany(), prisma.country.findMany(), prisma.category.findMany()]);
  const classify = buildClassifier(
    leaders.map(l => ({ id: l.id, slug: l.slug, countryCode: l.countryCode, keywords: l.keywords, contextTerms: l.contextTerms })),
    countries.map(c => ({ code: c.code, aliases: c.aliases })), categories.map(c => ({ slug: c.slug, keywords: c.keywords })),
    OFFICIAL_LEADER_DOMAINS);
  let cursor: string | undefined, n = 0, shown = 0;
  for (;;) {
    const batch = await prisma.article.findMany({
      take: 200, ...(cursor && { skip: 1, cursor: { id: cursor } }), orderBy: { id: "asc" },
      select: { id: true, title: true, description: true, source: { select: { domain: true } } }
    });
    if (!batch.length) break;
    for (const a of batch) {
      const c = classify(a.title, a.description ?? "", a.source.domain);
      await prisma.article.update({ where: { id: a.id }, data: c
        ? { hidden: false, leaders: { set: c.leaderIds.map(id => ({ id })) }, countries: { set: c.countryCodes.map(code => ({ code })) }, categories: { set: c.categorySlugs.map(slug => ({ slug })) } }
        : { hidden: true } });
      if (c) shown++;
      n++;
    }
    cursor = batch[batch.length - 1].id;
  }
  console.log(`Reclassified ${n} articles (${shown} visible).`);
}
main().finally(() => prisma.$disconnect());

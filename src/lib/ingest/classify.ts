import type { CategoryRule, CountryRule, LeaderRule } from "./types";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Blank out family / non-leader names that share a surname with a tracked leader
 * (e.g. "Melania Trump" must not count as Donald Trump).
 */
const FAMILY_NOISE: Record<string, RegExp> = {
  trump: /\b(?:(?:Melania|Ivanka|Eric|Barron|Lara|Tiffany|Donald\s+Trump\s+Jr\.?)(?:\s+Trump)?|First\s+Lady(?:\s+Melania)?(?:\s+Trump)?)\b/gi
};

function scrubFamilyNoise(slug: string, text: string): string {
  const re = FAMILY_NOISE[slug];
  return re ? text.replace(re, " ") : text;
}

/** Whole-word matcher. All-caps short terms (US, AI, UK) match case-sensitively. Returns the number of matches. */
function counter(terms: string[]): (text: string) => number {
  const cs = terms.filter(t => t.length <= 4 && t === t.toUpperCase() && /[A-Z]/.test(t));
  const ci = terms.filter(t => !cs.includes(t));
  const b = (list: string[], flags: string) =>
    list.length ? new RegExp(`(?<![A-Za-z0-9])(?:${list.map(esc).join("|")})(?![A-Za-z0-9])`, flags) : null;
  const rcs = b(cs, "g"), rci = b(ci, "gi");
  return text => (rcs ? text.match(rcs)?.length ?? 0 : 0) + (rci ? text.match(rci)?.length ?? 0 : 0);
}

export interface Classification { leaderIds: string[]; countryCodes: string[]; categorySlugs: string[]; reasons: Record<string, string> }

/**
 * Relevance rules (a passing mention is not enough):
 *  1. the leader is named in the headline, or
 *  2. the leader is named at least twice in the snippet, or
 *  3. the leader is named once in the snippet AND the headline is about their country/government (context terms), or
 *  4. the item is from that leader's official government source domain.
 * Family-only surname hits (e.g. Melania Trump) are ignored.
 */
export function buildClassifier(
  leaders: LeaderRule[],
  countries: CountryRule[],
  categories: CategoryRule[],
  officialDomains: Record<string, string> = {}
) {
  const bySlug = new Map(leaders.map(l => [l.slug, l]));
  const L = leaders.map(l => ({ l, name: counter(l.keywords), ctx: counter(l.contextTerms ?? []) }));
  const C = countries.map(c => ({ c, m: counter(c.aliases) }));
  const K = categories.map(k => ({ k, m: counter(k.keywords) }));
  return (title: string, description = "", sourceDomain?: string): Classification | null => {
    const reasons: Record<string, string> = {};
    for (const x of L) {
      const t = scrubFamilyNoise(x.l.slug, title);
      const d = scrubFamilyNoise(x.l.slug, description);
      if (x.name(t) > 0) reasons[x.l.id] = "named in headline";
      else {
        const inDesc = x.name(d);
        if (inDesc >= 2) reasons[x.l.id] = "named repeatedly in summary";
        else if (inDesc === 1 && x.ctx(t) > 0) reasons[x.l.id] = "named in summary of a story about their government";
      }
    }
    if (sourceDomain) {
      const slug = officialDomains[sourceDomain.toLowerCase().replace(/^www\./, "")];
      const official = slug ? bySlug.get(slug) : undefined;
      if (official && !reasons[official.id]) {
        const x = L.find(row => row.l.id === official.id)!;
        const familyRe = FAMILY_NOISE[official.slug];
        const familyOnly =
          !!familyRe &&
          !!title.match(familyRe) &&
          x.name(scrubFamilyNoise(official.slug, title)) === 0 &&
          x.name(scrubFamilyNoise(official.slug, description)) === 0;
        if (!familyOnly) reasons[official.id] = "from official government source";
      }
    }
    const hit = L.filter(x => reasons[x.l.id]).map(x => x.l);
    if (!hit.length) return null;
    const text = `${title}\n${description}`;
    const countryCodes = new Set(C.filter(x => x.m(text) > 0).map(x => x.c.code));
    hit.forEach(l => countryCodes.add(l.countryCode));
    const categorySlugs = K.filter(x => x.m(text) > 0).map(x => x.k.slug);
    return { leaderIds: hit.map(l => l.id), countryCodes: [...countryCodes], categorySlugs, reasons };
  };
}

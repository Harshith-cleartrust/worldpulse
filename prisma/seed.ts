/* Configuration only: countries, categories, leader profiles and news sources (feeds).
   This file contains NO news articles, events or policies. All news comes from external providers via the worker. */
import "dotenv/config";
import { type Reliability, type SourceKind } from "@prisma/client";
import { prisma } from "../src/lib/db";

const countries = [
  { code: "US", name: "United States", aliases: ["United States", "U.S.", "US", "USA", "America", "American", "Washington", "White House"] },
  { code: "RU", name: "Russia", aliases: ["Russia", "Russian", "Moscow", "Kremlin"] },
  { code: "IN", name: "India", aliases: ["India", "Indian", "New Delhi", "Delhi"] },
  { code: "UA", name: "Ukraine", aliases: ["Ukraine", "Ukrainian", "Kyiv", "Zelensky", "Zelenskyy"] },
  { code: "CN", name: "China", aliases: ["China", "Chinese", "Beijing", "Xi Jinping"] },
  { code: "PK", name: "Pakistan", aliases: ["Pakistan", "Pakistani", "Islamabad"] },
  { code: "UK", name: "United Kingdom", aliases: ["United Kingdom", "UK", "Britain", "British", "London"] }
];

const categories = [
  { slug: "economy", name: "Economy", keywords: ["economy", "economic", "inflation", "GDP", "budget", "tax", "taxes", "GST", "growth", "rupee", "rouble", "ruble", "interest rate", "central bank", "recession", "jobs", "fiscal", "markets"] },
  { slug: "trade", name: "Trade", keywords: ["tariff", "tariffs", "trade", "export", "exports", "import", "imports", "duty", "duties", "WTO", "trade deal", "free trade"] },
  { slug: "defence", name: "Defence", keywords: ["defence", "defense", "military", "missile", "missiles", "army", "troops", "drone", "drones", "war", "strike", "strikes", "NATO", "ceasefire", "weapons", "nuclear", "BSF", "armed forces"] },
  { slug: "technology", name: "Technology", keywords: ["AI", "artificial intelligence", "semiconductor", "semiconductors", "chip", "chips", "technology", "tech", "cyber", "digital", "data centre", "data center"] },
  { slug: "international-relations", name: "International Relations", keywords: ["summit", "talks", "bilateral", "diplomatic", "diplomacy", "foreign minister", "envoy", "treaty", "visit", "meets", "meeting", "G20", "BRICS", "SCO", "UN", "state visit"] },
  { slug: "immigration", name: "Immigration", keywords: ["immigration", "immigrant", "immigrants", "visa", "visas", "H-1B", "migrant", "migrants", "deport", "deportation", "border", "asylum"] },
  { slug: "sanctions", name: "Sanctions", keywords: ["sanction", "sanctions", "sanctioned", "embargo", "price cap"] },
  { slug: "energy", name: "Energy", keywords: ["oil", "gas", "energy", "crude", "OPEC", "LNG", "pipeline", "refinery", "fuel", "nuclear power", "atomic"] },
  { slug: "speeches", name: "Speeches and statements", keywords: ["speech", "speeches", "addressed", "addresses", "statement", "remarks", "interview", "press conference", "rally", "told reporters", "Mann Ki Baat", "televised address", "in a post", "wishes", "greets", "congratulat", "शुभकामनाएं", "बधाई", "प्रेस विज्ञप्ति"] },
  { slug: "government-decisions", name: "Government decisions", keywords: ["executive order", "decree", "signs", "signed", "approves", "approved", "cabinet", "ordinance", "notification", "directive", "proclamation", "enacted", "law", "bill", "legislation", "presidential action", "memorandum", "order", "clears", "cleared", "nod", "greenlights", "delimitation", "gazette", "rules", "amendment", "nominations", "निर्णय", "मंजूरी", "अधिसूचना", "अध्यादेश"] },
  { slug: "schemes", name: "Government schemes", keywords: ["scheme", "schemes", "Yojana", "mission", "programme", "program", "welfare", "subsidy", "subsidies", "Abhiyan", "PM-KISAN", "Ayushman", "Jal Jeevan", "Ujjwala", "PMAY", "DBT", "social welfare", "beneficiar", "portal", "योजना", "अभियान", "कल्याण"] },
  { slug: "infrastructure", name: "Infrastructure", keywords: ["infrastructure", "railway", "railways", "highway", "expressway", "airport", "seaport", "metro", "bridge", "Vande Bharat", "power plant", "nuclear plant"] },
  { slug: "governance", name: "Governance", keywords: ["executive order", "cabinet", "parliament", "Congress", "Duma", "Lok Sabha", "Rajya Sabha", "election", "bill", "law", "decree", "ordinance", "court", "delimitation", "panchayat"] }
];

const leaders = [
  { slug: "trump", name: "Donald Trump", role: "President of the United States", countryCode: "US", termStart: "2025-01-20", termNote: "Second, non-consecutive term",
    accent: "#3B82FF", portrait: "/leaders/trump.jpg", fullBody: "/leaders/trump-full.webp", contextTerms: ["White House", "US administration", "Trump administration", "Washington", "United States", "U.S.", "US", "America", "American", "Pentagon", "Congress"],
    topics: [
      { key: "latest", label: "Latest announcements" }, { key: "speeches", label: "Speeches and statements", category: "speeches" },
      { key: "decisions", label: "US government decisions", category: "government-decisions" }, { key: "trade", label: "Tariffs and trade", category: "trade" },
      { key: "immigration", label: "Immigration", category: "immigration" }, { key: "economy", label: "US economy", category: "economy" },
      { key: "defence", label: "Defence", category: "defence" }, { key: "technology", label: "Technology and AI", category: "technology" },
      { key: "relations", label: "International relations", category: "international-relations" }, { key: "india-us", label: "India–US relations", countries: ["IN", "US"] }
    ], keywords: ["Trump", "Donald Trump"], newsQuery: '("Donald Trump" OR "President Trump")', sortOrder: 1,
    focusAreas: ["Tariffs and trade", "Immigration", "US economy", "Technology and AI", "Defence", "International relations", "India–US relations"] },
  { slug: "putin", name: "Vladimir Putin", role: "President of Russia", countryCode: "RU", termStart: "2024-05-07", termNote: "Fifth term",
    accent: "#3FD0E2", portrait: "/leaders/putin.jpg", fullBody: "/leaders/putin-full.webp", contextTerms: ["Russia", "Russian", "Moscow", "Kremlin", "Ukraine", "Ukrainian"],
    topics: [
      { key: "latest", label: "Latest announcements" }, { key: "speeches", label: "Speeches and statements", category: "speeches" },
      { key: "decisions", label: "Russian government decisions", category: "government-decisions" }, { key: "ukraine", label: "Russia–Ukraine", countries: ["RU", "UA"] },
      { key: "defence", label: "Defence and security", category: "defence" }, { key: "energy", label: "Energy and oil", category: "energy" },
      { key: "economy", label: "Economy", category: "economy" }, { key: "sanctions", label: "Sanctions", category: "sanctions" },
      { key: "relations", label: "International relations", category: "international-relations" }, { key: "india-russia", label: "India–Russia relations", countries: ["IN", "RU"] }
    ], keywords: ["Putin", "Vladimir Putin", "Kremlin"], newsQuery: '("Vladimir Putin" OR "President Putin" OR Kremlin)', sortOrder: 2,
    focusAreas: ["Russia–Ukraine", "Defence and security", "Energy and oil", "Sanctions and trade", "Economic policy", "India–Russia relations"] },
  { slug: "modi", name: "Narendra Modi", role: "Prime Minister of India", countryCode: "IN", termStart: "2024-06-09", termNote: "Third consecutive term",
    accent: "#E2A73E", portrait: "/leaders/modi.jpg", fullBody: "/leaders/modi-full.webp", contextTerms: ["India", "Indian", "New Delhi", "Delhi", "BJP", "Lok Sabha", "Union Cabinet"],
    topics: [
      { key: "latest", label: "Latest announcements" }, { key: "speeches", label: "Speeches and statements", category: "speeches" },
      { key: "decisions", label: "Government decisions", category: "government-decisions" }, { key: "schemes", label: "Government schemes", category: "schemes" },
      { key: "economy", label: "Indian economy", category: "economy" }, { key: "relations", label: "Foreign relations", category: "international-relations" },
      { key: "defence", label: "Defence", category: "defence" }, { key: "technology", label: "Technology and AI", category: "technology" },
      { key: "trade", label: "Trade", category: "trade" }, { key: "infrastructure", label: "Infrastructure", category: "infrastructure" },
      { key: "india-us", label: "India–US relations", countries: ["IN", "US"] }, { key: "india-russia", label: "India–Russia relations", countries: ["IN", "RU"] }
    ], keywords: ["Modi", "Narendra Modi", "PM Modi", "Prime Minister Modi", "प्रधानमंत्री", "मोदी", "नरेंद्र मोदी", "नरेन्द्र मोदी"], newsQuery: '("Narendra Modi" OR "PM Modi" OR "Prime Minister Modi")', sortOrder: 3,
    focusAreas: ["Indian economy", "Government schemes", "Foreign relations", "Defence", "Technology and AI", "Infrastructure", "Trade and exports"] }
];

// Feed URLs: verify each once after deploy (Admin → Sources shows the last error per feed).
const sources: { name: string; domain: string; kind: SourceKind; reliability: Reliability; feedUrl?: string }[] = [
  // No feed: attribution for GDELT/NewsAPI hits (feed-bearing outlets below overwrite these on upsert).
  ...[
    ["Ministry of External Affairs, India", "mea.gov.in"], ["PMO India", "pmindia.gov.in"], ["US Department of the Treasury", "home.treasury.gov"],
    ["USCIS", "uscis.gov"], ["Office of the US Trade Representative", "ustr.gov"], ["GOV.UK", "gov.uk"], ["State Duma", "duma.gov.ru"],
    ["Union Budget, Government of India", "indiabudget.gov.in"], ["GST Council", "gstcouncil.gov.in"]
  ].map(([name, domain]) => ({ name, domain, kind: "OFFICIAL" as const, reliability: "OFFICIAL" as const })),
  ...[
    ["Reuters", "reuters.com"], ["Associated Press", "apnews.com"], ["BBC", "bbc.com"], ["The New York Times", "nytimes.com"],
    ["The Washington Post", "washingtonpost.com"], ["The Wall Street Journal", "wsj.com"], ["Financial Times", "ft.com"], ["Bloomberg", "bloomberg.com"],
    ["CNN", "cnn.com"], ["Fox News", "foxnews.com"], ["NDTV", "ndtv.com"]
  ].map(([name, domain]) => ({ name, domain, kind: "NEWS_OUTLET" as const, reliability: "ESTABLISHED" as const })),
  // Feed URLs: newline-separated lists are polled as separate providers for the same outlet.
  { name: "The White House", domain: "whitehouse.gov", kind: "OFFICIAL", reliability: "OFFICIAL",
    feedUrl: "https://www.whitehouse.gov/news/feed/\nhttps://www.whitehouse.gov/presidential-actions/feed/" },
  { name: "President of Russia (Kremlin)", domain: "en.kremlin.ru", kind: "OFFICIAL", reliability: "OFFICIAL", feedUrl: "http://en.kremlin.ru/events/president/news/feed" },
  { name: "Press Information Bureau, India", domain: "pib.gov.in", kind: "OFFICIAL", reliability: "OFFICIAL", feedUrl: "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3" },
  { name: "BBC News", domain: "bbc.co.uk", kind: "NEWS_OUTLET", reliability: "ESTABLISHED",
    feedUrl: "https://feeds.bbci.co.uk/news/world/rss.xml\nhttps://feeds.bbci.co.uk/news/world/asia/india/rss.xml" },
  { name: "The Guardian – World", domain: "theguardian.com", kind: "NEWS_OUTLET", reliability: "ESTABLISHED", feedUrl: "https://www.theguardian.com/world/rss" },
  { name: "Al Jazeera", domain: "aljazeera.com", kind: "NEWS_OUTLET", reliability: "ESTABLISHED", feedUrl: "https://www.aljazeera.com/xml/rss/all.xml" },
  { name: "NPR – Politics", domain: "npr.org", kind: "NEWS_OUTLET", reliability: "ESTABLISHED", feedUrl: "https://feeds.npr.org/1014/rss.xml" },
  { name: "The Hindu", domain: "thehindu.com", kind: "NEWS_OUTLET", reliability: "ESTABLISHED",
    feedUrl: "https://www.thehindu.com/news/national/feeder/default.rss\nhttps://www.thehindu.com/news/international/feeder/default.rss" },
  { name: "The Indian Express – India", domain: "indianexpress.com", kind: "NEWS_OUTLET", reliability: "ESTABLISHED", feedUrl: "https://indianexpress.com/section/india/feed/" },
  { name: "Hindustan Times – India", domain: "hindustantimes.com", kind: "NEWS_OUTLET", reliability: "ESTABLISHED", feedUrl: "https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml" },
  { name: "Times of India – India", domain: "timesofindia.indiatimes.com", kind: "NEWS_OUTLET", reliability: "ESTABLISHED", feedUrl: "https://timesofindia.indiatimes.com/rssfeeds/-2128936835.cms" }
];

async function main() {
  for (const c of countries) await prisma.country.upsert({ where: { code: c.code }, update: c, create: c });
  for (const c of categories) await prisma.category.upsert({ where: { slug: c.slug }, update: c, create: c });
  for (const l of leaders) {
    const data = { ...l, termStart: new Date(l.termStart) };
    await prisma.leader.upsert({ where: { slug: l.slug }, update: data, create: data });
  }
  for (const s of sources) await prisma.newsSource.upsert({ where: { domain: s.domain }, update: s, create: s });

  // Remove any reference events/policies created by earlier versions of this seed (they were not news).
  const oldPolicies = await prisma.policy.deleteMany({ where: { isSeed: true } });
  const oldEvents = await prisma.politicalEvent.deleteMany({ where: { isSeed: true } });
  if (oldPolicies.count || oldEvents.count) console.log(`Removed ${oldEvents.count} seed events and ${oldPolicies.count} seed policies from earlier versions.`);
  console.log(`Seeded configuration: ${countries.length} countries, ${categories.length} categories, ${leaders.length} leaders, ${sources.length} sources. No news records.`);
}

main().finally(() => prisma.$disconnect());

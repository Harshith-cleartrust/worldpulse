/* Offline tests for the pure parts of the pipeline: no network, no database. Run: npm run test:ingest */
import assert from "node:assert/strict";
import { buildClassifier } from "../src/lib/ingest/classify";
import { CLUSTER_THRESHOLD, canonicalUrl, jaccard, stripHtml, titleTokens } from "../src/lib/ingest/normalize";
import { parseFeed } from "../src/lib/ingest/rss";

const classify = buildClassifier(
  [{ id: "t", slug: "trump", countryCode: "US", keywords: ["Trump", "Donald Trump"], contextTerms: ["White House", "US", "America"] },
   { id: "p", slug: "putin", countryCode: "RU", keywords: ["Putin", "Vladimir Putin", "Kremlin"], contextTerms: ["Russia", "Russian", "Moscow"] },
   { id: "m", slug: "modi", countryCode: "IN", keywords: ["Modi", "Narendra Modi"], contextTerms: ["India", "Indian"] }],
  [{ code: "US", aliases: ["United States", "U.S.", "US", "America"] }, { code: "IN", aliases: ["India", "Indian"] }, { code: "UA", aliases: ["Ukraine"] }],
  [{ slug: "trade", keywords: ["tariff", "tariffs", "trade"] }, { slug: "technology", keywords: ["AI", "chips"] }, { slug: "defence", keywords: ["war", "ceasefire"] }]
);
let n = 0; const t = (name: string, fn: () => void) => { fn(); n++; console.log("ok -", name); };

t("matches leader and infers country", () => {
  const c = classify("Trump announces new tariffs on Indian goods")!;
  assert.deepEqual(c.leaderIds, ["t"]); assert.ok(c.countryCodes.includes("US") && c.countryCodes.includes("IN")); assert.deepEqual(c.categorySlugs, ["trade"]);
});
t("ignores substrings (modified ≠ Modi)", () => assert.equal(classify("Rules modified for exporters"), null));
t("all-caps short terms are case-sensitive", () => {
  assert.ok(!classify("Putin tells us about the plan")!.countryCodes.includes("US"));
  assert.ok(classify("Putin warns US over sanctions")!.countryCodes.includes("US"));
  assert.ok(!classify("Modi said the plan was fair")!.categorySlugs.includes("technology"));
  assert.ok(classify("Modi unveils AI mission")!.categorySlugs.includes("technology"));
});
t("multiple leaders", () => assert.deepEqual(classify("Putin and Modi discuss Ukraine ceasefire")!.leaderIds.sort(), ["m", "p"]));
t("irrelevant article rejected", () => assert.equal(classify("Champions League final preview"), null));
t("family-only Trump mentions are not Donald Trump", () => {
  assert.equal(classify("First Lady Melania Trump Unveils White House Christmas"), null);
  assert.equal(classify("Melania Trump Welcomes Foster Care Children to the White House"), null);
  assert.ok(classify("Trump announces new tariffs on steel")!.leaderIds.includes("t"));
});
t("official government domain counts without naming the leader", () => {
  const withOfficial = buildClassifier(
    [{ id: "t", slug: "trump", countryCode: "US", keywords: ["Trump", "Donald Trump"], contextTerms: ["White House"] },
     { id: "m", slug: "modi", countryCode: "IN", keywords: ["Modi", "Narendra Modi", "प्रधानमंत्री"], contextTerms: ["India"] }],
    [{ code: "US", aliases: ["United States", "US"] }, { code: "IN", aliases: ["India"] }],
    [{ slug: "government-decisions", keywords: ["executive order", "nominations", "bill"] }, { slug: "schemes", keywords: ["scheme", "Yojana"] }],
    { "whitehouse.gov": "trump", "pib.gov.in": "modi" }
  );
  assert.deepEqual(withOfficial("Nominations Sent to the Senate", "", "whitehouse.gov")!.leaderIds, ["t"]);
  assert.ok(withOfficial("Nominations Sent to the Senate", "", "whitehouse.gov")!.categorySlugs.includes("government-decisions"));
  assert.deepEqual(withOfficial("प्रधानमंत्री ने नई योजना का शुभारंभ किया", "", "pib.gov.in")!.leaderIds, ["m"]);
  assert.equal(withOfficial("First Lady Melania Trump Unveils Christmas", "", "whitehouse.gov"), null);
});
t("undated RSS items are kept with fetch time", () => {
  const xml = `<?xml version="1.0"?><rss version="2.0"><channel><item><title>Undated PIB note</title><link>https://pib.gov.in/a</link></item></channel></rss>`;
  const when = new Date("2026-12-01T10:00:00Z");
  const r = parseFeed(xml, { name: "PIB", domain: "pib.gov.in" }, when);
  assert.equal(r.length, 1);
  assert.equal(r[0].publishedAt.toISOString(), when.toISOString());
});
t("passing mention in the snippet is not enough", () => {
  assert.equal(classify("Champions League final preview", "Fans, including one who once met Putin, gathered early."), null);
});
t("one snippet mention counts when the headline is about the leader's country", () => {
  assert.deepEqual(classify("Russia raises key interest rate", "The decision follows comments by Putin last week.")!.leaderIds, ["p"]);
});
t("repeated snippet mentions count", () => {
  assert.deepEqual(classify("Summit ends without a deal", "Modi spoke first. Later Modi met delegates.")!.leaderIds, ["m"]);
});
t("canonical URL strips tracking and amp", () => {
  assert.equal(canonicalUrl("http://www.example.com/news/story/amp/?utm_source=x&id=2#top"), "https://example.com/news/story?id=2");
  assert.equal(canonicalUrl("https://example.com/a/?fbclid=1"), canonicalUrl("https://www.example.com/a"));
});
t("html stripped from snippets", () => assert.equal(stripHtml("<p>Hello &amp; <b>world</b></p>"), "Hello & world"));
t("similar headlines cluster, different ones don't", () => {
  const a = titleTokens("Trump announces new tariffs on Indian goods over Russian oil");
  const b = titleTokens("Trump imposes tariffs on Indian goods citing Russian oil purchases");
  const c = titleTokens("Modi inaugurates new airport in Navi Mumbai");
  assert.ok(jaccard(a, b) >= CLUSTER_THRESHOLD, `similar: ${jaccard(a, b)}`);
  assert.ok(jaccard(a, c) < CLUSTER_THRESHOLD);
});
t("parses RSS 2.0", () => {
  const xml = `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>X</title>
    <item><title><![CDATA[Putin meets envoy in Moscow]]></title><link>https://example.com/a</link><description><![CDATA[<p>Talks on <b>Ukraine</b>.</p>]]></description>
    <pubDate>Fri, 27 Nov 2026 09:30:00 GMT</pubDate><media:thumbnail url="https://example.com/i.jpg"/></item>
    <item><title>No date</title><link>https://example.com/b</link></item></channel></rss>`;
  const r = parseFeed(xml, { name: "Example", domain: "example.com" });
  assert.equal(r.length, 2); assert.equal(r[0].title, "Putin meets envoy in Moscow"); assert.equal(r[0].description, "Talks on Ukraine.");
  assert.equal(r[0].imageUrl, "https://example.com/i.jpg"); assert.equal(r[0].publishedAt.toISOString(), "2026-11-27T09:30:00.000Z");
  assert.equal(r[1].title, "No date");
});
t("parses Atom", () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Modi addresses parliament</title>
    <link rel="alternate" href="https://example.org/x"/><link rel="enclosure" href="https://example.org/x.mp3"/>
    <published>2026-11-27T08:00:00Z</published><summary>Speech text</summary></entry></feed>`;
  const r = parseFeed(xml, { name: "Org", domain: "example.org" });
  assert.equal(r[0].url, "https://example.org/x"); assert.equal(r[0].description, "Speech text");
});
console.log(`\n${n} tests passed`);

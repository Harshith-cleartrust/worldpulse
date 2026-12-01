# World Pulse

Neutral tracking of what Donald Trump, Vladimir Putin and Narendra Modi announce and decide.
**Every article on the site comes from an external news provider.** The project contains no hardcoded
articles, seed news, sample events or fallback stories. If no provider has run, the site says **Not configured**
and shows nothing.

## How news gets in

```
 GDELT API ─┐                       ┌─> PostgreSQL ──> pages (server-rendered, newest first)
 RSS feeds ─┼─> worker (every 30 s, ─┤                       │
 NewsAPI  ──┘   fetches due sources) └─> /api/stream (SSE) ──┘ open pages update without a reload
```

The **worker** (`npm run worker`) is a separate always-on process, so ingestion continues whether or not anyone has the site open.
Every 30 seconds it claims the sources that are due. Claims use a database row lock, so several workers or a cron trigger can't double-fetch.

| Provider | Default interval | Notes |
|---|---|---|
| RSS feeds (one schedule per feed) | 2 min (`RSS_INTERVAL_SEC`) | Conditional requests (ETag / Last-Modified): an unchanged feed answers 304 and costs almost nothing |
| GDELT DOC API | 5 min (`GDELT_INTERVAL_SEC`) | Free, no key. GDELT itself refreshes every 15 min, so polling faster adds nothing |
| NewsAPI (optional) | 45 min (`NEWSAPI_INTERVAL_SEC`) | Free plan: 100 requests a day, development use only. Raise the rate only on a paid plan |

None of these providers offers webhooks, so the worker polls on a schedule. A failing source backs off (doubling, up to 30 min) and recovers automatically.

For each item:
1. **Relevance.** A passing mention isn't enough. An article joins a tracker if the leader is named in the headline, named twice in the summary, or named once in the summary of a story whose headline is about their government or country (`Leader.contextTerms`). An article can belong to several trackers.
2. **Freshness.** Items older than 3 days or dated in the future aren't stored. Publication dates are kept exactly as the provider gives them and are never changed later.
3. **Duplicates** are detected by canonical URL, the provider's own id (RSS guid, GDELT/NewsAPI URL), source plus headline, and a content fingerprint. A known article is never inserted again. Only changed metadata is updated: a longer summary, an image, the publisher's "updated" time or an edited headline.
4. **Related coverage.** Similar headlines from the last 48 hours are grouped under one story with "Related coverage from N more sources".
5. **Storage** in PostgreSQL, plus a run log and per-source health (`ProviderState`).
6. **AI summary** (optional). Written from the headline and publisher snippet only, labelled, linked to the original and held for editor review.

AI never creates articles. "Explain this" uses only the stored text of that story and its related coverage, and the server attaches the citation links itself.

## Status shown on every page

| Status | When |
|---|---|
| **Connected** | A source fetched successfully in the last 10 minutes |
| **Fetching updates…** | A source is being fetched right now |
| **Delayed** | No successful fetch in the last 10 minutes, but not every source is failing |
| **Provider error** | Every source's last attempt failed (each error is listed) |
| **Not configured** | No source has ever run |

Pages also show the last successful fetch, the newest article's publication time and how many sources are working.
When sources fail, previously retrieved genuine articles stay visible with their original dates.

## Go live

You need a PostgreSQL database, a host for the website, an always-on host for the worker, and outbound internet access from both.
No API key is required, because GDELT and RSS are free. `NEWSAPI_KEY` and the AI variables are optional.

```bash
cp .env.example .env                 # set DATABASE_URL, CRON_SECRET, ADMIN_PASSWORD
npm install
npx prisma migrate deploy            # creates tables
npm run db:seed                      # configuration only: leaders, countries, categories, feeds
npm run worker                       # keep this running (separate process or service)
npm run build && npm start           # the website
npm run verify                       # real-provider check (below), with the worker running
```

Hosting examples: the website on Vercel; the worker as a background service on Railway, Render, Fly.io or any VM. Both need the same `DATABASE_URL`.
`/api/stream` uses Server-Sent Events. On serverless hosts each connection closes after about 4.5 minutes and the browser reconnects automatically without missing articles.
The GitHub Actions workflow is an optional backup trigger (GitHub can delay scheduled runs); the worker is the main scheduler.

### Verifying with real providers
`npm run verify` runs these checks against your database and the real providers, and exits non-zero on any failure. Add `SITE_URL=https://your.site` to include the live-stream check.

1. External provider requests succeed (GDELT and each RSS feed).
2. A real article about a tracked leader is retrieved.
3. Its publication date is stored exactly as provided.
4. It's in PostgreSQL.
5. It appears in the right tracker or trackers.
6. Re-processing the same response inserts nothing.
7. The background worker runs again by itself (waits up to `VERIFY_WAIT_MIN`, default 6 minutes).
8. A newly published article is stored automatically. This is marked inconclusive, not failed, if no source publishes anything during the wait.
9. The site's update stream delivers it (needs `SITE_URL`).

`npm run test:pipeline` proves the same mechanics with a local test feed and no internet. Use a throwaway database: it disables the other feeds during the run, and its `[TEST FIXTURE]` items are deleted afterwards.
`npm run test:ingest` runs unit tests for relevance, URLs, clustering and feed parsing.

## Upgrading from 0.3
Version 0.4 adds tables and columns, and `npm run db:seed` now deletes the reference events and policies that earlier versions created.
Back up first. Then run `npx prisma migrate dev` (or recreate the database and run `migrate deploy`), then `npm run db:seed`, then `npm run reclassify` to apply the stricter relevance rules to stored articles.

## Admin
`/admin` (user `admin`, password `ADMIN_PASSWORD`) shows each source's schedule and errors, and the run history (what triggered each run, plus new, duplicate, updated and skipped counts). It also has summary review, hiding an article, and running every source now.

## Characters
Transparent cut-outs of the supplied illustration (`public/leaders/*-full.webp`), animated in 2.5D: breathing, glowing platforms, camera tilt, hover lift and a click-forward transition into each tracker.

## Prisma note
The client runs without Prisma's native query engine (`@prisma/adapter-pg`). Migrations use the standard schema engine. On machines that can't download Prisma's engine binaries, set `PRISMA_JS_SCHEMA_ENGINE=1` to use the bundled WASM engine for `migrate diff`.

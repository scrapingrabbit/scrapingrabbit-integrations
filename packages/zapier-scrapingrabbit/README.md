# ScrapingRabbit for Zapier

A [Zapier Platform CLI](https://docs.zapier.com/platform/build-cli/overview) integration for the [ScrapingRabbit](https://scrapingrabbit.com) web data API.

## What it does

Built for Zapier's public directory, so actions are task-based: none is named after a third-party site, and the app's text never says "scraping" (Zapier requirement 1.7). Each action takes a link or a query and routes to the right API endpoint itself.

**Actions**
- Get Video Transcript (video link; routes by the link's host; adds a joined `text` field)
- Get Video Details (video link)
- Get Profile Details (profile or channel link)
- Get Reviews (app store link)
- Get Domain Authority, Get Website Traffic, Get Domain Age (domain)
- Verify Email Address
- Make an API Call (GET any endpoint path; a leading `/` or `/v1` is optional)

**Searches**
- Find Search Results (query plus a Result Type dropdown with generic values: News articles, Local businesses, Apps, Search suggestions; returns the first result plus the whole list)
- Find Social Profiles (one username, checked on each supported network; one row with a `profiles` list)

Links from unsupported sites fail before any request with a message pointing to scrapingrabbit.com/docs.

**Auth:** API key (custom auth), sent in the `x-api-key` header. The connection test calls `GET /v1/account/credits`, which costs nothing. The connection label shows only the last 4 characters of the key.

**Errors:** API refusals become Zapier errors showing the API's code and message (for example `PAYMENT_REQUIRED: ...`). A per-minute 429 becomes a `ThrottledError` that keeps the API's message and honours `Retry-After`; a daily-limit 429 is a plain error. 502/503/504 (for example `UPSTREAM_TIMEOUT`) add a hint to retry. Failed calls are not charged.

## How the actions are generated

The actions are listed once in `spec/public-actions.json` at the repo root (shared with the Make app): label, description, input and routes (by host, by result type, direct, or all). `scripts/generate.js` resolves each route against the OpenAPI file with `../../scripts/public-actions.mjs` (path, credits, sample answer, list field) and writes `lib/actions.generated.json`; it fails if an endpoint or parameter disappears from the spec. `test/app.test.js` also fails if any user-facing text names a third-party site or says "scrape".

## Develop

```sh
npm install
npm run generate    # reads ../../spec/openapi.json, SCRAPINGRABBIT_SPEC=<path or URL>, or the live spec
npm test            # app tester + nock, no network
npm run validate    # zapier-platform validate (no login needed)
SCRAPINGRABBIT_API_KEY=... npm run smoke   # optional, free: runs the auth test against the real API
```

The CLI binary is `zapier-platform` (installed as a dev dependency); the global install also offers it as `zapier`.

## Publish

See `SUBMISSION.md` at the repo root: `zapier login`, `zapier register`, `zapier push`, then invite testers and request publishing.

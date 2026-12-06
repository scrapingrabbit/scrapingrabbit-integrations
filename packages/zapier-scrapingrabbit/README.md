# ScrapingRabbit for Zapier

A [Zapier Platform CLI](https://docs.zapier.com/platform/build-cli/overview) integration for the [ScrapingRabbit](https://scrapingrabbit.com) web data API.

## What it does

**Actions**
- Get YouTube Transcript, Get TikTok Transcript, Get X Video Transcript (each adds a joined `text` field)
- Get YouTube Tags
- Get Google News, Get Google Maps Search
- Get Domain Authority
- Get Email Verification

**Searches**
- Find YouTube Channel, Find TikTok Profile, Find Instagram Profile, Find Snapchat Profile

Not included because the public API does not offer them yet: Google web search and "scrape any URL".

**Auth:** API key (custom auth), sent in the `x-api-key` header. The connection test calls `GET /v1/account/credits`, which costs nothing. The connection label shows only the last 4 characters of the key.

**Errors:** API refusals become Zapier errors showing the API's code and message (for example `PAYMENT_REQUIRED: ...`). 429s become Zapier `ThrottledError`s that honour `Retry-After`. Failed calls are not charged.

## How the actions are generated

`scripts/generate.js` reads the OpenAPI file and writes `lib/operations.generated.json`. The only hand-written part is the short list of which operationIds become actions or searches; paths, labels, help text, input fields and sample output all come from the spec, and the script fails if a selected operation disappears from the spec. To add an endpoint, add its operationId to `spec/featured-operations.json` at the repo root and run `npm run generate`.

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

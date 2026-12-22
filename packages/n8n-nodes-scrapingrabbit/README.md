# n8n-nodes-scrapingrabbit

An [n8n](https://n8n.io) community node for the [ScrapingRabbit](https://scrapingrabbit.com) web data API. One node gets YouTube transcripts and comments, TikTok and Instagram profiles, X video transcripts, Amazon and Walmart products, Google Trends, Maps and News, App Store data, and SEO metrics (domain age, domain authority, website traffic, email checks) as JSON.

The node is also marked `usableAsTool`, so AI Agent nodes can call it.

## Install

In n8n: **Settings > Community Nodes > Install**, enter `n8n-nodes-scrapingrabbit`, and accept the risk prompt. See n8n's [community nodes guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Credentials

1. Sign in at https://scrapingrabbit.com/login to get a free key (free credits on sign-up, no card). Your first key is created for you and shown once on the dashboard.
2. In n8n, add a **ScrapingRabbit API** credential and paste the key. n8n checks it against `GET /v1/account/credits`, which costs nothing.

The key is sent in the `x-api-key` header, never in the URL.

## Operations

Pick a **Resource** (YouTube, TikTok, Instagram, X (Twitter), Amazon, Walmart, Google, Apple App Store, Snapchat, SEO, Account) and an **Operation**. Each operation shows its credit cost. The node outputs the `data` field of the API response, so fields map straight into the next node.

Errors from the API (bad key, out of credits, rate limit, nothing found) stop the node with the API's code and message, or pass through as an error item when **Continue On Fail** is on. Failed calls are not charged.

## Upgrading from 0.2.4 or older

Check your Google, X (Twitter), Apple App Store and SEO nodes once after the update. n8n does not save an operation that was the default, and some defaults changed before 0.3.0, so a node you never changed can open on a different operation:

| Resource | You had | It may now show |
|---|---|---|
| Google | Google Ads Transparency Ads, or Google Maps Search (0.1.x) | Google Ads Transparency Ad |
| X (Twitter) | X Video Transcript | X (Twitter) Post |
| Apple App Store | app reviews (0.2.0 or older) | App Store App |
| SEO | Google Autocomplete | it moved to the Google resource |

Pick the operation again and save. Defaults are fixed from 0.3.0 on.

## Keeping the operation list current

The resources, operations and fields are generated from the API's OpenAPI file, not written by hand:

Use Node 24: with npm 10 (Node 22) `npm ci` stops with a lock file error.

```sh
npm run generate   # reads ../../spec/openapi.json, or SCRAPINGRABBIT_SPEC=<path or URL>, or the live spec
npm test           # builds, then checks every spec path is one operation with the right fields
npm run lint
```

The generator stops when a new resource has no default operation: add it to `scripts/defaults.json`. Never change a default that was published, because n8n leaves default values out of saved workflows.

Optional live check (free, uses the balance endpoint only): `SCRAPINGRABBIT_API_KEY=... npm run smoke`.

## Compatibility

Built with `@n8n/node-cli` 1.4.3 against n8n API version 1. No runtime dependencies.

## License

MIT

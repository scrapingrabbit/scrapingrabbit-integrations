# ScrapingRabbit for Make (custom app definitions)

Paste-ready definitions for a [Make](https://www.make.com) custom app that calls the [ScrapingRabbit](https://scrapingrabbit.com) API. Generated from the OpenAPI spec by `npm run generate`.

## What's in `app/`

| File | Make editor tab |
|---|---|
| `base.json` | App > **Base** (base URL, `x-api-key` header from the connection, error message from the API's `code` and `message`, key scrubbed from logs) |
| `connection/metadata.json` | Name, label and type (**API key / Basic**) when creating the connection |
| `connection/parameters.json` | Connection > **Parameters** |
| `connection/communication.json` | Connection > **Communication** (tests the key against the free `GET /v1/account/credits`) |
| `modules/<name>/metadata.json` | Name, label, description, type and connection when creating the module (`path` and `credits` are for reference only) |
| `modules/<name>/communication.json` | Module > **Communication** |
| `modules/<name>/static-parameters.json` | Module > **Static parameters** |
| `modules/<name>/mappable-parameters.json` | Module > **Mappable parameters** |
| `modules/<name>/interface.json` | Module > **Interface** (inferred from the API's saved example response) |
| `modules/<name>/samples.json` | Module > **Samples** |

Modules (13): **Make an API Call** (the universal module Make requires; GET any path relative to `https://api.scrapingrabbit.com`), Get YouTube Transcript, Get TikTok Transcript, Get X Video Transcript, Get YouTube Tags, Get Google News, Get Google Maps Search, Get Domain Authority (a search module: one bundle per domain row, with the `limit` input Make requires), Get Email Verification, Find YouTube Channel, Find TikTok Profile, Find Instagram Profile, Find Snapchat Profile. The list (apart from the universal module) comes from `../../spec/featured-operations.json`.

**Before Make's public review:** Make's prerequisites say a scraper app "can't include the name of a third-party service in your app or module names". These labels name YouTube, TikTok, Instagram and others, which is fine for a private or invite-link app but would need renaming (an owner decision) before requesting approval. See `SUBMISSION.md`.

## Import steps (Make web editor)

1. In Make, open **Custom apps** (left menu; in some plans under **More**) > **Create a new app**. Name `scrapingrabbit`, label `ScrapingRabbit`, description and the blue logo (`../n8n-nodes-scrapingrabbit/icons/scrapingrabbit.svg`, export as a 512x512 PNG), theme `#2563EB`.
2. **Base** tab: replace the content with `app/base.json`. Save.
3. **Connections** > **Create a new connection**: label `ScrapingRabbit`, type **API key**. Paste `connection/communication.json` into **Communication** and `connection/parameters.json` into **Parameters**. Save.
4. For each folder in `app/modules/`: **Modules** > **Create a new module**. Use the values in its `metadata.json` (type **Action**, **Search** where it says `search`, **Universal** (REST) for `makeApiCall`; connection `ScrapingRabbit`). Then paste `communication.json`, `static-parameters.json`, `mappable-parameters.json`, `interface.json` and `samples.json` into the tabs with those names. Save.
5. Test: create a scenario, add a ScrapingRabbit module, create the connection with a real key, and run once.

Make's VS Code extension (Make Apps Editor) can also hold these files, but it works by cloning an app that already exists in Make, and Make now marks it deprecated, so create the app in the web editor first (steps 1 to 3) and paste the rest.

## Develop

```sh
npm run generate   # reads ../../spec/openapi.json, SCRAPINGRABBIT_SPEC=<path or URL>, or the live spec
npm test           # structural checks against the spec (Make's IML runtime is not available offline)
SCRAPINGRABBIT_API_KEY=... npm run smoke   # optional, free: sends the connection's test request
```

Not verified offline: that Make's IML evaluates these templates exactly as intended. Step 5 is the real test.

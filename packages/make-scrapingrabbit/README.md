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

Modules (11), built for Make's public app review: task-based, with no third-party site in any module name, description or option, and no "scraping" in user-facing text (Make's scraper-app rule). Each takes a link or a query and routes to the right API endpoint itself.

| Module | Type | Input | Routes by |
|---|---|---|---|
| Get a video transcript | Action | video link | link host |
| Get a video | Action | video link | link host |
| Get a profile | Action | profile or channel link | link host (a username is pulled out of the link where the endpoint needs one) |
| Search reviews | Search | app store link | link host |
| Search results | Search | query + Result Type (News articles, Local businesses, Apps, Search suggestions) | the dropdown |
| Check a username | Action | username | calls every supported network, outputs one `profiles` list |
| Get a domain authority report, Get a website traffic estimate, Get a domain age | Action | domain | one endpoint each |
| Verify an email address | Action | email | one endpoint |
| Make an API Call | Universal | path + query string | any GET path; a leading `/` or `/v1` is optional |

Search modules have the `limit` input Make requires. A link from an unsupported site makes the module fail with "This link is not supported yet..." (a free balance call marked invalid; nothing is charged). The list lives in `../../spec/public-actions.json`, shared with the Zapier app; paths, credits, interfaces and samples come from the OpenAPI spec.

How host routing works in IML: each route is a request with a `condition` that runs `replace()` with the route's whole-link pattern and checks the result equals a marker, since IML has no regex test. `test/app.test.mjs` runs the same patterns in JS.

## Import steps (Make web editor)

1. In Make, open **Custom apps** (left menu; in some plans under **More**) > **Create a new app**. Name `scrapingrabbit`, label `ScrapingRabbit`, description and the blue logo ([scrapingrabbit.svg](https://github.com/scrapingrabbit/n8n-nodes-scrapingrabbit/blob/main/icons/scrapingrabbit.svg), export as a 512x512 PNG), theme `#2563EB`.
2. **Base** tab: replace the content with `app/base.json`. Save.
3. **Connections** > **Create a new connection**: label `ScrapingRabbit`, type **API key**. Paste `connection/communication.json` into **Communication** and `connection/parameters.json` into **Parameters**. Save.
4. For each folder in `app/modules/`: **Modules** > **Create a new module**. Use the values in its `metadata.json` (type **Action**, **Search** where it says `search`, **Universal** (REST) for `makeApiCall`; connection `ScrapingRabbit`; the description goes in the module's description field). Then paste `communication.json`, `static-parameters.json`, `mappable-parameters.json`, `interface.json` and `samples.json` into the tabs with those names. Save.
5. Test: create a scenario, add a ScrapingRabbit module, create the connection with a real key, and run once.

Make's VS Code extension (Make Apps Editor) can also hold these files, but it works by cloning an app that already exists in Make, and Make now marks it deprecated, so create the app in the web editor first (steps 1 to 3) and paste the rest.

## Develop

```sh
npm run generate   # reads ../../spec/openapi.json, SCRAPINGRABBIT_SPEC=<path or URL>, or the live spec
npm test           # structural checks against the spec (Make's IML runtime is not available offline)
SCRAPINGRABBIT_API_KEY=... npm run smoke   # optional, free: sends the connection's test request
```

The connection sends the key as it was pasted: it is not trimmed and not checked for other characters than a key has.

Not verified offline: that Make's IML evaluates these templates exactly as intended (request `condition`s, `replace()` with a `/regex/flags` string and `$1`, `temp` across requests, `valid: false` with a custom message, status-specific error types). Step 5 is the real test: run every module once, including an unsupported link and a bad key.

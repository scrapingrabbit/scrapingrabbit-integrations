# n8n-nodes-scrapingrabbit

An [n8n](https://n8n.io) community node for the [ScrapingRabbit](https://scrapingrabbit.com) web data API. One node gets YouTube transcripts and comments, TikTok and Instagram profiles, X video transcripts, Amazon and Walmart products, Google Trends, Maps and News, App Store data, and SEO metrics (domain age, domain authority, website traffic, email checks) as JSON.

The node is also marked `usableAsTool`, so AI Agent nodes can call it.

## Install

From version 3.0, n8n turns unverified community nodes off by default. On your self-hosted n8n, set `N8N_UNVERIFIED_PACKAGES_ENABLED=true` ([n8n's list of settings](https://docs.n8n.io/hosting/configuration/environment-variables/nodes/)) and restart it. On version 2 you can skip this step, unless someone turned them off.

Then, in n8n: **Settings > Community Nodes > Install**, enter `n8n-nodes-scrapingrabbit`, and accept the risk prompt. See n8n's [community nodes guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Credentials

1. Sign in at https://scrapingrabbit.com/login to get a free key (free credits on sign-up, no card). Your first key is created for you and shown once on the dashboard.
2. In n8n, add a **ScrapingRabbit API** credential and paste the key. n8n checks it against `GET /v1/account/credits`, which costs nothing.

The key is sent in the `x-api-key` header, never in the URL.

## Operations

Pick a **Resource** (YouTube, TikTok, Instagram, Facebook, LinkedIn, X (Twitter), Amazon, Walmart, Google, Apple App Store, Snapchat, SEO, Account) and an **Operation**. Each operation shows its credit cost. The node outputs the `data` field of the API response, so fields map straight into the next node.

Errors from the API (bad key, out of credits, rate limit, nothing found) stop the node with the API's code and message, or pass through as an error item when **Continue On Fail** is on. Failed calls are not charged.

## Example workflows

Copy a block, click the empty n8n canvas and paste. Then open the ScrapingRabbit node and pick your credential. Each run makes one call; the node shows what it costs.

### YouTube transcript to plain text

Gets the transcript of one video and joins its lines into one `text` field. Put the link of your own video in **URL**.

```json
{
  "name": "YouTube transcript to plain text",
  "nodes": [
    {
      "parameters": {},
      "id": "5c1a7b1e-0001-4000-8000-000000000001",
      "name": "Start",
      "type": "n8n-nodes-base.manualTrigger",
      "typeVersion": 1,
      "position": [
        0,
        0
      ]
    },
    {
      "parameters": {
        "resource": "youtube",
        "operation": "youtubeTranscript",
        "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "language": ""
      },
      "id": "5c1a7b1e-0001-4000-8000-000000000002",
      "name": "Get transcript",
      "type": "n8n-nodes-scrapingrabbit.scrapingRabbit",
      "typeVersion": 1,
      "position": [
        220,
        0
      ]
    },
    {
      "parameters": {
        "assignments": {
          "assignments": [
            {
              "id": "5c1a7b1e-0001-4000-8000-000000000014",
              "name": "video_id",
              "value": "={{ $json.videoId }}",
              "type": "string"
            },
            {
              "id": "5c1a7b1e-0001-4000-8000-000000000015",
              "name": "text",
              "value": "={{ $json.transcript.map((line) => line.text).join(' ') }}",
              "type": "string"
            }
          ]
        },
        "options": {}
      },
      "id": "5c1a7b1e-0001-4000-8000-000000000003",
      "name": "Join the lines",
      "type": "n8n-nodes-base.set",
      "typeVersion": 3.4,
      "position": [
        440,
        0
      ]
    }
  ],
  "connections": {
    "Start": {
      "main": [
        [
          {
            "node": "Get transcript",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Get transcript": {
      "main": [
        [
          {
            "node": "Join the lines",
            "type": "main",
            "index": 0
          }
        ]
      ]
    }
  },
  "settings": {
    "executionOrder": "v1"
  }
}
```

### Google suggestions for a search

Takes a search from an earlier step and returns one row per suggestion (`value`, `relevance`, `type`). Replace the **Search** node with your own source, such as a sheet: the node makes one call per incoming item.

```json
{
  "name": "Google suggestions for a search",
  "nodes": [
    {
      "parameters": {},
      "id": "5c1a7b1e-0002-4000-8000-000000000001",
      "name": "Start",
      "type": "n8n-nodes-base.manualTrigger",
      "typeVersion": 1,
      "position": [
        0,
        0
      ]
    },
    {
      "parameters": {
        "assignments": {
          "assignments": [
            {
              "id": "5c1a7b1e-0002-4000-8000-000000000025",
              "name": "query",
              "value": "youtube transcript",
              "type": "string"
            }
          ]
        },
        "options": {}
      },
      "id": "5c1a7b1e-0002-4000-8000-000000000002",
      "name": "Search",
      "type": "n8n-nodes-base.set",
      "typeVersion": 3.4,
      "position": [
        220,
        0
      ]
    },
    {
      "parameters": {
        "resource": "google",
        "operation": "googleAutocomplete",
        "query": "={{ $json.query }}"
      },
      "id": "5c1a7b1e-0002-4000-8000-000000000003",
      "name": "Get suggestions",
      "type": "n8n-nodes-scrapingrabbit.scrapingRabbit",
      "typeVersion": 1,
      "position": [
        440,
        0
      ]
    },
    {
      "parameters": {
        "fieldToSplitOut": "suggestions",
        "options": {}
      },
      "id": "5c1a7b1e-0002-4000-8000-000000000004",
      "name": "One row per suggestion",
      "type": "n8n-nodes-base.splitOut",
      "typeVersion": 1,
      "position": [
        660,
        0
      ]
    }
  ],
  "connections": {
    "Start": {
      "main": [
        [
          {
            "node": "Search",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Search": {
      "main": [
        [
          {
            "node": "Get suggestions",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Get suggestions": {
      "main": [
        [
          {
            "node": "One row per suggestion",
            "type": "main",
            "index": 0
          }
        ]
      ]
    }
  },
  "settings": {
    "executionOrder": "v1"
  }
}
```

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

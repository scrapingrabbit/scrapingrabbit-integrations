# langchain-scrapingrabbit (JavaScript)

LangChain.js tools and a document loader for the [ScrapingRabbit](https://scrapingrabbit.com) web data API: YouTube, TikTok and X transcripts, YouTube comments and channels, TikTok, Instagram, Snapchat, Facebook and LinkedIn profiles, Facebook Marketplace and ad libraries, LinkedIn jobs, Amazon and Walmart products, Google Trends, Maps and News, App Store data, and SEO metrics.

## Install

```sh
npm install langchain-scrapingrabbit @langchain/core zod
```

`@langchain/core` and `zod` are peer dependencies, so the tools use the same copies as the rest of your app (zod 3.25+ or 4).

Sign in at https://scrapingrabbit.com/login to get a free key (free credits on sign-up, no card; your first key is shown once on the dashboard), then set `SCRAPINGRABBIT_API_KEY`, or pass `apiKey` to any constructor.

## Tools

```ts
import { getScrapingRabbitTools, ScrapingRabbitTool } from "langchain-scrapingrabbit";

// Every data endpoint as a tool (193 in version 0.5.0), or filter by group or name.
const tools = getScrapingRabbitTools({ groups: ["YouTube", "SEO"] });

// One endpoint
const transcript = new ScrapingRabbitTool({ endpoint: "youtube_transcript" });
const text = await transcript.invoke({ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });

// With an agent
import { createAgent } from "langchain";
const agent = createAgent({ model: "openai:gpt-4.1-mini", tools });
```

Tool names are `scrapingrabbit_<endpoint>`, for example `scrapingrabbit_tiktok_profile_viewer`. Each tool's description includes its credit cost. When the API refuses a call (no credits, nothing found, rate limit) the tool returns `Error: CODE: message` as text so the agent can react; failed calls are not charged.

## Document loader

```ts
import { ScrapingRabbitLoader } from "langchain-scrapingrabbit";

const docs = await new ScrapingRabbitLoader({
  endpoint: "youtube_transcript",
  params: { url: "https://youtu.be/dQw4w9WgXcQ" },
}).load();
// docs[0].pageContent is the spoken text; metadata has videoId, language, source, endpoint.
```

Transcript endpoints (`youtube_transcript`, `tiktok_transcript`, `x_video_transcript`) give plain text. Any other endpoint gives its JSON as the page content. There is no general "scrape any URL" endpoint in the public API yet.

## Client

`new ScrapingRabbitClient().call("google_news_search", { query: "openai" })` returns the response's `data` or throws `ScrapingRabbitError` (with `status` and `code`).

## Endpoint list

`src/endpoints.generated.ts` is generated from the API's OpenAPI file, not written by hand:

```sh
npm run generate   # reads ../../spec/openapi.json, SCRAPINGRABBIT_SPEC=<path or URL>, or the live spec
npm test           # builds, then runs mocked-HTTP tests
SCRAPINGRABBIT_API_KEY=... npm run smoke   # optional, free: checks the balance endpoint
```

## License

MIT

# ScrapingRabbit integrations

Connectors for the ScrapingRabbit public API (`https://api.scrapingrabbit.com/v1`), one package per platform. All of them derive their operations from the API's OpenAPI file.

| Package | Platform | Operations |
|---|---|---|
| `packages/n8n-nodes-scrapingrabbit` | n8n community node | all 31 spec operations (resource and operation pickers) |
| `packages/langchain-scrapingrabbit-js` | LangChain.js tools and loader | all 30 data endpoints as tools, plus a loader |
| `packages/langchain-scrapingrabbit-py` | LangChain Python tools and loader | same as JS |
| `packages/zapier-scrapingrabbit` | Zapier CLI app | 8 actions and 4 searches from `spec/featured-operations.json` |
| `packages/make-scrapingrabbit` | Make custom app (paste-ready JSON) | 12 featured modules plus the universal module |

`spec/openapi.json` is a snapshot of https://scrapingrabbit.com/openapi.json. Refresh it with `node scripts/fetch-spec.mjs`, run each package's generator, and commit. Publishing steps are in `SUBMISSION.md`.

# ScrapingRabbit integrations

Connectors for the ScrapingRabbit public API (`https://api.scrapingrabbit.com/v1`), one package per platform. All of them derive their operations from the API's OpenAPI file.

| Package | Platform | Operations |
|---|---|---|
| `packages/n8n-nodes-scrapingrabbit` | n8n community node | the 173 operations in the bundled spec, version 0.4.0 (resource and operation pickers) |
| `packages/langchain-scrapingrabbit-js` | LangChain.js tools and loader | 172 data endpoints as tools in version 0.4.0, plus a loader |
| `packages/zapier-scrapingrabbit` | Zapier CLI app | 9 task-based actions and 2 searches from `spec/public-actions.json` |
| `packages/make-scrapingrabbit` | Make custom app (paste-ready JSON) | 10 task-based modules from `spec/public-actions.json`, plus the universal module |

`spec/openapi.json` is a snapshot of https://scrapingrabbit.com/openapi.json. Refresh it with `node scripts/fetch-spec.mjs`, run each package's generator, and commit. The Zapier and Make apps are built for public review, so their actions are generic ("Get Video Transcript" takes any supported video link) and route to endpoints by the link's host or a generic type; `scripts/public-actions.mjs` resolves `spec/public-actions.json` against the spec for both. Each package publishes from its own tag (`n8n-v*`, `langchain-js-v*`) through `.github/workflows/`. To release one, set the version in its `package.json`, commit, and push the tag with the same version (for example `n8n-v0.4.0`): the workflow checks that both agree, runs lint and tests, and publishes to npm with provenance.

LangChain for Python lives in its own repo, [scrapingrabbit/langchain-scrapingrabbit](https://github.com/scrapingrabbit/langchain-scrapingrabbit) (`pip install langchain-scrapingrabbit`), next to the CrewAI and LlamaIndex integrations. It builds its tools from the Python SDK's endpoint list.

## License

MIT, see `LICENSE`.

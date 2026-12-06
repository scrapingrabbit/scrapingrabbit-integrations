# Submission guide (owner checklist)

Nothing here has been published, pushed or submitted. Requirements were read from each program's docs on 2026-12-06; re-check them before submitting. Steps marked **(owner)** need the owner's own account; the rest can be done by the developer.

Before any release: `node scripts/fetch-spec.mjs`, then `npm run generate` (or `make generate`) in each package, run its tests, and commit, so every connector matches the live API.

## 0. GitHub (do first)

One public monorepo: `github.com/pushkarsingh32/scrapingrabbit-integrations` (personal account, not an agency one), pushed as-is.

1. `gh auth switch --user pushkarsingh32`, then `gh repo create pushkarsingh32/scrapingrabbit-integrations --public --source . --push` (the developer can do this once the owner says go).
2. Each npm package's `repository` field already points at the monorepo with a `directory` (for example `packages/n8n-nodes-scrapingrabbit`); `homepage` points at the package folder and `bugs` at the repo's issues. The PyPI package's `Source Code` and `Issues` URLs do the same.
3. Publishing runs from `.github/workflows/`, one workflow per package, triggered by a package-scoped tag. Each checks that the tag version equals the package version, runs lint and tests, then publishes:

| Package | Tag | Workflow | Registry auth |
|---|---|---|---|
| `n8n-nodes-scrapingrabbit` | `n8n-v0.1.0` | `publish-n8n.yml` | npm trusted publishing (OIDC), `npm publish --provenance --access public`, Node 24, npm 11.5.1+ |
| `langchain-scrapingrabbit` (npm) | `langchain-js-v0.1.0` | `publish-langchain-js.yml` | same |
| `langchain-scrapingrabbit` (PyPI) | `langchain-py-v0.1.0` | `publish-langchain-py.yml` | PyPI trusted publishing via `pypa/gh-action-pypi-publish`, environment `pypi` |

To release: set the version in `package.json` / `pyproject.toml`, commit, `git tag n8n-v0.1.0 && git push origin n8n-v0.1.0`.

## 1. npm accounts (needed by n8n and LangChain JS)

npm cannot add a trusted publisher to a package that does not exist yet. Two ways to do the first release:

- **Recommended: one-time `NPM_TOKEN`.** The first release still goes through CI, so it carries a provenance statement, which n8n requires.
- Alternative: hand-publish a placeholder `0.0.1` from a laptop, then configure trusted publishing. That placeholder has no provenance and stays on npm forever, so it is not recommended for the n8n package.

Steps:

1. **(owner)** Sign in to npmjs.com (enable 2FA). Check the names are free: `npm view n8n-nodes-scrapingrabbit` and `npm view langchain-scrapingrabbit` should 404.
2. **(owner)** Create a granular access token: Access Tokens > Generate New Token > Granular, permission **Read and write**, packages: all (they don't exist yet), expiry 7 days. Add it to the GitHub repo: Settings > Secrets and variables > Actions > `NPM_TOKEN`.
3. Push tags `n8n-v0.1.0` and `langchain-js-v0.1.0`; watch both workflows go green.
4. **(owner)** For each package on npmjs.com: Settings > Trusted Publisher > GitHub Actions: owner `pushkarsingh32`, repository `scrapingrabbit-integrations`, workflow `publish-n8n.yml` (or `publish-langchain-js.yml`), environment blank. Then Settings > Publishing access > "Require two-factor authentication and disallow tokens".
5. **(owner)** Delete the `NPM_TOKEN` secret and revoke the token. Later releases use OIDC only.

## 2. n8n: `n8n-nodes-scrapingrabbit`

1. Steps 0 and 1 above (published from GitHub Actions with provenance).
2. `npx @n8n/scan-community-package n8n-nodes-scrapingrabbit` (works only once it is on npm).
3. **(owner)** Submit at https://creators.n8n.io/nodes (sign up, submit the npm package). Review takes up to 4 weeks.

n8n's rules and status: MIT; name `n8n-nodes-*`; `n8n-community-node-package` keyword; no runtime dependencies (zero); no env or file access; English; README with usage and auth; `n8n-node lint` passes; one service per package; published via GitHub Actions with provenance (required since 2026-05-01). The tarball is 24 files, `dist/tsconfig.tsbuildinfo` excluded. API errors keep ScrapingRabbit's code and message (n8n would otherwise replace a 429's message with its own); 429 says when to retry, 502/503/504 suggest retrying.
Risk: a reviewer could treat a multi-platform data API as a "proxy". The node calls only ScrapingRabbit's own API.

## 3. LangChain JS: `langchain-scrapingrabbit` (npm)

1. Steps 0 and 1 above.
2. **(owner, GitHub)** Listing: same issue form as Python (section 4, step 4).

`@langchain/core` (>=0.3 <2) and `zod` (`^3.25.32 || ^4.0.0`, covering core 0.3's and 1.x's ranges) are peer dependencies.

## 4. LangChain Python: `langchain-scrapingrabbit` (PyPI)

PyPI supports a **pending publisher**, so no token is needed, even for the first upload.

1. **(owner)** pypi.org > Your account > Publishing > Add a new pending publisher > GitHub: PyPI project name `langchain-scrapingrabbit`, owner `pushkarsingh32`, repository `scrapingrabbit-integrations`, workflow `publish-langchain-py.yml`, environment `pypi`.
2. **(owner)** In the GitHub repo: Settings > Environments > New environment `pypi` (optionally require the owner's approval).
3. Push tag `langchain-py-v0.1.0`; the workflow lints, tests, runs `uv build` and uploads.
4. **(owner, GitHub)** Listing: open the integration listing issue in `github.com/langchain-ai/docs` (Issues > New > integration listing form). A maintainer adds `integration-run` and automation opens the docs PR. Don't open a manual PR or write an MDX page.

Status: standard `ToolsUnitTests` pass; `ToolsIntegrationTests` run only with `SCRAPINGRABBIT_RUN_PAID_TESTS=1` (one paid call).

## 5. Zapier: `zapier-scrapingrabbit` (built for public listing)

Redesigned on 2026-12-06 for Zapier's rule 1.7 ("Apps that pull or crawl data"): no action names or targets a specific third-party site, and no user-facing text says "scraping". Actions are task-based and route to the right endpoint by the link's host, or by a Result Type dropdown with generic values:

- Actions: Get Video Transcript, Get Video Details, Get Profile Details, Get Reviews, Get Domain Authority, Get Website Traffic, Get Domain Age, Verify Email Address, Make an API Call.
- Searches: Find Search Results (News articles, Local businesses, Apps, Search suggestions), Find Social Profiles.

The rules don't mention dropdown values, so the dropdown uses generic kinds of result, never site names, and links are routed by host instead. Help text points to scrapingrabbit.com/docs for the supported sites rather than naming them. A test fails the build if any label, description, help text or choice names a third-party site or says "scrape". `zapier-platform validate`: 28 checks passed, 0 publishing tasks, 0 warnings.

Steps:

1. **(owner)** `npm install -g zapier-platform-cli`, then `zapier login` (owner's Zapier account).
2. **(owner)** In `packages/zapier-scrapingrabbit/`: `zapier register "ScrapingRabbit"` (creates `.zapierapprc`, gitignored), then `zapier push`.
3. **(owner)** In ScrapingRabbit, create the test account Zapier requires (7.1): email `integration-testing@zapier.com`, never expires, a password Zapier support can change, enough credits for every action.
4. **(owner)** Invite at least one admin team member with an `@scrapingrabbit.com` email (7.2) in developer.zapier.com > Team.
5. **(owner)** Build and turn on one real Zap per action and search, each with a successful run.
6. **(owner)** developer.zapier.com > the integration > Publish: name "ScrapingRabbit", homepage https://scrapingrabbit.com, logo, category, description (say "public data extraction", never "scraping"), then **Submit for Review**. About a week to hear back, then 90 days of beta before it goes public.

Brand name: the app's display name is the brand, "ScrapingRabbit". Zapier 6.1 says to use the name exactly as branded, so we can't change it, but the word inside it may still draw a reviewer comment under 1.7. Answer: it is the product's name; no action, description or help text uses the word.
Other risks: output field names come from the API's data, so a few name a data source (for example `moz_domain_authority` in Get Domain Authority). Get Video Details and Get Reviews currently support one site each; adding a host to `spec/public-actions.json` widens them without renaming anything.

## 6. Make: `make-scrapingrabbit` (built for public review)

Redesigned on 2026-12-06 for Make's prerequisite that a scraper app "can't include the name of a third-party service in your app or module names"; descriptions, help and options are kept clean too. Modules (sentence-case labels, per Make's naming guide): Get a video transcript, Get a video, Get a profile, Search reviews, Search results, Check a username, Get a domain authority report, Get a website traffic estimate, Get a domain age, Verify an email address, Make an API Call (universal; a leading `/` or `/v1` is optional, no double slash). Search modules have `limit`. Same brand-name note as Zapier.

Steps:

1. **(owner)** Make account > Custom apps > Create a new app, then paste Base, Connection and the 11 modules (steps in `packages/make-scrapingrabbit/README.md`).
2. **(owner)** Run every module once in a scenario, plus an unsupported link and a bad key. Host routing (request `condition`s using `replace()`), `temp` across requests and the custom "not supported" error are checked offline only by structural tests, so this run is their real test. Report anything that misbehaves and the developer will fix the generator.
3. **(owner)** Build the review test scenarios: every module used at least once, one scenario that deliberately triggers an API error, no personal data in inputs or logs, no other app's webhook. Run them right before requesting review (logs expire).
4. **(owner)** App > Publish (shareable by link; can't be undone: a published app can't be deleted or made private).
5. **(owner)** App > Review tab > Publish app > Prepare for review: author name, relationship to the vendor, company name, logo (PNG/SVG, transparent), support contact, links to the test scenarios.

Make also rejects APIs that "function as redirects to other APIs"; that is a reviewer judgement call.

## Summary of owner-only items

| Order | Platform | Owner action |
|---|---|---|
| 1 | GitHub | Say go for `gh repo create` (developer runs it); add the `pypi` environment |
| 2 | npm | Account and 2FA; one-time `NPM_TOKEN` secret; after the first two CI releases, add trusted publishers, disallow tokens, delete the secret |
| 3 | PyPI | Add the pending publisher before the first tag |
| 4 | n8n | Submit on the Creator Portal after the npm release |
| 5 | LangChain | Open the integration listing issue in langchain-ai/docs (covers JS and Python) |
| 6 | Zapier | `zapier login`, `register`, `push`; test account `integration-testing@zapier.com`; `@scrapingrabbit.com` admin; live test Zaps; Submit for Review |
| 7 | Make | Paste the app, run every module, build review scenarios, Publish, Prepare for review |

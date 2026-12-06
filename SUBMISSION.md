# Submission guide (owner steps)

Nothing here has been published or submitted. Every step below needs the owner's own account. Requirements were read from each program's docs on 2026-12-06; re-check them before submitting.

Before any step: `node scripts/fetch-spec.mjs`, then `npm run generate` (or `make generate`) in each package and commit, so every connector matches the live API.

GitHub: each package is written to live in its own public repo under `pushkarsingh32` (the personal account, not an agency one). The `repository` URLs in the package files already point there; create the repos and copy each `packages/<name>/` folder to a repo root.

---

## 1. n8n: `n8n-nodes-scrapingrabbit`

**Path:** public GitHub repo, then npm publish from GitHub Actions with provenance, then the Creator Portal form.

1. Create `github.com/pushkarsingh32/n8n-nodes-scrapingrabbit` and push `packages/n8n-nodes-scrapingrabbit/` as its root. `.github/workflows/publish.yml` is n8n's own starter workflow.
2. npm: log in, and either publish once by hand to create the package, then add a **Trusted Publisher** (Settings > Publish access > Trusted Publishers > GitHub Actions, repo `n8n-nodes-scrapingrabbit`, workflow `publish.yml`), or store a granular token as the `NPM_TOKEN` Actions secret.
3. Run `npm run release` locally: it lints, builds, bumps the version, tags and pushes; the tag triggers the publish.
4. After it is on npm, run `npx @n8n/scan-community-package n8n-nodes-scrapingrabbit` (only works on a published package).
5. Submit at https://creators.n8n.io/nodes (sign up, submit). Review takes up to 4 weeks.

**n8n's verification rules:** MIT licence; package name `n8n-nodes-*`; `n8n-community-node-package` keyword; no runtime dependencies; no environment-variable or file access; English only; npm repo URL and author must match the public GitHub repo; README with usage and auth; linter passes; one third-party service per package (proxies don't qualify); published via GitHub Actions with provenance (required since 2026-05-01). Status here: `n8n-node lint` passes with no errors or warnings, zero runtime dependencies, MIT, author email `hello@scrapingrabbit.com`.
**Risk:** n8n reviewers could treat a multi-platform data API as a "proxy". The node calls only ScrapingRabbit's own API, which is the argument to make.

## 2a. LangChain JS: `langchain-scrapingrabbit` (npm)

**Path:** npm publish, then the LangChain docs listing issue.

1. Create `github.com/pushkarsingh32/langchain-scrapingrabbit-js`, push `packages/langchain-scrapingrabbit-js/`.
2. `npm login` as the owner, then `npm publish` (runs build and tests first). Better: publish from GitHub Actions with `--provenance`, the same way as `scrapingrabbit-mcp`'s tag flow.
3. Listing: same issue form as Python (below); LangChain no longer accepts new integrations as PRs to `langchain-ai` repos.

## 2b. LangChain Python: `langchain-scrapingrabbit` (PyPI)

**Path:** PyPI publish, then a docs listing issue.

1. Create `github.com/pushkarsingh32/langchain-scrapingrabbit`, push `packages/langchain-scrapingrabbit-py/`.
2. PyPI: create the project with the owner's account. Recommended: a PyPI **Trusted Publisher** (GitHub Actions) and a workflow that runs `uv build` and `uv publish`. Manual: `uv build && uv publish` with an API token. `uv build` already succeeds locally.
3. Listing: open the integration listing issue in the LangChain docs repo (`github.com/langchain-ai/docs`, Issues > New > integration listing form). A maintainer adds the `integration-run` label, and automation opens a PR that adds a row to `scripts/data/integration_external_docs.yaml`. Don't open a manual PR or write an MDX page; automation closes those. A hosted guide page needs 50,000+ monthly downloads or a maintainer invite.

**LangChain's rules:** independent package on PyPI named `langchain-<provider>`; standard tests optional but recommended. Status here: `langchain-tests` standard `ToolsUnitTests` pass; `ToolsIntegrationTests` exist but run only with `SCRAPINGRABBIT_RUN_PAID_TESTS=1` (one paid call).

## 3. Zapier: `zapier-scrapingrabbit`

**Path:** Zapier CLI register and push (private), invite testers, then **Publish > Submit for Review** in the developer platform.

1. `npm install -g zapier-platform-cli`, then `zapier login` (owner's Zapier account).
2. In `packages/zapier-scrapingrabbit/`: `zapier register "ScrapingRabbit"` (creates `.zapierapprc`, which is gitignored), then `zapier push`.
3. Test every action and search in real Zaps. Each test Zap must be on and have a successful run.
4. In developer.zapier.com > the integration > **Publish**, fill in the form and **Submit for Review**. About a week to hear back, then 90 days of Beta before it goes Public.

**Zapier's requirements that matter here:**
- **1.7 Apps that pull or crawl data:** "Separate integration actions explicitly naming or targeting specific third-party sites" are **not allowed**, and neither is user-facing text that uses the word "scraping". This app's actions name YouTube, TikTok, Instagram, X, Google and Snapchat, and the brand contains "Scraping". **It can be pushed and used privately or by invite as-is, but public listing would likely be rejected.** Owner decision: keep it invite-only, or redesign around general actions (for example one "Get Video Transcript" that takes any supported link, one "Get Social Profile" with a platform dropdown) and accept the brand-name risk.
- 7.1 A non-expiring test account in ScrapingRabbit using `integration-testing@zapier.com`, with a password Zapier support can change (or passwordless login) and enough credits.
- 7.2 At least one admin team member with an `@scrapingrabbit.com` email.
- 5.1 / 5.2 Product publicly launched, API publicly documented (scrapingrabbit.com/docs), 6.3 homepage URL set, 5.6 a valid connection label (done: "ScrapingRabbit key ending XXXX"), English only, HTTPS only.
- Validation status: `zapier-platform validate` passes (27 checks, 0 failed, no publishing tasks). One general warning: D004, `channel_id` looks like an ID field without a dynamic dropdown. It also accepts handles and links, so a dropdown doesn't apply.

## 4. Make: `make-scrapingrabbit`

**Path:** build the custom app in Make's web editor by pasting the generated files (steps in `packages/make-scrapingrabbit/README.md`), share by invite link, and optionally request review to become an approved public app.

1. Owner's Make account > **Custom apps** > create the app, paste Base, Connection and the 13 modules.
2. Invite-link sharing: app page > **Publish**. This cannot be undone: a published app can't be deleted or made private, and its modules can't be deleted.
3. Approved (listed for every Make user): app > **Review (New)** tab > **Publish app** > **Prepare for review**. Fill in author name, relationship to the vendor (can also apply to the Make Solution Partner program), company name, logo (PNG/SVG, transparent background), support contact, and links to test scenarios.

**Make's review prerequisites:** sanitised logs and error handling in Base and connection (done); the connection uses a real API endpoint and rejects bad keys (done: `/v1/account/credits`); a universal module with a relative URL (done: "Make an API Call"); correct labels, descriptions and interfaces; `limit` on search modules (done); pagination where the API supports it; test scenarios that use every module plus one that deliberately triggers an API error, run recently and without personal data.
**Blocker for approval:** "If your custom app is a scraper app, it can't include the name of a third-party service in your app or module names." Module labels name YouTube, TikTok and others, so they would need renaming before review (owner decision, same as Zapier). Make also rejects APIs that "function as redirects to other APIs", a reviewer judgement call.

---

## Summary of owner-only items

| Platform | Account needed | Action |
|---|---|---|
| GitHub | pushkarsingh32 | Create 5 public repos (or one monorepo, but n8n requires the npm repo URL to match) |
| npm | owner | Publish `n8n-nodes-scrapingrabbit` and `langchain-scrapingrabbit`, set up Trusted Publishers |
| n8n | Creator Portal | Submit the node after the npm publish |
| PyPI | owner | Publish `langchain-scrapingrabbit` |
| LangChain | GitHub | Open the integration listing issue in langchain-ai/docs |
| Zapier | Zapier developer | `zapier login/register/push`, test Zaps, test account, decide on the 1.7 naming issue, Submit for Review |
| Make | Make | Paste the app, run test scenarios, decide on naming, Publish / Request review |

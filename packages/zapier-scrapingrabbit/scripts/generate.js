// Run: npm run generate
//
// Writes lib/actions.generated.json: the task-based actions in ../../spec/public-actions.json, each route resolved
// against the ScrapingRabbit OpenAPI file (path, credits, sample answer) by ../../scripts/public-actions.mjs, which the
// Make generator shares. Commit the result: Zapier pushes only this folder.
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');

(async () => {
  const { loadSpec, loadPublicActions, resolvePublicActions } = await import('../../../scripts/public-actions.mjs');
  const config = loadPublicActions();
  const actions = resolvePublicActions(await loadSpec(), config).map(({ makeLabel, makeType, ...action }) => action);
  const out = join(__dirname, '..', 'lib', 'actions.generated.json');
  const generated = { universalPathPattern: config.universalPathPattern, unsupportedLinkMessage: config.unsupportedLinkMessage, actions };
  writeFileSync(out, JSON.stringify(generated, null, 2) + '\n');
  console.log(`Wrote ${actions.length} actions to ${out}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

// Run: npm run generate
//
// Writes lib/operations.generated.json from the ScrapingRabbit OpenAPI file. Which endpoints become Zapier actions or
// searches is a short shared list; everything else about them (path, label, help text, input fields, sample output)
// comes from the spec, so nothing is hand-copied. Source, in order: SCRAPINGRABBIT_SPEC (a path or URL), the repo
// snapshot at ../../spec/openapi.json, then https://scrapingrabbit.com/openapi.json. Commit the result.
// The short list lives in ../../spec/featured-operations.json.
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

// operationId -> kind, shared with the Make app: ../../spec/featured-operations.json.
const SELECTED = Object.fromEntries(
  Object.entries(JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'spec', 'featured-operations.json'), 'utf8'))).filter(([key]) => !key.startsWith('_')),
);

const snapshot = join(__dirname, '..', '..', '..', 'spec', 'openapi.json');
const source = process.env.SCRAPINGRABBIT_SPEC || (existsSync(snapshot) ? snapshot : 'https://scrapingrabbit.com/openapi.json');

async function loadSpec(from) {
  if (!/^https?:/.test(from)) return JSON.parse(readFileSync(from, 'utf8'));
  const response = await fetch(from, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Could not read ${from}: HTTP ${response.status}`);
  return response.json();
}

const shape = (data) => (Array.isArray(data) ? { ...(data[0] || {}), results: data } : data && typeof data === 'object' ? data : { id: 'sample' });
const snake = (id) => id.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
const firstSentence = (text) => (text.match(/^[^.]*\./) || [text])[0].replace(/\.$/, '').trim();

(async () => {
  const spec = await loadSpec(source);
  const byId = new Map(Object.entries(spec.paths).filter(([, item]) => item.get).map(([path, item]) => [item.get.operationId, { path, op: item.get }]));
  const missing = Object.keys(SELECTED).filter((id) => !byId.has(id));
  if (missing.length) throw new Error(`Selected operations are not in the spec any more: ${missing.join(', ')}`);

  const operations = Object.entries(SELECTED).map(([id, kind]) => {
    const { path, op } = byId.get(id);
    const label = op.summary.replace(/ API$/, '');
    const example = op.responses?.['200']?.content?.['application/json']?.example;
    return {
      key: snake(id),
      kind,
      path,
      noun: op.tags?.[0] ?? 'Data',
      label: kind === 'search' ? `Find ${label}` : `Get ${label}`,
      // Zapier wants help text that is a full sentence, 20 to 1000 characters.
      description: op.description.slice(0, 1000),
      credits: op['x-credits'] ?? 0,
      inputFields: (op.parameters ?? [])
        .filter((p) => p.in === 'query')
        .map((p) => ({
          key: p.name,
          label: firstSentence(p.description || p.name),
          helpText: p.description || undefined,
          required: Boolean(p.required),
          type: 'string',
          ...(p.example ? { placeholder: String(p.example) } : {}),
        })),
      // List answers (one row per domain) are flattened to the first row plus a results list; see lib/operations.js.
      sample: shape(example && example.data),
    };
  });

  const out = join(__dirname, '..', 'lib', 'operations.generated.json');
  writeFileSync(out, JSON.stringify(operations, null, 2) + '\n');
  console.log(`Wrote ${operations.length} operations to ${out}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

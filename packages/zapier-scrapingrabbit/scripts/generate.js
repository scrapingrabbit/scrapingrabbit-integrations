// Run: npm run generate
//
// Writes lib/operations.generated.json from the ScrapingRabbit OpenAPI file. Which endpoints become Zapier actions or
// searches is the short list below; everything else about them (path, label, help text, input fields, sample output)
// comes from the spec, so nothing is hand-copied. Source, in order: SCRAPINGRABBIT_SPEC (a path or URL), the repo
// snapshot at ../../spec/openapi.json, then https://scrapingrabbit.com/openapi.json. Commit the result.
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

// operationId -> kind. Searches look something up and return a list (Zapier's rule); creates are actions.
const SELECTED = {
  youtubeTranscript: 'create',
  tiktokTranscript: 'create',
  xVideoTranscript: 'create',
  youtubeTagExtractor: 'create',
  googleNewsSearch: 'create',
  googleMapsBusinessSearch: 'create',
  domainAuthorityChecker: 'create',
  emailVerifier: 'create',
  youtubeChannelViewer: 'search',
  tiktokProfileViewer: 'search',
  instagramProfileViewer: 'search',
  snapchatProfileViewer: 'search',
};

const snapshot = join(__dirname, '..', '..', '..', 'spec', 'openapi.json');
const source = process.env.SCRAPINGRABBIT_SPEC || (existsSync(snapshot) ? snapshot : 'https://scrapingrabbit.com/openapi.json');

async function loadSpec(from) {
  if (!/^https?:/.test(from)) return JSON.parse(readFileSync(from, 'utf8'));
  const response = await fetch(from, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Could not read ${from}: HTTP ${response.status}`);
  return response.json();
}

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
      sample: example && typeof example.data === 'object' && !Array.isArray(example.data) ? example.data : { id: 'sample' },
    };
  });

  const out = join(__dirname, '..', 'lib', 'operations.generated.json');
  writeFileSync(out, JSON.stringify(operations, null, 2) + '\n');
  console.log(`Wrote ${operations.length} operations to ${out}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

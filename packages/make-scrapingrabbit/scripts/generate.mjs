// Run: npm run generate
//
// Writes the Make custom app definitions into app/ from the ScrapingRabbit OpenAPI file: the Base, the API key
// connection, and one module per operation listed in ../../spec/featured-operations.json. Each file is one tab of
// Make's app editor, ready to paste. Paths, labels, inputs, output interface and samples all come from the spec.
// Source, in order: SCRAPINGRABBIT_SPEC (a path or URL), ../../spec/openapi.json, then the live spec.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const snapshot = join(root, 'spec', 'openapi.json');
const source = process.env.SCRAPINGRABBIT_SPEC ?? (existsSync(snapshot) ? snapshot : 'https://scrapingrabbit.com/openapi.json');
const featured = Object.entries(JSON.parse(readFileSync(join(root, 'spec', 'featured-operations.json'), 'utf8'))).filter(([key]) => !key.startsWith('_'));

async function loadSpec(from) {
	if (!/^https?:/.test(from)) return JSON.parse(readFileSync(from, 'utf8'));
	const response = await fetch(from, { signal: AbortSignal.timeout(30_000) });
	if (!response.ok) throw new Error(`Could not read ${from}: HTTP ${response.status}`);
	return response.json();
}

const API_BASE = 'https://api.scrapingrabbit.com/v1';
const SANITIZE = { sanitize: ['request.headers.x-api-key'] };
const firstSentence = (text) => (text.match(/^[^.]*\./) ?? [text])[0].replace(/\.$/, '').trim();
const humanize = (key) => key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Make's Interface format, inferred from the spec's saved example response (two levels deep). */
function interfaceOf(value, depth = 0) {
	return Object.entries(value).map(([name, v]) => {
		const field = { name, label: humanize(name) };
		if (typeof v === 'boolean') return { ...field, type: 'boolean' };
		if (typeof v === 'number') return { ...field, type: 'number' };
		if (Array.isArray(v)) {
			const first = v[0];
			if (first && typeof first === 'object' && !Array.isArray(first) && depth < 2) return { ...field, type: 'array', spec: { type: 'collection', spec: interfaceOf(first, depth + 1) } };
			return { ...field, type: 'array', spec: { type: typeof first === 'number' ? 'number' : 'text' } };
		}
		if (v && typeof v === 'object' && depth < 2) return { ...field, type: 'collection', spec: interfaceOf(v, depth + 1) };
		return { ...field, type: 'text' };
	});
}

function write(path, value) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, JSON.stringify(value, null, '\t') + '\n');
}

const spec = await loadSpec(source);
const byId = new Map(Object.entries(spec.paths).filter(([, item]) => item.get).map(([path, item]) => [item.get.operationId, { path, op: item.get }]));
const missing = featured.map(([id]) => id).filter((id) => !byId.has(id));
if (missing.length) throw new Error(`Featured operations are not in the spec any more: ${missing.join(', ')}`);

const out = join(here, '..', 'app');
rmSync(out, { recursive: true, force: true });

// Base: shared by every module. The key goes in a header and is scrubbed from Make's logs.
write(join(out, 'base.json'), {
	baseUrl: API_BASE,
	headers: { 'x-api-key': '{{connection.apiKey}}', accept: 'application/json' },
	response: { error: { message: '[{{statusCode}}] {{ifempty(body.code, "ERROR")}}: {{ifempty(body.message, "ScrapingRabbit request failed")}}' } },
	log: SANITIZE,
});

// Connection: the key is checked against the free balance endpoint.
write(join(out, 'connection', 'metadata.json'), { name: 'scrapingrabbit', label: 'ScrapingRabbit', type: 'basic' });
write(join(out, 'connection', 'parameters.json'), [
	{ name: 'apiKey', label: 'API Key', type: 'password', required: true, editable: true, help: 'Your ScrapingRabbit API key (starts with sr_live_). Create a free one at https://scrapingrabbit.com/dashboard/keys.' },
]);
write(join(out, 'connection', 'communication.json'), {
	url: `${API_BASE}/account/credits`,
	method: 'GET',
	headers: { 'x-api-key': '{{parameters.apiKey}}', accept: 'application/json' },
	response: {
		valid: '{{statusCode === 200 && body.success}}',
		error: { message: '[{{statusCode}}] {{ifempty(body.message, "The API key was not accepted")}}' },
	},
	log: SANITIZE,
});

const modules = featured.map(([id, kind]) => {
	const { path, op } = byId.get(id);
	const name = (kind === 'search' ? 'find' : 'get') + id.charAt(0).toUpperCase() + id.slice(1);
	const label = (kind === 'search' ? 'Find ' : 'Get ') + op.summary.replace(/ API$/, '');
	const params = (op.parameters ?? []).filter((p) => p.in === 'query');
	const data = op.responses?.['200']?.content?.['application/json']?.example?.data;
	// Endpoints whose data is a list (one row per domain) become search modules: one output bundle per row.
	const isList = Array.isArray(data);
	const example = isList ? data[0] : data;
	const dir = join(out, 'modules', name);
	write(join(dir, 'metadata.json'), { name, label, description: firstSentence(op.description), type: isList ? 'search' : 'action', connection: 'scrapingrabbit', path, credits: op['x-credits'] ?? 0 });
	write(join(dir, 'communication.json'), {
		url: path,
		method: 'GET',
		qs: Object.fromEntries(params.map((p) => [p.name, `{{parameters.${p.name}}}`])),
		response: isList ? { iterate: '{{body.data}}', output: '{{item}}' } : { output: '{{body.data}}' },
	});
	write(join(dir, 'static-parameters.json'), []);
	write(
		join(dir, 'mappable-parameters.json'),
		params.map((p) => ({ name: p.name, type: 'text', label: firstSentence(p.description ?? p.name), help: p.description ?? '', required: Boolean(p.required) })),
	);
	write(join(dir, 'interface.json'), example && typeof example === 'object' && !Array.isArray(example) ? interfaceOf(example) : []);
	write(join(dir, 'samples.json'), example ?? {});
	return name;
});

console.log(`Wrote base, connection and ${modules.length} modules to ${out}`);

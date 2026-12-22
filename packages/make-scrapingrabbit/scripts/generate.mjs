// Run: npm run generate
//
// Writes the Make custom app definitions into app/: the Base, the API key connection, one module per task-based action
// in ../../spec/public-actions.json (shared with the Zapier app), and the universal module. Each action's routes are
// resolved against the OpenAPI file by ../../scripts/public-actions.mjs (paths, credits, samples). Each file is one tab
// of Make's app editor, ready to paste. Source, in order: SCRAPINGRABBIT_SPEC (a path or URL),
// ../../spec/openapi.json, then the live spec.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadPublicActions, loadSpec, resolvePublicActions } from '../../../scripts/public-actions.mjs';

const here = dirname(fileURLToPath(import.meta.url));

const API_BASE = 'https://api.scrapingrabbit.com/v1';
const SANITIZE = { sanitize: ['request.headers.x-api-key'] };
const API_ERROR = '[{{statusCode}}] {{ifempty(body.code, "ERROR")}}: {{ifempty(body.message, "ScrapingRabbit request failed")}}';
const RETRY_HINT = 'This is usually temporary; retrying the same call often works. Nothing was charged.';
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

const config = loadPublicActions();
const actions = resolvePublicActions(await loadSpec(), config);

const out = join(here, '..', 'app');
rmSync(out, { recursive: true, force: true });

// Base: shared by every module. The key goes in a header and is scrubbed from Make's logs.
write(join(out, 'base.json'), {
	baseUrl: API_BASE,
	headers: { 'x-api-key': '{{connection.apiKey}}', accept: 'application/json' },
	// Every error shows the API's code and message. 429 is a RateLimitError and 502/503/504 a ConnectionError, the types
	// Make can retry (with "Allow storing of incomplete executions" on); their message also says to retry.
	response: {
		error: {
			message: API_ERROR,
			429: { type: 'RateLimitError', message: `${API_ERROR} Retry after {{ifempty(headers['retry-after'], 'a few')}} seconds.` },
			...Object.fromEntries([502, 503, 504].map((status) => [status, { type: 'ConnectionError', message: `${API_ERROR} ${RETRY_HINT}` }])),
		},
	},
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

// IML has no regex test, so a route matches when replace() with the route's whole-link pattern turns the input into
// this marker. The patterns come from hostPattern() in scripts/public-actions.mjs, the same ones the Zapier app tests.
const MATCHED = 'sr-route-match';
const camel = (key) => key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const hostMatch = (input, route) => `replace(trim(ifempty(parameters.${input}, '')), '/${route.pattern}/i', '${MATCHED}') === '${MATCHED}'`;
const valueOf = (input, route) => (route.extract ? `{{replace(trim(parameters.${input}), '/^.*?${route.extract}.*$/i', '$1')}}` : `{{trim(parameters.${input})}}`);

function responseFor(action, route) {
	if (action.makeType === 'search') return { iterate: `{{body.data.${route.listKey}}}`, output: '{{item}}', limit: '{{parameters.limit}}' };
	// List answers (one row per domain) give their first row in an action module.
	return { output: Array.isArray(route.sample) ? '{{first(body.data)}}' : '{{body.data}}' };
}

function communicationFor(action) {
	const input = action.input.key;
	const request = (route, extra = {}) => ({ ...extra, url: route.path, method: 'GET', qs: { [route.param]: valueOf(input, route) }, response: responseFor(action, route) });
	if (action.routeBy === 'direct') return request(action.routes[0]);
	if (action.routeBy === 'type') return action.routes.map((route) => request(route, { condition: `{{parameters.${action.typeField.key} === '${route.value}'}}` }));
	if (action.routeBy === 'host') {
		const matches = action.routes.map((route) => hostMatch(input, route));
		return [
			...action.routes.map((route, i) => request(route, { condition: `{{${matches[i]}}}` })),
			// No supported host: the free balance call runs and is marked invalid, so the user sees a clear message instead
			// of an empty result. Nothing is charged.
			{ condition: `{{!(${matches.join(' || ')})}}`, url: '/account/credits', method: 'GET', response: { valid: '{{false}}', error: { message: config.unsupportedLinkMessage } } },
		];
	}
	// routeBy all: one call per network; earlier answers are kept in temp and all of them are output together.
	const last = action.routes.length - 1;
	return action.routes.map((route, i) => ({
		url: route.path,
		method: 'GET',
		qs: { [route.param]: valueOf(input, route) },
		response:
			i < last
				? { temp: { [`answer${i}`]: '{{body.data}}' } }
				: { output: { username: `{{parameters.${input}}}`, profiles: action.routes.map((r, j) => ({ network: r.network, result: j < last ? `{{temp.answer${j}}}` : '{{body.data}}' })) } },
	}));
}

/** What one output bundle looks like, from the first route's saved example (list item for search modules). */
function exampleFor(action) {
	if (action.routeBy === 'all') return { username: 'nasa', profiles: action.routes.map((r) => ({ network: r.network, result: r.sample })) };
	const route = action.routes[0];
	if (action.makeType === 'search') return route.sample[route.listKey]?.[0] ?? {};
	return Array.isArray(route.sample) ? (route.sample[0] ?? {}) : route.sample;
}

/** Output fields: every route's fields (result types differ), first route first, each name once. */
function interfaceFor(action) {
	const fields = [];
	const examples = action.routeBy === 'all' || action.makeType !== 'search' ? [exampleFor(action)] : action.routes.map((r) => r.sample[r.listKey]?.[0] ?? {});
	for (const example of examples) for (const field of interfaceOf(example)) if (!fields.some((f) => f.name === field.name)) fields.push(field);
	return fields;
}

const modules = actions.map((action) => {
	const name = camel(action.key);
	const dir = join(out, 'modules', name);
	write(join(dir, 'metadata.json'), { name, label: action.makeLabel, description: action.description, type: action.makeType, connection: 'scrapingrabbit' });
	write(join(dir, 'communication.json'), communicationFor(action));
	write(join(dir, 'static-parameters.json'), []);
	write(join(dir, 'mappable-parameters.json'), [
		...(action.typeField
			? [{ name: action.typeField.key, type: 'select', label: action.typeField.label, help: action.typeField.help, required: true, default: action.typeField.default, options: action.routes.map((r) => ({ label: r.label, value: r.value })) }]
			: []),
		{ name: action.input.key, type: 'text', label: action.input.label, help: action.input.help, required: true },
		// Make requires a limit on search modules; the API returns one page, so the limit only trims it.
		...(action.makeType === 'search' ? [{ name: 'limit', type: 'uinteger', label: 'Limit', help: 'Maximum number of results to return.', default: 10, required: true }] : []),
	]);
	write(join(dir, 'interface.json'), interfaceFor(action));
	write(join(dir, 'samples.json'), exampleFor(action));
	return name;
});

// Universal module (Make requires one): any GET path on the API with the app's connection. The URL is relative to the
// Base URL (…/v1), so the key can never be sent to another server. Users may type the path with or without a leading
// slash, with or without /v1, or paste the full API URL; UNIVERSAL_PATH_PATTERN strips all of those prefixes so the
// result is always exactly one slash after /v1. The pattern is shared with the Zapier app (spec/public-actions.json).
const UNIVERSAL_PATH_PATTERN = `/${config.universalPathPattern}/i`;
const universal = join(out, 'modules', 'makeApiCall');
write(join(universal, 'metadata.json'), { name: 'makeApiCall', label: 'Make an API Call', description: 'Performs an arbitrary authorized API call.', type: 'universal', connection: 'scrapingrabbit' });
write(join(universal, 'communication.json'), {
	url: `/{{replace(parameters.url, '${UNIVERSAL_PATH_PATTERN}', '')}}`,
	method: 'GET',
	qs: { '{{...}}': "{{toCollection(parameters.qs, 'key', 'value')}}" },
	response: { output: { body: '{{body}}', headers: '{{headers}}', statusCode: '{{statusCode}}' } },
});
write(join(universal, 'static-parameters.json'), []);
write(join(universal, 'mappable-parameters.json'), [
	{ name: 'url', type: 'text', label: 'URL', required: true, help: 'Enter a path relative to `https://api.scrapingrabbit.com/v1`, for example `/account/credits`. A leading `/v1` is also accepted. All endpoints: [scrapingrabbit.com/docs](https://scrapingrabbit.com/docs)' },
	{ name: 'qs', type: 'array', label: 'Query String', spec: [{ name: 'key', type: 'text', label: 'Key' }, { name: 'value', type: 'text', label: 'Value' }] },
]);
write(join(universal, 'interface.json'), [
	{ name: 'body', type: 'any', label: 'Body' },
	{ name: 'headers', type: 'collection', label: 'Headers' },
	{ name: 'statusCode', type: 'number', label: 'Status code' },
]);
write(join(universal, 'samples.json'), { body: { success: true, data: { credits: 94 } }, headers: {}, statusCode: 200 });
modules.push('makeApiCall');

console.log(`Wrote base, connection and ${modules.length} modules to ${out}`);

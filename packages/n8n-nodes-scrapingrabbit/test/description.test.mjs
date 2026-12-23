// Checks the built node against the OpenAPI snapshot: every API operation is reachable from the pickers, routes to its
// own path, and sends each query parameter. Run after `n8n-node build` (npm test does both).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { actionFor, EXCEPTIONS, labelFor } from '../scripts/names.mjs';

const require = createRequire(import.meta.url);
const { ScrapingRabbit } = require('../dist/nodes/ScrapingRabbit/ScrapingRabbit.node.js');
const { ScrapingRabbitApi } = require('../dist/credentials/ScrapingRabbitApi.credentials.js');
const { NodeHelpers } = require('n8n-workflow');
const spec = JSON.parse(readFileSync(new URL('../../../spec/openapi.json', import.meta.url), 'utf8'));

const { description } = new ScrapingRabbit();
const props = description.properties;
const pickers = props.filter((p) => p.name === 'operation');
const allOps = pickers.flatMap((p) => p.options.map((o) => ({ ...o, resource: p.displayOptions.show.resource[0] })));

test('every spec GET path is exactly one operation', () => {
	const specPaths = Object.keys(spec.paths).filter((path) => spec.paths[path].get).sort();
	const routed = allOps.map((o) => o.routing.request.url).sort();
	assert.deepEqual(routed, specPaths);
});

test('each resource option has an operation picker, and options carry an action', () => {
	const resources = props.find((p) => p.name === 'resource').options.map((o) => o.value);
	assert.deepEqual(pickers.map((p) => p.displayOptions.show.resource[0]).sort(), [...resources].sort());
	for (const op of allOps) {
		assert.ok(op.action && op.action.length > 5, `${op.value} has no action`);
		assert.equal(op.routing.request.method, 'GET');
		assert.equal(op.routing.output.postReceive[1].properties.property, 'data');
	}
});

// A field is matched by the query parameter it sends: a parameter named like a picker (operation) gets another field name.
const fieldFor = (op, paramName) =>
	props.find((p) => p.routing?.send?.property === paramName && p.displayOptions?.show?.operation?.includes(op.value));
// Only GET paths are operations; the keyless sign-up POSTs are not part of the node.
const getPaths = Object.entries(spec.paths).filter(([, item]) => item.get);

test('a parameter named like a picker does not replace the picker', () => {
	for (const picker of props.filter((p) => p.name === 'operation')) assert.ok(Array.isArray(picker.options), JSON.stringify(picker.displayOptions));
});

test('every query parameter is a field shown only for its operation and sent as a query value', () => {
	for (const [path, item] of getPaths) {
		const op = allOps.find((o) => o.routing.request.url === path);
		for (const param of item.get.parameters ?? []) {
			const field = fieldFor(op, param.name);
			assert.ok(field, `${path} is missing field ${param.name}`);
			assert.equal(field.required, Boolean(param.required), `${path}.${param.name} required flag`);
			assert.deepEqual(field.displayOptions.show.resource, [op.resource]);
			assert.equal(field.routing.send.type, 'query');
			assert.equal(field.routing.send.property, param.name);
		}
	}
});

// "from" is a reserved word in some languages (it broke the Python SDK), so check the operations that take it.
test('the calendar operations have a field named from that is sent as from', () => {
	for (const path of ['/forexfactory/calendar', '/investing/economic-calendar']) {
		const op = allOps.find((o) => o.routing.request.url === path);
		assert.ok(op, `${path} is not an operation`);
		const field = fieldFor(op, 'from');
		assert.equal(field?.name, 'from');
		assert.deepEqual(field.routing.send, { type: 'query', property: 'from', value: '={{ $value || undefined }}' });
	}
});

// n8n shows an action in a narrow panel and a label above a field, so both are short names from scripts/names.mjs.
// The spec's own words must still be there in full, as the text under the name and the tooltip of the field.
test('action names and field labels are short, and the full text is in the descriptions', () => {
	for (const [path, item] of getPaths) {
		const op = allOps.find((o) => o.routing.request.url === path);
		assert.ok(op.action.length <= 60, `${path} action has ${op.action.length} characters: "${op.action}"`);
		const summary = /^(.*?) Costs \d+ credits? per successful call\.$/s.exec(op.description)?.[1];
		assert.ok(summary && item.get.description.startsWith(summary), `${path} description is not the spec's: "${op.description}"`);
		// A dot inside "amazon.com" or "UC... id" is not a sentence end.
		assert.match(item.get.description.slice(summary.length), /^(\s|$)/, `${path} description cut mid-word`);
		for (const param of item.get.parameters ?? []) {
			const field = fieldFor(op, param.name);
			assert.ok(field.displayName.length <= 40, `${path}.${param.name} label has ${field.displayName.length} characters`);
			assert.equal(field.description, param.description ?? '', `${path}.${param.name}`);
		}
	}
});

test('no two operations have the same action, and no two fields of an operation the same label', () => {
	assert.equal(new Set(allOps.map((o) => o.action)).size, allOps.length);
	for (const op of allOps) {
		const labels = props.filter((p) => p.displayOptions?.show?.operation?.includes(op.value)).map((p) => p.displayName);
		assert.equal(new Set(labels).size, labels.length, op.value);
	}
});

test('names follow one rule', () => {
	const names = { 'Airbnb Listing': ['Airbnb', 'Get Airbnb listing'], 'TikTok User Search': ['TikTok', 'Search TikTok users'], 'Google Maps Search': ['Google', 'Search Google Maps'], 'YouTube Channel ID': ['YouTube', 'Get YouTube channel ID'], 'X (Twitter) Post': ['X (Twitter)', 'Get X (Twitter) post'], 'Research Paper Search': ['Research papers', 'Search research papers'], 'YouTube Channel Search': ['YouTube', 'Search YouTube channel videos'] };
	for (const [name, [group, action]] of Object.entries(names)) assert.equal(actionFor(name, group), action);
	const labels = { url: 'URL', listing_id: 'Listing ID', check_in_date: 'Check In Date', infants_in_seat: 'Infants in Seat', num: 'Number of Results' };
	for (const [name, label] of Object.entries(labels)) assert.equal(labelFor(name), label);
});

// n8n does not save a value that equals the default, so a changed default silently sends saved workflows to another
// endpoint. published.json was read from the package on npm. Only a newer release may add to it.
const published = JSON.parse(readFileSync(new URL('./published.json', import.meta.url), 'utf8'));
const load = (saved) => NodeHelpers.getNodeParameters(props, saved, true, false, { typeVersion: 1 }, description);

test('defaults are the ones in the last published version', () => {
	assert.equal(props.find((p) => p.name === 'resource').default, published.resource);
	const current = Object.fromEntries(pickers.map((p) => [p.displayOptions.show.resource[0], p.default]));
	const kept = Object.fromEntries(Object.keys(published.operations).map((resource) => [resource, current[resource]]));
	assert.deepEqual(kept, published.operations);
});

test('a workflow saved without an operation still runs the operation it was built with', () => {
	assert.deepEqual(load({ resource: 'instagram', username: 'nasa' }), { resource: 'instagram', operation: 'instagramHighlightViewer', username: 'nasa' });
	assert.equal(load({ resource: 'tiktok', username: 'nasa' }).operation, 'tiktokEngagementRateCalculator');
	for (const [resource, operation] of Object.entries(published.operations)) assert.equal(load({ resource }).operation, operation, resource);
	// The resource is left out too when it is the default one.
	assert.deepEqual(load({}), { resource: 'account', operation: 'accountCredits' });
});

test('every published operation and field is still there and sends the same request', () => {
	for (const [operation, path] of Object.entries(published.paths)) {
		const op = allOps.find((o) => o.value === operation);
		assert.equal(op?.routing.request.url, path, operation);
		const now = props.filter((p) => p.displayOptions?.show?.operation?.includes(operation));
		for (const [name, sends] of Object.entries(published.fields[operation])) {
			const field = now.find((p) => p.name === name);
			assert.equal(`${field?.routing.send.property}${field?.required ? ' (required)' : ''}`, sends, `${operation}.${name}`);
			assert.deepEqual([field.type, field.default], ['string', ''], `${operation}.${name}`);
		}
		// A field that is new may not be required: saved workflows do not have it.
		for (const field of now) assert.ok(Object.hasOwn(published.fields[operation], field.name) || !field.required, `${operation}.${field.name}`);
	}
});

test('a workflow saved with the published version loads with every value it had', () => {
	for (const op of allOps.filter((o) => Object.hasOwn(published.paths, o.value))) {
		const values = Object.fromEntries(Object.keys(published.fields[op.value]).map((name) => [name, `saved ${name}`]));
		const loaded = load({ resource: op.resource, operation: op.value, ...values });
		for (const [name, value] of Object.entries({ operation: op.value, ...values })) assert.equal(loaded[name], value, `${op.value}.${name}`);
	}
});

test('every exception to the naming rule still belongs to an endpoint', () => {
	for (const [title, action] of Object.entries(EXCEPTIONS)) assert.equal(allOps.find((o) => o.name === title)?.action, action, title);
});

function generate(edit) {
	const dir = mkdtempSync(join(tmpdir(), 'sr-n8n-'));
	const copy = structuredClone(spec);
	edit(copy.paths);
	writeFileSync(join(dir, 'spec.json'), JSON.stringify(copy));
	const env = { ...process.env, SCRAPINGRABBIT_SPEC: join(dir, 'spec.json'), SCRAPINGRABBIT_OUT: join(dir, 'out.ts') };
	const run = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/generate.mjs', import.meta.url))], { env, encoding: 'utf8' });
	const written = existsSync(env.SCRAPINGRABBIT_OUT) ? readFileSync(env.SCRAPINGRABBIT_OUT, 'utf8') : null;
	rmSync(dir, { recursive: true, force: true });
	return { ...run, written };
}
const endpoint = (tag, operationId) => ({ get: { operationId, tags: [tag], summary: 'AAA First by Name API', description: 'First by name.', parameters: [] } });

test('the generator fails, and writes nothing, when a resource has no default or a default is gone', () => {
	const added = generate((paths) => { paths['/aaa/new'] = endpoint('AAA New', 'aaaNew'); });
	assert.notEqual(added.status, 0);
	assert.match(added.stderr, /"aaaNew" has no default operation/);
	assert.equal(added.written, null);
	const removed = generate((paths) => { delete paths['/instagram/highlights']; });
	assert.notEqual(removed.status, 0);
	assert.match(removed.stderr, /instagramHighlightViewer/);
});

test('a new operation that sorts first does not become the default', () => {
	const { status, stderr, written } = generate((paths) => { paths['/instagram/aaa'] = endpoint('Instagram', 'instagramAaa'); });
	assert.equal(status, 0, stderr);
	assert.match(written, /"instagramAaa"/);
	assert.match(written, /"instagram": "instagramHighlightViewer"/);
});

test('a new endpoint with long texts gets short names, and one the rule cannot shorten stops the generator', () => {
	const long = `Everything about one thing: ${'a field, '.repeat(40)}and more. Costs 10 credits.`;
	const added = endpoint('Instagram', 'instagramNew');
	Object.assign(added.get, { summary: 'Instagram New Thing API', description: long, parameters: [{ name: 'thing_id', in: 'query', description: long }] });
	const { status, stderr, written } = generate((paths) => { paths['/instagram/new'] = added; });
	assert.equal(status, 0, stderr);
	assert.match(written, /"action": "Get Instagram new thing"/);
	assert.match(written, /"displayName": "Thing ID"/);
	added.get.summary = `Instagram ${'Very '.repeat(12)}Long API`;
	const refused = generate((paths) => { paths['/instagram/new'] = added; });
	assert.match(refused.stderr, /Names too long for n8n: Get Instagram very/);
	assert.equal(refused.written, null);
});

test('node talks to the production API and uses the credential', () => {
	assert.equal(description.requestDefaults.baseURL, 'https://api.scrapingrabbit.com/v1');
	assert.deepEqual(description.credentials, [{ name: 'scrapingRabbitApi', required: true }]);
});

const REDIRECTS = [301, 302, 303, 307, 308];

test('requests stay on the API address, in the node and in the credential test', () => {
	assert.equal(description.requestDefaults.disableFollowRedirect, true);
	for (const op of allOps) assert.ok(!('disableFollowRedirect' in op.routing.request), op.value);
	const { request, rules } = new ScrapingRabbitApi().test;
	assert.equal(request.disableFollowRedirect, true);
	assert.deepEqual(rules.map((rule) => rule.properties.value), REDIRECTS);
	for (const rule of rules) assert.match(rule.properties.message, /unexpected redirect/);
});

test('credential sends the key in x-api-key and tests against the free balance endpoint', () => {
	const cred = new ScrapingRabbitApi();
	assert.equal(cred.name, 'scrapingRabbitApi');
	assert.equal(cred.authenticate.properties.headers['x-api-key'], '={{$credentials.apiKey}}');
	assert.equal(cred.test.request.url, '/account/credits');
	assert.equal(cred.properties[0].typeOptions.password, true);
});

// Error responses: requests skip n8n's generic HTTP error (which rewrites 429 messages), and the first postReceive
// step turns the API's error body into a NodeApiError carrying its code and message.
const node = { name: 'ScrapingRabbit', type: 'n8n-nodes-scrapingrabbit.scrapingRabbit', typeVersion: 1, position: [0, 0], parameters: {} };
const context = { getNode: () => node };
const [throwOnApiError] = allOps[0].routing.output.postReceive;

test('every operation ignores HTTP status errors and checks the body first', () => {
	for (const op of allOps) {
		assert.equal(op.routing.request.ignoreHttpStatusErrors, true);
		assert.equal(typeof op.routing.output.postReceive[0], 'function');
	}
});

test('429 keeps the API code and message and says when to retry', async () => {
	const response = { statusCode: 429, headers: { 'retry-after': '12' }, body: { success: false, code: 'RATE_LIMITED', message: 'Too many requests for your plan this minute.' } };
	await assert.rejects(() => throwOnApiError.call(context, [{ json: response.body }], response), (err) => {
		assert.equal(err.name, 'NodeApiError');
		assert.equal(err.message, 'RATE_LIMITED: Too many requests for your plan this minute.');
		assert.match(err.description, /Retry after 12 seconds/);
		assert.equal(err.httpCode, '429');
		return true;
	});
});

test('504 UPSTREAM_TIMEOUT keeps the code and message and suggests retrying', async () => {
	const response = { statusCode: 504, headers: {}, body: { success: false, code: 'UPSTREAM_TIMEOUT', message: 'The source took too long.' } };
	await assert.rejects(() => throwOnApiError.call(context, [{ json: response.body }], response), (err) => {
		assert.equal(err.message, 'UPSTREAM_TIMEOUT: The source took too long.');
		assert.match(err.description, /retrying/);
		assert.equal(err.httpCode, '504');
		return true;
	});
});

test('a redirect is an error, not an item', async () => {
	for (const statusCode of REDIRECTS) {
		for (const body of ['', '<html>moved</html>', undefined, { success: true, data: {} }]) {
			await assert.rejects(() => throwOnApiError.call(context, [{ json: {} }], { statusCode, headers: {}, body }), (err) => {
				assert.equal(err.message, `HTTP ${statusCode}: unexpected redirect`);
				assert.match(err.description, /api\.scrapingrabbit\.com/);
				assert.equal(err.httpCode, String(statusCode));
				return true;
			});
		}
	}
});

test('other refusals and non-JSON errors still throw; successes pass through', async () => {
	const refused = { statusCode: 402, headers: {}, body: { success: false, code: 'PAYMENT_REQUIRED', message: 'Not enough credits.' } };
	await assert.rejects(() => throwOnApiError.call(context, [], refused), /PAYMENT_REQUIRED: Not enough credits\./);
	const html = { statusCode: 502, headers: {}, body: '<html>bad gateway</html>' };
	await assert.rejects(() => throwOnApiError.call(context, [], html), /HTTP 502/);
	const items = [{ json: { success: true, data: { credits: 5 } } }];
	assert.equal(await throwOnApiError.call(context, items, { statusCode: 200, headers: {}, body: items[0].json }), items);
});

// The README is the only place the example workflows live, so read them from there, the way a user would copy them.
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const examples = [...readme.matchAll(/```json\n([\s\S]*?)\n```/g)].map(([, block]) => JSON.parse(block));

test('the README has two example workflows, wired from one step to the next', () => {
	assert.equal(examples.length, 2);
	for (const { name, nodes, connections } of examples) {
		const names = nodes.map((n) => n.name);
		assert.equal(new Set(names).size, names.length, `${name}: node names`);
		assert.equal(new Set(nodes.map((n) => n.id)).size, nodes.length, `${name}: node ids`);
		const wired = Object.entries(connections).map(([from, { main }]) => [from, main[0][0].node]);
		assert.deepEqual(wired, names.slice(1).map((to, i) => [names[i], to]), `${name}: connections`);
	}
});

test('each example uses an operation and fields this node has', () => {
	for (const { name, nodes } of examples) {
		const own = nodes.filter((n) => n.type === node.type);
		assert.equal(own.length, 1, name);
		const [{ parameters, typeVersion }] = own;
		assert.equal(typeVersion, description.version);
		// n8n drops a parameter the node does not have and fills in a missing one, so the loaded node must equal the saved one.
		assert.deepEqual(load(parameters), parameters, name);
		assert.ok(allOps.some((o) => o.value === parameters.operation && o.resource === parameters.resource), `${name}: ${parameters.operation}`);
		assert.equal(NodeHelpers.getNodeParametersIssues(props, { ...node, parameters }, description), null, name);
	}
});

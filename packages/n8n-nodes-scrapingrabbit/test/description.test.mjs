// Checks the built node against the OpenAPI snapshot: every API operation is reachable from the pickers, routes to its
// own path, and sends each query parameter. Run after `n8n-node build` (npm test does both).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { ScrapingRabbit } = require('../dist/nodes/ScrapingRabbit/ScrapingRabbit.node.js');
const { ScrapingRabbitApi } = require('../dist/credentials/ScrapingRabbitApi.credentials.js');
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

// Labels are the first sentence of the spec text. A dot inside a domain or an ID ("amazon.com", "PL...") is not a
// sentence end, so the label must be followed in the spec by a dot and then a space or the end of the text.
const endsAtSentence = (label, specText) => {
	if (!specText.startsWith(label)) return false;
	// A label ending in a dot was cut inside an ellipsis ("UC... id" must not become "UC..").
	if (label.endsWith('.')) return false;
	const after = specText.slice(label.length);
	return after === '' || /^\.(\s|$)/.test(after);
};

test('field labels and operation actions stop at a sentence end, not at a dot inside a word', () => {
	for (const [path, item] of getPaths) {
		const op = allOps.find((o) => o.routing.request.url === path);
		assert.ok(endsAtSentence(op.action, item.get.description), `${path} action cut mid-word: "${op.action}"`);
		for (const param of item.get.parameters ?? []) {
			if (!param.description) continue;
			const field = fieldFor(op, param.name);
			assert.ok(endsAtSentence(field.displayName, param.description), `${path}.${param.name} label cut mid-word: "${field.displayName}"`);
		}
	}
});

test('node talks to the production API and uses the credential', () => {
	assert.equal(description.requestDefaults.baseURL, 'https://api.scrapingrabbit.com/v1');
	assert.deepEqual(description.credentials, [{ name: 'scrapingRabbitApi', required: true }]);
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

test('other refusals and non-JSON errors still throw; successes pass through', async () => {
	const refused = { statusCode: 402, headers: {}, body: { success: false, code: 'PAYMENT_REQUIRED', message: 'Not enough credits.' } };
	await assert.rejects(() => throwOnApiError.call(context, [], refused), /PAYMENT_REQUIRED: Not enough credits\./);
	const html = { statusCode: 502, headers: {}, body: '<html>bad gateway</html>' };
	await assert.rejects(() => throwOnApiError.call(context, [], html), /HTTP 502/);
	const items = [{ json: { success: true, data: { credits: 5 } } }];
	assert.equal(await throwOnApiError.call(context, items, { statusCode: 200, headers: {}, body: items[0].json }), items);
});

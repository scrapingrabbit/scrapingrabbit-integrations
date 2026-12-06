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
		assert.equal(op.routing.output.postReceive[0].properties.property, 'data');
	}
});

test('every query parameter is a field shown only for its operation and sent as a query value', () => {
	for (const [path, item] of Object.entries(spec.paths)) {
		const op = allOps.find((o) => o.routing.request.url === path);
		for (const param of item.get.parameters ?? []) {
			const field = props.find((p) => p.name === param.name && p.displayOptions?.show?.operation?.includes(op.value));
			assert.ok(field, `${path} is missing field ${param.name}`);
			assert.equal(field.required, Boolean(param.required), `${path}.${param.name} required flag`);
			assert.deepEqual(field.displayOptions.show.resource, [op.resource]);
			assert.equal(field.routing.send.type, 'query');
			assert.equal(field.routing.send.property, param.name);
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

// Structural checks of the generated Make definitions against the OpenAPI snapshot. Make's IML runtime is not
// available offline, so these check the wiring (paths, inputs, query mapping, auth header, log scrubbing), not execution.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (rel) => JSON.parse(readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8'));
const spec = JSON.parse(readFileSync(new URL('../../../spec/openapi.json', import.meta.url), 'utf8'));
const featured = Object.keys(JSON.parse(readFileSync(new URL('../../../spec/featured-operations.json', import.meta.url), 'utf8'))).filter((k) => !k.startsWith('_'));
const moduleNames = readdirSync(new URL('../app/modules', import.meta.url)).filter((name) => name !== 'makeApiCall');

test('base sends the connection key in x-api-key and scrubs it from logs', () => {
	const base = read('app/base.json');
	assert.equal(base.baseUrl, 'https://api.scrapingrabbit.com/v1');
	assert.equal(base.headers['x-api-key'], '{{connection.apiKey}}');
	assert.ok(base.log.sanitize.includes('request.headers.x-api-key'));
	assert.match(base.response.error.message, /body\.code/);
});

test('connection is a password field tested against the free balance endpoint', () => {
	const params = read('app/connection/parameters.json');
	assert.deepEqual(params.map((p) => [p.name, p.type, p.required]), [['apiKey', 'password', true]]);
	const comm = read('app/connection/communication.json');
	assert.equal(comm.url, 'https://api.scrapingrabbit.com/v1/account/credits');
	assert.equal(comm.headers['x-api-key'], '{{parameters.apiKey}}');
	assert.ok(comm.response.valid.includes('statusCode === 200'));
	assert.ok(comm.log.sanitize.length);
});

test('one module per featured operation', () => {
	assert.equal(moduleNames.length, featured.length);
});

test('each module calls its spec path and maps every query parameter', () => {
	for (const name of moduleNames) {
		const meta = read(`app/modules/${name}/metadata.json`);
		const comm = read(`app/modules/${name}/communication.json`);
		const mappable = read(`app/modules/${name}/mappable-parameters.json`);
		const specOp = spec.paths[meta.path]?.get;
		assert.ok(specOp, `${name}: ${meta.path} not in spec`);
		assert.equal(comm.url, meta.path);
		assert.equal(comm.method, 'GET');
		if (meta.type === 'search') {
			assert.deepEqual(comm.response, { iterate: '{{body.data}}', output: '{{item}}', limit: '{{parameters.limit}}' });
			assert.equal(mappable.pop().name, 'limit');
		}
		else assert.equal(comm.response.output, '{{body.data}}');
		const specParams = (specOp.parameters ?? []).map((p) => p.name);
		assert.deepEqual(mappable.map((p) => p.name), specParams);
		assert.deepEqual(Object.keys(comm.qs), specParams);
		for (const p of specParams) assert.equal(comm.qs[p], `{{parameters.${p}}}`);
		for (const p of specOp.parameters ?? []) assert.equal(mappable.find((m) => m.name === p.name).required, Boolean(p.required));
		assert.equal(meta.connection, 'scrapingrabbit');
		assert.ok(/^[a-zA-Z]+$/.test(name), `${name}: Make module names are letters only`);
	}
});

test('interface fields match the keys of the saved sample', () => {
	for (const name of moduleNames) {
		const sample = read(`app/modules/${name}/samples.json`);
		const iface = read(`app/modules/${name}/interface.json`);
		assert.deepEqual(iface.map((f) => f.name), Object.keys(sample), name);
	}
});

test('universal module keeps the URL relative to the API host', () => {
	const meta = read('app/modules/makeApiCall/metadata.json');
	const comm = read('app/modules/makeApiCall/communication.json');
	assert.equal(meta.type, 'universal');
	assert.equal(meta.label, 'Make an API Call');
	assert.equal(comm.url, 'https://api.scrapingrabbit.com/{{parameters.url}}');
});

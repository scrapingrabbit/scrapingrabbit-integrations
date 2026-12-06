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

test('429 and 504 keep the API code and message; 429 says when to retry, 504 suggests retrying', () => {
	const { error } = read('app/base.json').response;
	assert.equal(error['429'].type, 'RateLimitError');
	assert.match(error['429'].message, /body\.code.*body\.message.*Retry after \{\{ifempty\(headers\['retry-after'\]/);
	for (const status of ['502', '503', '504']) {
		assert.equal(error[status].type, 'ConnectionError');
		assert.match(error[status].message, /body\.code.*body\.message.*retrying/);
	}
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

test('universal module keeps the URL relative to the Base URL', () => {
	const meta = read('app/modules/makeApiCall/metadata.json');
	const comm = read('app/modules/makeApiCall/communication.json');
	assert.equal(meta.type, 'universal');
	assert.equal(meta.label, 'Make an API Call');
	assert.match(comm.url, /^\/\{\{replace\(parameters\.url, '.+', ''\)\}\}$/);
});

// Emulates Make's replace() with a /regex/flags search string on the generated template, then joins it to the Base
// URL the way Make does (baseUrl + url). Make's IML itself is not available offline.
function universalUrl(input) {
	const base = read('app/base.json').baseUrl;
	const comm = read('app/modules/makeApiCall/communication.json');
	const [, body, flags] = comm.url.match(/'\/(.+)\/([a-z]*)', ''\)/);
	return base + '/' + input.replace(new RegExp(body, flags), '');
}

test('universal module builds one clean URL whatever form the path takes', () => {
	const want = 'https://api.scrapingrabbit.com/v1/youtube/transcript';
	for (const input of ['/v1/youtube/transcript', 'v1/youtube/transcript', '/youtube/transcript', 'youtube/transcript', '//v1//youtube/transcript', ' /V1/youtube/transcript', 'https://api.scrapingrabbit.com/v1/youtube/transcript']) {
		assert.equal(universalUrl(input), want, input);
	}
	assert.equal(universalUrl('/account/credits'), 'https://api.scrapingrabbit.com/v1/account/credits');
	// A path that only starts with "v1" is left alone.
	assert.equal(universalUrl('/v10/x'), 'https://api.scrapingrabbit.com/v1/v10/x');
	// Another host can't be reached: it just becomes a path on the API host.
	assert.ok(universalUrl('https://evil.example/steal').startsWith('https://api.scrapingrabbit.com/v1/'));
});

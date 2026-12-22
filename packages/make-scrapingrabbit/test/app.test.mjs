// Structural checks of the generated Make definitions against the OpenAPI snapshot. Make's IML runtime is not
// available offline, so these check the wiring (paths, inputs, query mapping, auth header, log scrubbing), not execution.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (rel) => JSON.parse(readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8'));
const spec = JSON.parse(readFileSync(new URL('../../../spec/openapi.json', import.meta.url), 'utf8'));
const config = JSON.parse(readFileSync(new URL('../../../spec/public-actions.json', import.meta.url), 'utf8'));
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

const camel = (key) => key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const requestsOf = (name) => [read(`app/modules/${name}/communication.json`)].flat();

test('one module per public action, with the reviewed labels', () => {
	assert.deepEqual([...moduleNames].sort(), config.actions.map((a) => camel(a.key)).sort());
	assert.deepEqual(moduleNames.map((name) => read(`app/modules/${name}/metadata.json`).label).sort(), [
		'Check a username', 'Get a domain age', 'Get a domain authority report', 'Get a profile', 'Get a video', 'Get a video transcript',
		'Get a website traffic estimate', 'Search results', 'Search reviews', 'Verify an email address',
	]);
	for (const name of moduleNames) assert.ok(/^[a-zA-Z][0-9a-zA-Z]+[0-9a-zA-Z]$/.test(name) && name.length <= 48, name);
});

// Make: a scraper app "can't include the name of a third-party service in your app or module names"; descriptions,
// help and options are kept clean too, and nothing user-facing says "scrape".
const THIRD_PARTY = /youtube|youtu\.be|tiktok|instagram|snapchat|twitter|\bx\.com|google|amazon|walmart|apple|app store|itunes|facebook|linkedin|reddit|\bmoz\b|bing/i;
test('no label, description, help text or option names a third-party site or says scrape/scraping', () => {
	const texts = [config.unsupportedLinkMessage];
	for (const name of [...moduleNames, 'makeApiCall']) {
		const meta = read(`app/modules/${name}/metadata.json`);
		texts.push(meta.label, meta.description);
		for (const p of read(`app/modules/${name}/mappable-parameters.json`)) texts.push(p.label, p.help, ...(p.options ?? []).map((o) => o.label));
	}
	for (const text of texts.filter(Boolean)) {
		assert.doesNotMatch(text, THIRD_PARTY, text);
		assert.doesNotMatch(text.replace(/ScrapingRabbit|scrapingrabbit\.com/g, ''), /scrap/i, text);
	}
});

test('every request calls a spec path with a parameter that path takes, mapped from the module input', () => {
	for (const name of moduleNames) {
		const meta = read(`app/modules/${name}/metadata.json`);
		const inputs = read(`app/modules/${name}/mappable-parameters.json`).map((p) => p.name);
		assert.equal(meta.connection, 'scrapingrabbit');
		for (const req of requestsOf(name)) {
			assert.equal(req.method, 'GET');
			if (req.url === '/account/credits') continue; // the unsupported-link fallback, checked below
			const specOp = spec.paths[req.url]?.get;
			assert.ok(specOp, `${name}: ${req.url} not in spec`);
			for (const [key, value] of Object.entries(req.qs)) {
				assert.ok((specOp.parameters ?? []).some((p) => p.name === key), `${name}: ${req.url} takes no ${key}`);
				assert.ok(inputs.some((input) => value.includes(`parameters.${input}`)), `${name}: ${key} is not mapped from an input`);
			}
			if (meta.type === 'search') {
				assert.match(req.response.iterate, /^\{\{body\.data\.\w+\}\}$/);
				assert.equal(req.response.limit, '{{parameters.limit}}');
				assert.equal(inputs.at(-1), 'limit');
			}
		}
	}
});

test('search results route on the generic type dropdown, one request per value', () => {
	const params = read('app/modules/findSearchResults/mappable-parameters.json');
	const type = params.find((p) => p.name === 'result_type');
	assert.equal(type.type, 'select');
	assert.equal(type.default, 'news');
	const reqs = requestsOf('findSearchResults');
	assert.deepEqual(reqs.map((r) => r.condition), type.options.map((o) => `{{parameters.result_type === '${o.value}'}}`));
});

// Emulates the IML condition replace(trim(ifempty(parameters.x, '')), '/re/flags', 'marker') === 'marker' in JS, using
// the generated pattern itself. Make's IML runtime is not available offline.
function routeFor(name, link) {
	const reqs = requestsOf(name);
	const matches = (req) => {
		const [, body, flags, marker] = req.condition.match(/, '\/(.+)\/([a-z]*)', '([^']+)'\) === '\3'/);
		return link.trim().replace(new RegExp(body, flags), marker) === marker;
	};
	const hits = reqs.slice(0, -1).filter(matches);
	assert.ok(hits.length <= 1, `${link} matched more than one route`);
	return hits[0];
}

test('host routing picks the right endpoint for each link and nothing for other sites', () => {
	const cases = [
		['getVideoTranscript', 'https://youtu.be/dQw', '/youtube/transcript'],
		['getVideoTranscript', 'https://m.youtube.com/shorts/dQw', '/youtube/transcript'],
		['getVideoTranscript', 'https://www.tiktok.com/@a/video/1', '/tiktok/transcript'],
		['getVideoTranscript', 'twitter.com/NASA/status/1', '/twitter/transcript'],
		['getProfileDetails', 'https://instagram.com/nasa/', '/instagram/profile'],
		['getProfileDetails', 'https://www.snapchat.com/add/kyliejenner', '/snapchat/profile'],
		['getReviews', 'https://apps.apple.com/us/app/notion/id1232780281', '/apple/reviews'],
	];
	for (const [name, link, path] of cases) assert.equal(routeFor(name, link)?.url, path, link);
	for (const link of ['https://vimeo.com/1', 'https://notyoutube.com/watch?v=1', 'https://example.com/?u=youtube.com', '']) {
		assert.equal(routeFor('getVideoTranscript', link), undefined, link);
	}
});

test('an unsupported link ends in a free, invalid call with a clear message', () => {
	for (const name of ['getVideoTranscript', 'getVideoDetails', 'getProfileDetails', 'getReviews']) {
		const fallback = requestsOf(name).at(-1);
		assert.equal(fallback.url, '/account/credits');
		assert.equal(fallback.qs, undefined);
		assert.equal(fallback.response.valid, '{{false}}');
		assert.equal(fallback.response.error.message, config.unsupportedLinkMessage);
		assert.match(fallback.condition, /^\{\{!\(.+\)\}\}$/);
	}
});

test('a snapchat link is reduced to the username', () => {
	const snap = requestsOf('getProfileDetails').find((r) => r.url === '/snapchat/profile');
	const [, body, flags] = snap.qs.username.match(/'\/(.+)\/([a-z]*)', '\$1'\)/);
	for (const link of ['https://www.snapchat.com/add/kyliejenner?share_id=x', 'https://snapchat.com/@kyliejenner']) {
		assert.equal(link.replace(new RegExp(body, flags), '$1'), 'kyliejenner', link);
	}
});

test('check a username calls every network and outputs all answers', () => {
	const reqs = requestsOf('findSocialProfiles');
	assert.deepEqual(reqs.map((r) => r.url), ['/tiktok/username/check', '/instagram/username/check']);
	assert.deepEqual(reqs[0].response.temp, { answer0: '{{body.data}}' });
	assert.deepEqual(reqs[1].response.output.profiles, [{ network: 'tiktok', result: '{{temp.answer0}}' }, { network: 'instagram', result: '{{body.data}}' }]);
});

test('check a username states the price of all its calls together', () => {
	const total = requestsOf('findSocialProfiles').reduce((sum, req) => sum + spec.paths[req.url].get['x-credits'], 0);
	assert.match(read('app/modules/findSocialProfiles/metadata.json').description, new RegExp(`Costs ${total} credits per successful call\\.`));
});

test('interface fields match the keys of the saved sample', () => {
	for (const name of moduleNames) {
		const sample = read(`app/modules/${name}/samples.json`);
		const iface = read(`app/modules/${name}/interface.json`);
		for (const key of Object.keys(sample)) assert.ok(iface.some((f) => f.name === key), `${name}: ${key}`);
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

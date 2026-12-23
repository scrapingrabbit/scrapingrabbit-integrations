// Runs the real app definition through Zapier's app tester with nock standing in for the API.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test, beforeEach, afterEach } = require('node:test');
const { inspect } = require('node:util');
const nock = require('nock');
const zapier = require('zapier-platform-core');

const App = require('../index');
const { normalizePath } = require('../lib/actions');
const generated = require('../lib/actions.generated.json');

const appTester = zapier.createAppTester(App);
const API = 'https://api.scrapingrabbit.com';
const KEY = 'sr_live_test_key_1234';
const authData = { apiKey: KEY };
const run = (section, key, inputData) => appTester(App[section][key].operation.perform, { authData, inputData });

beforeEach(() => nock.disableNetConnect());
afterEach(() => {
  nock.cleanAll();
  nock.enableNetConnect();
});

// Zapier 1.7: no action may name or target a specific third-party site, and no user-facing text may say "scraping".
const THIRD_PARTY = /youtube|youtu\.be|tiktok|instagram|snapchat|twitter|\bx\.com|google|amazon|walmart|apple|app store|itunes|facebook|linkedin|reddit|\bmoz\b|bing/i;
const userFacingText = () => {
  const texts = [];
  for (const section of ['creates', 'searches']) {
    for (const def of Object.values(App[section])) {
      texts.push(def.noun, def.display.label, def.display.description);
      for (const field of def.operation.inputFields) {
        texts.push(field.label, field.helpText, field.placeholder);
        for (const choice of field.choices || []) texts.push(choice.label, choice.value);
      }
    }
  }
  texts.push(generated.unsupportedLinkMessage, App.authentication.fields[0].helpText);
  return texts.filter(Boolean);
};

test('no user-facing text names a third-party site or says scrape/scraping (brand name aside)', () => {
  for (const text of userFacingText()) {
    assert.doesNotMatch(text, THIRD_PARTY, text);
    assert.doesNotMatch(text.replace(/ScrapingRabbit|scrapingrabbit\.com/g, ''), /scrap/i, text);
  }
});

test('every route points at a GET path in the spec and sends a parameter that path takes', () => {
  const spec = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'spec', 'openapi.json'), 'utf8'));
  for (const action of generated.actions) {
    const section = action.zapierKind === 'search' ? App.searches : App.creates;
    assert.ok(section[action.key], `${action.key} not registered`);
    assert.ok(section[action.key].operation.sample, `${action.key} has no sample`);
    assert.ok(action.description.length >= 20 && action.description.endsWith('.'), action.key);
    for (const route of action.routes) {
      const specOp = spec.paths[route.path] && spec.paths[route.path].get;
      assert.ok(specOp, `${route.path} missing from spec`);
      assert.ok((specOp.parameters || []).some((p) => p.name === route.param), `${route.path} takes no ${route.param}`);
    }
  }
});

test('find social profiles states the price of all its calls together', () => {
  const spec = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'spec', 'openapi.json'), 'utf8'));
  const action = generated.actions.find((a) => a.key === 'find_social_profiles');
  const total = action.routes.reduce((sum, route) => sum + spec.paths[route.path].get['x-credits'], 0);
  assert.match(App.searches.find_social_profiles.display.description, new RegExp(`Costs ${total} credits per successful call\\.`));
});

test('the action list is the task-based set', () => {
  assert.deepEqual(Object.keys(App.creates).sort(), [
    'get_domain_age', 'get_domain_authority', 'get_profile_details', 'get_reviews', 'get_video_details',
    'get_video_transcript', 'get_website_traffic', 'make_api_call', 'verify_email_address',
  ]);
  assert.deepEqual(Object.keys(App.searches).sort(), ['find_search_results', 'find_social_profiles']);
});

test('auth test calls the free balance endpoint with the key in the header', async () => {
  const scope = nock(API, { reqheaders: { 'x-api-key': KEY } }).get('/v1/account/credits').reply(200, { success: true, data: { credits: 94 } });
  const result = await appTester(App.authentication.test, { authData });
  assert.equal(result.data.credits, 94);
  assert.ok(scope.isDone());
});

test('connection label shows only the last 4 characters of the key', () => {
  const label = App.authentication.connectionLabel(null, { authData, inputData: {} });
  assert.equal(label, 'ScrapingRabbit key ending 1234');
  assert.ok(!label.includes(KEY));
});

test('bad key surfaces the API code and message', async () => {
  nock(API).get('/v1/account/credits').reply(401, { success: false, code: 'INVALID_API_KEY', message: 'That API key is not valid.' });
  await assert.rejects(() => appTester(App.authentication.test, { authData }), /INVALID_API_KEY: That API key is not valid\./);
});

test('video transcript routes each link to its endpoint by host and adds joined text', async () => {
  const cases = [
    ['https://youtu.be/dQw', '/v1/youtube/transcript'],
    ['https://www.youtube.com/watch?v=dQw', '/v1/youtube/transcript'],
    ['https://m.youtube.com/shorts/dQw', '/v1/youtube/transcript'],
    ['https://www.tiktok.com/@a/video/1', '/v1/tiktok/transcript'],
    ['https://x.com/NASA/status/1', '/v1/twitter/transcript'],
    ['twitter.com/NASA/status/1', '/v1/twitter/transcript'],
  ];
  for (const [link, path] of cases) {
    const scope = nock(API, { reqheaders: { 'x-api-key': KEY } })
      .get(path)
      .query({ url: link })
      .reply(200, { success: true, data: { transcript: [{ text: 'Never gonna' }, { text: 'give you up' }] } });
    const result = await run('creates', 'get_video_transcript', { video_url: link });
    assert.equal(result.text, 'Never gonna give you up', link);
    assert.ok(scope.isDone(), link);
  }
});

test('an unsupported or look-alike link fails before any request', async () => {
  for (const link of ['https://vimeo.com/1', 'https://notyoutube.com/watch?v=1', 'https://example.com/?u=youtube.com', '']) {
    await assert.rejects(() => run('creates', 'get_video_transcript', { video_url: link }), /not supported yet/, link);
  }
});

test('profile details route by host; a snapchat link is reduced to the username', async () => {
  const cases = [
    ['https://www.youtube.com/@MrBeast', '/v1/youtube/channel', { channel_id: 'https://www.youtube.com/@MrBeast' }],
    ['https://www.tiktok.com/@zachking', '/v1/tiktok/profile', { username: 'https://www.tiktok.com/@zachking' }],
    ['https://instagram.com/nasa/', '/v1/instagram/profile', { username: 'https://instagram.com/nasa/' }],
    ['https://www.snapchat.com/add/kyliejenner?share_id=x', '/v1/snapchat/profile', { username: 'kyliejenner' }],
    ['https://snapchat.com/@kyliejenner', '/v1/snapchat/profile', { username: 'kyliejenner' }],
  ];
  for (const [link, path, query] of cases) {
    const scope = nock(API).get(path).query(query).reply(200, { success: true, data: { name: 'ok' } });
    assert.deepEqual(await run('creates', 'get_profile_details', { profile_url: link }), { name: 'ok' });
    assert.ok(scope.isDone(), link);
  }
});

test('the result type starts at news, whatever the order of the choices', () => {
  assert.equal(App.searches.find_search_results.operation.inputFields.find((f) => f.key === 'result_type').default, 'news');
});

test('search results route by the generic type and return the first result plus the list', async () => {
  const news = [{ title: 'A' }, { title: 'B' }];
  nock(API).get('/v1/google/news').query({ query: 'ai' }).reply(200, { success: true, data: { feed_title: 'x', news_results: news } });
  assert.deepEqual(await run('searches', 'find_search_results', { result_type: 'news', query: 'ai' }), [{ title: 'A', results: news, result_count: 2 }]);
  nock(API).get('/v1/google/maps').query({ query: 'coffee' }).reply(200, { success: true, data: { local_results: [] } });
  assert.deepEqual(await run('searches', 'find_search_results', { result_type: 'local_businesses', query: 'coffee' }), []);
  await assert.rejects(() => run('searches', 'find_search_results', { result_type: 'nope', query: 'x' }), /Choose a Result Type/);
});

test('find social profiles checks every network and returns one row', async () => {
  nock(API).get('/v1/tiktok/username/check').query({ username: 'nasa' }).reply(200, { success: true, data: { username: 'nasa', taken: true } });
  nock(API).get('/v1/instagram/username/check').query({ username: 'nasa' }).reply(200, { success: true, data: { username: 'nasa', taken: false } });
  const [row] = await run('searches', 'find_social_profiles', { username: 'nasa' });
  assert.equal(row.username, 'nasa');
  assert.equal(row.found_count, 1);
  assert.deepEqual(row.profiles.map((p) => [p.network, p.taken]), [['tiktok', true], ['instagram', false]]);
});

test('list answers become first row plus results in an action', async () => {
  const rows = [{ domain_name: 'a.com', domain_authority: 90 }];
  nock(API).get('/v1/seo/domain-authority').query({ domain: 'a.com' }).reply(200, { success: true, data: rows });
  assert.deepEqual(await run('creates', 'get_domain_authority', { domain: 'a.com' }), { domain_name: 'a.com', domain_authority: 90, results: rows });
});

test('reviews route by the store link', async () => {
  const link = 'https://apps.apple.com/us/app/notion/id1232780281';
  nock(API).get('/v1/apple/reviews').query({ product_id: link }).reply(200, { success: true, data: { reviews: [{ id: '1' }] } });
  assert.deepEqual(await run('creates', 'get_reviews', { app_url: link }), { reviews: [{ id: '1' }] });
});

test('Make an API Call accepts the path with or without a leading slash or /v1', async () => {
  for (const path of ['/v1/account/credits', 'v1/account/credits', '/account/credits', 'account/credits', '//v1//account/credits', 'https://api.scrapingrabbit.com/v1/account/credits']) {
    assert.equal(normalizePath(path), 'account/credits', path);
  }
  assert.equal(normalizePath('/v10/x'), 'v10/x');
  const scope = nock(API, { reqheaders: { 'x-api-key': KEY } }).get('/v1/youtube/transcript').query({ url: 'abc' }).reply(200, { success: true, data: { ok: 1 } });
  assert.deepEqual(await run('creates', 'make_api_call', { path: '/v1/youtube/transcript', query: { url: 'abc' } }), { success: true, data: { ok: 1 } });
  assert.ok(scope.isDone());
});

test('402 surfaces the API code and message', async () => {
  nock(API).get('/v1/email/verify').query(true).reply(402, { success: false, code: 'PAYMENT_REQUIRED', message: 'Out of credits.' });
  await assert.rejects(() => run('creates', 'verify_email_address', { email: 'a@b.co' }), /PAYMENT_REQUIRED: Out of credits\./);
});

test('429 keeps the API code and message and becomes a ThrottledError with the Retry-After delay', async () => {
  nock(API).get('/v1/email/verify').query(true).reply(429, { success: false, code: 'RATE_LIMITED', message: 'Too many requests for your plan this minute.' }, { 'Retry-After': '7' });
  await assert.rejects(() => run('creates', 'verify_email_address', { email: 'a@b.co' }), (err) => {
    const body = JSON.parse(err.message);
    assert.equal(err.name, 'ThrottledError');
    assert.equal(body.delay, 7);
    assert.equal(body.message, 'RATE_LIMITED: Too many requests for your plan this minute. Retry after 7 seconds.');
    return true;
  });
});

test('a daily limit 429 is a plain error, not an automatic retry', async () => {
  nock(API).get('/v1/email/verify').query(true).reply(429, { success: false, code: 'DAILY_LIMIT_REACHED', message: 'Daily limit reached.' }, { 'Retry-After': '3600' });
  await assert.rejects(() => run('creates', 'verify_email_address', { email: 'a@b.co' }), (err) => err.name !== 'ThrottledError' && /DAILY_LIMIT_REACHED: Daily limit reached\./.test(err.message));
});

test('504 UPSTREAM_TIMEOUT keeps the code and message and suggests retrying', async () => {
  nock(API).get('/v1/tiktok/transcript').query(true).reply(504, { success: false, code: 'UPSTREAM_TIMEOUT', message: 'The source took too long.' });
  await assert.rejects(() => run('creates', 'get_video_transcript', { video_url: 'https://www.tiktok.com/@a/video/1' }), /UPSTREAM_TIMEOUT: The source took too long\. .*retrying/);
});

// Which keys the app takes, that no error text repeats one, and that a redirect is not followed.
const MADE_UP = 'sr_live_not-a-real-key-0123456789';
async function errorOf(apiKey, action = () => appTester(App.authentication.test, { authData: { apiKey } })) {
  let caught;
  await assert.rejects(action, (error) => {
    caught = error;
    const texts = [error.message, error.stack, inspect(error, { depth: 10, showHidden: true })].join('\n');
    assert.ok(!texts.includes(MADE_UP) && !texts.includes('second-half'), 'the error repeats the key');
    return true;
  });
  return caught;
}

test('white space around the key is ignored, also in the connection label', async () => {
  for (const apiKey of [`${MADE_UP}\n`, `  ${MADE_UP}\r\n`, `\t${MADE_UP} `]) {
    const scope = nock(API, { reqheaders: { 'x-api-key': MADE_UP } }).get('/v1/account/credits').reply(200, { success: true, data: { credits: 94 } });
    await appTester(App.authentication.test, { authData: { apiKey } });
    assert.ok(scope.isDone());
    assert.equal(App.authentication.connectionLabel(null, { authData: { apiKey }, inputData: {} }), 'ScrapingRabbit key ending 6789');
  }
});

test('a key with a character no key has fails before any request', async () => {
  const scope = nock(API).get(/.*/).reply(200, { success: true, data: {} });
  for (const broken of ['\n', '\r\n', '\0', '\u007f', ' ', '\u201d', '\u200b', '\u00e9']) {
    const apiKey = `${MADE_UP}${broken}second-half`;
    assert.match((await errorOf(apiKey)).message, /INVALID_API_KEY/);
    const action = () => appTester(App.creates.get_domain_age.operation.perform, { authData: { apiKey }, inputData: { domain: 'example.com' } });
    assert.match((await errorOf(apiKey, action)).message, /The API key has a line break, a space or another character/);
  }
  assert.ok(!scope.isDone());
});

test('no error text holds the key', async () => {
  for (const status of [400, 429, 502]) {
    nock(API).get('/v1/account/credits').reply(status, { success: false, code: `BAD ${MADE_UP}`, message: `No such key: ${MADE_UP}` });
    assert.match((await errorOf(MADE_UP)).message, /BAD \[key\]: No such key: \[key\]/);
  }
});

test('a redirect is not followed', async () => {
  for (const status of [301, 302, 303, 307, 308]) {
    const elsewhere = nock('https://elsewhere.example').get('/').reply(200, { success: true, data: {} });
    nock(API).get('/v1/account/credits').reply(status, '', { location: 'https://elsewhere.example/' });
    assert.match((await errorOf(MADE_UP)).message, /answered with a redirect, which is not followed/);
    assert.ok(!elsewhere.isDone());
    nock.cleanAll();
  }
});

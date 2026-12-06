// Runs the real app definition through Zapier's app tester with nock standing in for the API.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test, beforeEach, afterEach } = require('node:test');
const nock = require('nock');
const zapier = require('zapier-platform-core');

const App = require('../index');
const operations = require('../lib/operations.generated.json');

const appTester = zapier.createAppTester(App);
const API = 'https://api.scrapingrabbit.com';
const KEY = 'sr_live_test_key_1234';
const authData = { apiKey: KEY };

beforeEach(() => nock.disableNetConnect());
afterEach(() => {
  nock.cleanAll();
  nock.enableNetConnect();
});

test('every generated operation points at a GET path that exists in the spec', () => {
  const spec = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'spec', 'openapi.json'), 'utf8'));
  for (const op of operations) {
    const specOp = spec.paths[op.path] && spec.paths[op.path].get;
    assert.ok(specOp, `${op.path} missing from spec`);
    assert.deepEqual(op.inputFields.map((f) => f.key), (specOp.parameters || []).map((p) => p.name));
    const section = op.kind === 'search' ? App.searches : App.creates;
    assert.ok(section[op.key], `${op.key} not registered`);
    assert.ok(section[op.key].operation.sample, `${op.key} has no sample`);
  }
});

test('auth test calls the free balance endpoint with the key in the header', async () => {
  const scope = nock(API, { reqheaders: { 'x-api-key': KEY } })
    .get('/v1/account/credits')
    .reply(200, { success: true, data: { credits: 94 } });
  const result = await appTester(App.authentication.test, { authData });
  assert.equal(result.data.credits, 94);
  assert.ok(scope.isDone());
});

test('connection label shows only the last 4 characters of the key', async () => {
  const label = App.authentication.connectionLabel(null, { authData, inputData: {} });
  assert.equal(label, 'ScrapingRabbit key ending 1234');
  assert.ok(!label.includes(KEY));
});

test('bad key surfaces the API code and message', async () => {
  nock(API).get('/v1/account/credits').reply(401, { success: false, code: 'INVALID_API_KEY', message: 'That API key is not valid.' });
  await assert.rejects(() => appTester(App.authentication.test, { authData }), /INVALID_API_KEY: That API key is not valid\./);
});

test('transcript action sends the url as a query param and adds joined text', async () => {
  nock(API, { reqheaders: { 'x-api-key': KEY } })
    .get('/v1/youtube/transcript')
    .query({ url: 'https://youtu.be/dQw' })
    .reply(200, { success: true, data: { videoId: 'dQw', transcript: [{ text: 'Never gonna' }, { text: 'give you up' }] } });
  const result = await appTester(App.creates.youtube_transcript.operation.perform, { authData, inputData: { url: 'https://youtu.be/dQw' } });
  assert.equal(result.videoId, 'dQw');
  assert.equal(result.text, 'Never gonna give you up');
});

test('search returns a one-item list', async () => {
  nock(API).get('/v1/tiktok/profile').query({ username: 'mrbeast' }).reply(200, { success: true, data: { username: 'mrbeast', followers: 1 } });
  const result = await appTester(App.searches.tiktok_profile_viewer.operation.perform, { authData, inputData: { username: 'mrbeast' } });
  assert.deepEqual(result, [{ username: 'mrbeast', followers: 1 }]);
});

test('out of credits and rate limit become Zapier errors', async () => {
  nock(API).get('/v1/email/verify').query(true).reply(402, { success: false, code: 'PAYMENT_REQUIRED', message: 'Out of credits.' });
  await assert.rejects(() => appTester(App.creates.email_verifier.operation.perform, { authData, inputData: { email: 'a@b.co' } }), /PAYMENT_REQUIRED: Out of credits\./);
  nock(API).get('/v1/email/verify').query(true).reply(429, { success: false, code: 'RATE_LIMITED', message: 'Slow down.' }, { 'Retry-After': '7' });
  await assert.rejects(
    () => appTester(App.creates.email_verifier.operation.perform, { authData, inputData: { email: 'a@b.co' } }),
    (err) => err.name === 'ThrottledError' && JSON.parse(err.message).delay === 7,
  );
});

test('list answers become first row plus results in an action', async () => {
  const rows = [{ domain_name: 'a.com', domain_authority: 90 }];
  nock(API).get('/v1/seo/domain-authority').query({ domain: 'a.com' }).reply(200, { success: true, data: rows });
  const result = await appTester(App.creates.domain_authority_checker.operation.perform, { authData, inputData: { domain: 'a.com' } });
  assert.deepEqual(result, { domain_name: 'a.com', domain_authority: 90, results: rows });
});

test('empty optional inputs are not sent', async () => {
  nock(API).get('/v1/google/news').query((q) => Object.keys(q).length === 1 && q.query === 'ai').reply(200, { success: true, data: { items: [] } });
  const result = await appTester(App.creates.google_news_search.operation.perform, { authData, inputData: { query: 'ai', extra: '' } });
  assert.deepEqual(result, { items: [] });
});

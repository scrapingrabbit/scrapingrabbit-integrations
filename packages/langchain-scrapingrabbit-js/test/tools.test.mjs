// Mocked-HTTP tests: a fake fetch records each request and answers like the real API.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { test } from "node:test";
import { format, inspect } from "node:util";

import { ENDPOINTS, ScrapingRabbitClient, ScrapingRabbitError, ScrapingRabbitLoader, ScrapingRabbitTool, getScrapingRabbitTools } from "../dist/index.js";

const spec = JSON.parse(readFileSync(new URL("../../../spec/openapi.json", import.meta.url), "utf8"));
const KEY = "sr_live_test_key";

function fakeFetch(reply) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers });
    const { status = 200, body, headers = {} } = reply(String(url));
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
  };
  fn.calls = calls;
  return fn;
}

test("generated endpoints match every GET path in the spec", () => {
  const specPaths = Object.keys(spec.paths).filter((p) => spec.paths[p].get).sort();
  assert.deepEqual(ENDPOINTS.map((e) => e.path).sort(), specPaths);
});

test("getScrapingRabbitTools builds one tool per endpoint except the balance, and filters", () => {
  const all = getScrapingRabbitTools({ apiKey: KEY });
  assert.equal(all.length, ENDPOINTS.length - 1);
  assert.ok(all.every((t) => t.name.startsWith("scrapingrabbit_")));
  assert.equal(new Set(all.map((t) => t.name)).size, all.length);
  const yt = getScrapingRabbitTools({ apiKey: KEY, groups: ["YouTube"] });
  assert.ok(yt.length >= 1 && yt.every((t) => t.endpoint.group === "YouTube"));
  assert.deepEqual(getScrapingRabbitTools({ apiKey: KEY, include: ["/youtube/transcript"] }).map((t) => t.name), ["scrapingrabbit_youtube_transcript"]);
});

test("tool sends the key in the header, params in the query, and returns the data", async () => {
  const fetch = fakeFetch(() => ({ body: { success: true, data: { videoId: "abc", transcript: [] } } }));
  const tool = new ScrapingRabbitTool({ endpoint: "youtube_comment_extractor", apiKey: KEY, fetch });
  const out = await tool.invoke({ url: "https://youtu.be/abc", next_page_token: "tok" });
  assert.deepEqual(JSON.parse(out), { videoId: "abc", transcript: [] });
  const [call] = fetch.calls;
  const url = new URL(call.url);
  assert.equal(url.origin + url.pathname, "https://api.scrapingrabbit.com/v1/youtube/comments");
  assert.equal(url.searchParams.get("url"), "https://youtu.be/abc");
  assert.equal(url.searchParams.get("next_page_token"), "tok");
  assert.equal(call.headers["x-api-key"], KEY);
  assert.ok(!call.url.includes(KEY), "key must never be in the URL");
});

// "from" is a reserved word in some languages (it broke the Python SDK), so call the endpoints that take it.
test("the calendar tools take a parameter named from and send it", async () => {
  for (const [endpoint, path] of [["forexfactory_calendar", "/v1/forexfactory/calendar"], ["investing_economic_calendar", "/v1/investing/economic-calendar"]]) {
    const fetch = fakeFetch(() => ({ body: { success: true, data: { events: [] } } }));
    const tool = new ScrapingRabbitTool({ endpoint, apiKey: KEY, fetch });
    assert.deepEqual(JSON.parse(await tool.invoke({ from: "2026-12-01", to: "2026-12-02" })), { events: [] });
    const url = new URL(fetch.calls[0].url);
    assert.equal(url.pathname, path);
    assert.deepEqual(Object.fromEntries(url.searchParams), { from: "2026-12-01", to: "2026-12-02" });
  }
});

test("tool schema rejects a missing required parameter", async () => {
  const tool = new ScrapingRabbitTool({ endpoint: "youtube_transcript", apiKey: KEY, fetch: fakeFetch(() => ({ body: {} })) });
  await assert.rejects(() => tool.invoke({}));
});

test("API refusal comes back as readable text from the tool, and as ScrapingRabbitError from the client", async () => {
  const fetch = fakeFetch(() => ({ status: 402, body: { success: false, code: "PAYMENT_REQUIRED", message: "Out of credits." } }));
  const tool = new ScrapingRabbitTool({ endpoint: "tiktok_profile_viewer", apiKey: KEY, fetch });
  const out = await tool.invoke({ username: "mrbeast" });
  assert.match(out, /^Error: PAYMENT_REQUIRED: Out of credits\./);
  const client = new ScrapingRabbitClient({ apiKey: KEY, fetch });
  await assert.rejects(() => client.call("tiktok_profile_viewer", { username: "x" }), (err) => err instanceof ScrapingRabbitError && err.status === 402 && err.code === "PAYMENT_REQUIRED");
});

test("429 surfaces the API code and message and when to retry", async () => {
  const fetch = fakeFetch(() => ({ status: 429, headers: { "retry-after": "12" }, body: { success: false, code: "RATE_LIMITED", message: "Too many requests for your plan this minute." } }));
  const client = new ScrapingRabbitClient({ apiKey: KEY, fetch });
  await assert.rejects(
    () => client.call("email_verifier", { email: "a@b.co" }),
    (err) => err.status === 429 && err.code === "RATE_LIMITED" && err.message === "RATE_LIMITED: Too many requests for your plan this minute. Retry after 12 seconds.",
  );
  const tool = new ScrapingRabbitTool({ endpoint: "email_verifier", apiKey: KEY, fetch });
  assert.match(await tool.invoke({ email: "a@b.co" }), /^Error: RATE_LIMITED: .*Retry after 12 seconds\./);
});

test("504 UPSTREAM_TIMEOUT surfaces the code and message and suggests retrying", async () => {
  const fetch = fakeFetch(() => ({ status: 504, body: { success: false, code: "UPSTREAM_TIMEOUT", message: "The source took too long." } }));
  const client = new ScrapingRabbitClient({ apiKey: KEY, fetch });
  await assert.rejects(
    () => client.call("tiktok_transcript", { url: "https://www.tiktok.com/@a/video/1" }),
    (err) => err.status === 504 && err.code === "UPSTREAM_TIMEOUT" && /^UPSTREAM_TIMEOUT: The source took too long\. .*retrying/.test(err.message),
  );
});

test("non-JSON and network failures become errors without leaking the key", async () => {
  const html = new ScrapingRabbitClient({ apiKey: KEY, fetch: fakeFetch(() => ({ status: 502, body: "<html>bad gateway</html>" })) });
  await assert.rejects(() => html.call("email_verifier", { email: "a@b.co" }), /HTTP 502/);
  const down = new ScrapingRabbitClient({ apiKey: KEY, fetch: async () => { throw new TypeError("fetch failed"); } });
  await assert.rejects(() => down.call("email_verifier", { email: "a@b.co" }), (err) => /Could not reach/.test(err.message) && !err.message.includes(KEY));
});

test("missing key fails before any request", async () => {
  const saved = process.env.SCRAPINGRABBIT_API_KEY;
  delete process.env.SCRAPINGRABBIT_API_KEY;
  const fetch = fakeFetch(() => ({ body: {} }));
  await assert.rejects(() => new ScrapingRabbitClient({ fetch }).call("email_verifier", { email: "a@b.co" }), (err) => err.code === "MISSING_API_KEY");
  assert.equal(fetch.calls.length, 0);
  if (saved !== undefined) process.env.SCRAPINGRABBIT_API_KEY = saved;
});

test("loader turns a transcript into text with scalar metadata", async () => {
  const fetch = fakeFetch(() => ({ body: { success: true, data: { videoId: "dQw", language: "en", transcript: [{ text: "Never gonna" }, { text: "give you up" }] } } }));
  const docs = await new ScrapingRabbitLoader({ endpoint: "youtube_transcript", params: { url: "https://youtu.be/dQw" }, apiKey: KEY, fetch }).load();
  assert.equal(docs.length, 1);
  assert.equal(docs[0].pageContent, "Never gonna give you up");
  assert.deepEqual(docs[0].metadata, { videoId: "dQw", language: "en", source: "https://youtu.be/dQw", endpoint: "youtube_transcript" });
});

test("loader prefers a ready text field and falls back to JSON for other endpoints", async () => {
  const withText = fakeFetch(() => ({ body: { success: true, data: { text: "Full text.", transcript: [{ text: "x" }] } } }));
  const [doc] = await new ScrapingRabbitLoader({ endpoint: "tiktok_transcript", params: { url: "u" }, apiKey: KEY, fetch: withText }).load();
  assert.equal(doc.pageContent, "Full text.");
  const other = fakeFetch(() => ({ body: { success: true, data: { domain: "example.com", ageYears: 30 } } }));
  const [age] = await new ScrapingRabbitLoader({ endpoint: "/seo/domain-age", params: { domain: "example.com" }, apiKey: KEY, fetch: other }).load();
  assert.deepEqual(JSON.parse(age.pageContent), { domain: "example.com", ageYears: 30 });
});

test("the default timeout outlasts the slowest gateway route (70 s), so the API's own 504 (not charged) arrives first", async () => {
  const { DEFAULT_TIMEOUT_MS } = await import("../dist/client.js");
  assert.ok(DEFAULT_TIMEOUT_MS > 70_000, `DEFAULT_TIMEOUT_MS is ${DEFAULT_TIMEOUT_MS}`);
});

// Which keys the client takes, that no error text repeats one, and that a redirect is not followed.
const MADE_UP = "sr_live_not-a-real-key-0123456789";
async function errorOf(client) {
  let caught;
  await assert.rejects(client.call("account_credits"), (error) => {
    caught = error;
    assert.ok(error instanceof ScrapingRabbitError, String(error?.name));
    const texts = [error.message, error.code, error.stack, inspect(error, { depth: 10, showHidden: true })].join("\n");
    assert.ok(!texts.includes(MADE_UP) && !texts.includes("second-half"), "the error repeats the key");
    return true;
  });
  return caught;
}

test("white space around the key is ignored", async () => {
  const fetch = fakeFetch(() => ({ body: { success: true, data: { credits: 1 } } }));
  for (const apiKey of [`${MADE_UP}\n`, `  ${MADE_UP}\r\n`, `\t${MADE_UP} `]) {
    assert.deepEqual(await new ScrapingRabbitClient({ apiKey, fetch }).call("account_credits"), { credits: 1 });
    assert.equal(fetch.calls.at(-1).headers["x-api-key"], MADE_UP);
  }
  assert.equal((await errorOf(new ScrapingRabbitClient({ apiKey: " \n ", fetch }))).code, "MISSING_API_KEY");
});

test("a key with a character no key has fails before any request, also in the text of a tool", async () => {
  const fetch = fakeFetch(() => ({ body: { success: true, data: {} } }));
  for (const broken of ["\n", "\r\n", "\0", "\u007f", " ", "\u201d", "\u200b", "\u00e9"]) {
    const apiKey = `${MADE_UP}${broken}second-half`;
    assert.equal((await errorOf(new ScrapingRabbitClient({ apiKey, fetch }))).code, "INVALID_API_KEY");
    const out = await new ScrapingRabbitTool({ endpoint: "domain_age_checker", apiKey, fetch }).invoke({ domain: "example.com" });
    assert.match(out, /^Error: The API key has /);
    assert.ok(!out.includes(MADE_UP) && !out.includes("second-half"), "the tool's text repeats the key");
  }
  assert.equal(fetch.calls.length, 0);
});

test("no error text holds the key", async () => {
  const echo = fakeFetch(() => ({ status: 400, body: { success: false, code: `BAD ${MADE_UP}`, message: `No such key: ${MADE_UP}` } }));
  const echoed = await errorOf(new ScrapingRabbitClient({ apiKey: MADE_UP, fetch: echo }));
  assert.deepEqual([echoed.message, echoed.code], ["BAD [key]: No such key: [key]", "BAD [key]"]);
  const failing = async (_url, { headers }) => {
    throw new TypeError(`"${headers["x-api-key"]}" is an invalid header value.`);
  };
  assert.equal((await errorOf(new ScrapingRabbitClient({ apiKey: MADE_UP, fetch: failing }))).message, 'Could not reach the ScrapingRabbit API: "[key]" is an invalid header value.');
});

test("a redirect is not followed", async () => {
  const listen = async (server) => {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${server.address().port}`;
  };
  const elsewhere = [];
  const other = createServer((request, response) => {
    elsewhere.push(request.headers);
    response.end(JSON.stringify({ success: true, data: {} }));
  });
  const otherUrl = await listen(other);
  const api = createServer((request, response) => response.writeHead(Number(request.url.split("/")[1]), { location: `${otherUrl}/v1` }).end());
  const apiUrl = await listen(api);
  try {
    for (const status of [301, 302, 303, 307, 308]) {
      const error = await errorOf(new ScrapingRabbitClient({ apiKey: MADE_UP, baseUrl: `${apiUrl}/${status}` }));
      assert.deepEqual([error.code, error.status], ["REDIRECT", status]);
      assert.match(error.message, /answered with a redirect, which is not followed/);
    }
    assert.equal(elsewhere.length, 0);
  } finally {
    api.close();
    other.close();
  }
});

test("a client, a tool and a loader do not show the key when they are printed", () => {
  const options = { apiKey: MADE_UP, endpoint: "youtube_transcript", params: { url: "u" } };
  for (const made of [new ScrapingRabbitClient(options), new ScrapingRabbitTool(options), new ScrapingRabbitLoader(options), getScrapingRabbitTools({ apiKey: MADE_UP, groups: ["YouTube"] })]) {
    for (const text of [inspect(made, { depth: Infinity, showHidden: true }), format("%o %O %s", made, made, made), JSON.stringify(made)]) {
      assert.ok(!text.includes(MADE_UP), `${made.constructor.name} shows the key`);
    }
  }
});

test("a connection that breaks while the answer is read is a ScrapingRabbitError, and text from the tool", async () => {
  const breaking = createServer((request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.write('{"success":true,');
    setTimeout(() => (request.url.includes("slow") ? undefined : response.destroy()), 20);
  });
  await new Promise((resolve) => breaking.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${breaking.address().port}`;
  try {
    for (const options of [{ baseUrl }, { baseUrl: `${baseUrl}/slow`, timeoutMs: 150 }]) {
      assert.match((await errorOf(new ScrapingRabbitClient({ apiKey: MADE_UP, ...options }))).message, /^Could not reach the ScrapingRabbit API: /);
      const tool = new ScrapingRabbitTool({ endpoint: "domain_age_checker", apiKey: MADE_UP, ...options });
      assert.match(await tool.invoke({ domain: "example.com" }), /^Error: Could not reach the ScrapingRabbit API: /);
    }
  } finally {
    breaking.closeAllConnections();
    breaking.close();
  }
});

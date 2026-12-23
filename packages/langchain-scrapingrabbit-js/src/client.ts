import { ENDPOINTS, type Endpoint } from "./endpoints.generated.js";

export const DEFAULT_BASE_URL = "https://api.scrapingrabbit.com/v1";
/** Past the gateway's longest time limit (70 s for slow routes), so the API's own 504 (not charged) arrives first. */
export const DEFAULT_TIMEOUT_MS = 90_000;

export interface ScrapingRabbitClientOptions {
  /** Defaults to the SCRAPINGRABBIT_API_KEY environment variable. */
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  /** Swap in a fetch implementation (tests, proxies). Defaults to the global fetch. */
  fetch?: typeof fetch;
}

/** An API refusal or transport failure. `code` is the API's error code (e.g. PAYMENT_REQUIRED) when it sent one. */
export class ScrapingRabbitError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly code: string | null,
  ) {
    super(message);
    this.name = "ScrapingRabbitError";
  }
}

/** "CODE: message" from the API's error body, plus what to do next for rate limits and timeouts. Failed calls are not charged. */
export function errorMessage(status: number, body: { code?: string; message?: string } | null, retryAfter: string | null = null): string {
  const reason = body?.message ?? `HTTP ${status}`;
  let text = `${body?.code ? `${body.code}: ` : ""}${reason}`;
  if (status === 429) text += retryAfter ? ` Retry after ${retryAfter} seconds.` : " Wait a moment and retry.";
  else if (status === 502 || status === 503 || status === 504) text += " This is usually temporary; retrying the same call often works. Nothing was charged.";
  return text;
}

export function findEndpoint(name: string): Endpoint {
  const endpoint = ENDPOINTS.find((e) => e.name === name || e.path === name);
  if (!endpoint) throw new Error(`Unknown ScrapingRabbit endpoint "${name}". Known: ${ENDPOINTS.map((e) => e.name).join(", ")}`);
  return endpoint;
}

/**
 * A thin GET client for api.scrapingrabbit.com/v1. The key only ever goes in the x-api-key header, never the URL,
 * and is never included in an error message.
 */
export class ScrapingRabbitClient {
  // Private at run time too, not only for TypeScript.
  readonly #apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ScrapingRabbitClientOptions = {}) {
    this.#apiKey = (options.apiKey ?? process.env.SCRAPINGRABBIT_API_KEY)?.trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, "");
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetch ?? globalThis.fetch;
  }

  /** Calls one endpoint (by name like "youtube_transcript" or path like "/youtube/transcript") and returns its `data`. */
  async call(endpointName: string, params: Record<string, unknown> = {}): Promise<unknown> {
    const endpoint = findEndpoint(endpointName);
    if (!this.#apiKey) {
      throw new ScrapingRabbitError("No API key. Pass apiKey or set SCRAPINGRABBIT_API_KEY (free key at https://scrapingrabbit.com/dashboard/keys).", null, "MISSING_API_KEY");
    }
    const apiKey = this.#apiKey;
    if (/[^\x21-\x7e]/.test(apiKey)) {
      throw new ScrapingRabbitError("The API key has a line break, a space or another character that no key has. Copy the key again (it starts with sr_live_). Nothing was sent.", null, "INVALID_API_KEY");
    }
    const withoutKey = (text: string) => text.split(apiKey).join("[key]");
    const url = new URL(this.baseUrl + endpoint.path);
    for (const param of endpoint.params) {
      const value = params[param.name];
      if (value === undefined || value === null || value === "") {
        if (param.required) throw new ScrapingRabbitError(`${endpoint.name} needs "${param.name}"`, null, "INVALID_PARAMETERS");
        continue;
      }
      url.searchParams.set(param.name, String(value));
    }

    let response: Response;
    let raw: string;
    try {
      response = await this.fetchImpl(url, { headers: { "x-api-key": apiKey, accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(this.timeoutMs) });
      raw = await response.text();
    } catch (error) {
      throw new ScrapingRabbitError(`Could not reach the ScrapingRabbit API: ${error instanceof Error ? withoutKey(error.message) : "network error"}`, null, null);
    }
    // The API never redirects. Some runtimes give a redirect that is not followed as an "opaqueredirect" with status 0.
    if ((response.status >= 300 && response.status < 400) || response.type === "opaqueredirect") {
      throw new ScrapingRabbitError("The API address answered with a redirect, which is not followed. Check baseUrl if you have set it.", response.status, "REDIRECT");
    }
    let body: { success?: boolean; code?: string; message?: string; data?: unknown } | null = null;
    try {
      body = JSON.parse(raw);
    } catch {
      // Not JSON; handled below.
    }
    if (!response.ok || !body || body.success === false) {
      throw new ScrapingRabbitError(withoutKey(errorMessage(response.status, body, response.headers.get("retry-after"))), response.status, body?.code ? withoutKey(String(body.code)) : null);
    }
    return body.data;
  }
}

const API_BASE = 'https://api.scrapingrabbit.com/v1';

/** The connection's key without the white space a paste can add around it. */
const keyOf = (bundle) => String((bundle.authData && bundle.authData.apiKey) || '').trim();

// Sends the key in the x-api-key header on every request (never in the URL). throwForThrottlingEarly: false lets 429s
// reach handleErrors, so the API's own code and message are kept instead of Zapier's generic throttling text.
const addApiKey = (request, z, bundle) => {
  request.throwForThrottlingEarly = false;
  // The API never redirects, so handleErrors makes one an error.
  request.redirect = 'manual';
  const key = keyOf(bundle);
  if (/[^\x21-\x7e]/.test(key)) {
    throw new z.errors.Error('INVALID_API_KEY: The API key has a line break, a space or another character that no key has. Copy the key again (it starts with sr_live_) and reconnect the account. Nothing was sent.', 'INVALID_API_KEY');
  }
  if (key) request.headers = { ...request.headers, 'x-api-key': key, accept: 'application/json' };
  return request;
};

const RETRY_HINT = 'This is usually temporary; retrying the same call often works. Nothing was charged.';

// Turns API refusals into Zapier errors with the API's code and message. Failed calls are not charged.
const handleErrors = (response, z, bundle) => {
  if (response.status >= 300 && response.status < 400) {
    throw new z.errors.Error('REDIRECT: The API address answered with a redirect, which is not followed.', 'REDIRECT', response.status);
  }
  if (response.status < 400 && !(response.data && response.data.success === false)) return response;
  const body = response.data && typeof response.data === 'object' ? response.data : {};
  const key = keyOf(bundle);
  const withoutKey = (text) => (key ? String(text).split(key).join('[key]') : String(text));
  const code = withoutKey(body.code || `HTTP_${response.status}`);
  const message = `${code}: ${withoutKey(body.message || `ScrapingRabbit returned HTTP ${response.status}`)}`;
  if (response.status === 429) {
    const delay = parseInt(response.getHeader('retry-after'), 10);
    const wait = Number.isNaN(delay) ? 'Wait a moment and retry.' : `Retry after ${delay} seconds.`;
    // Per-minute limits are retried by Zapier after the delay; a daily limit is not worth retrying automatically.
    if (code !== 'DAILY_LIMIT_REACHED') throw new z.errors.ThrottledError(`${message} ${wait}`, Number.isNaN(delay) ? undefined : delay);
    throw new z.errors.Error(`${message} ${wait}`, code, response.status);
  }
  if ([502, 503, 504].includes(response.status)) throw new z.errors.Error(`${message} ${RETRY_HINT}`, code, response.status);
  throw new z.errors.Error(message, code, response.status);
};

module.exports = { API_BASE, addApiKey, handleErrors, keyOf };

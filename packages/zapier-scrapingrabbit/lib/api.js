const API_BASE = 'https://api.scrapingrabbit.com/v1';

// Sends the key in the x-api-key header on every request (never in the URL). throwForThrottlingEarly: false lets 429s
// reach handleErrors, so the API's own code and message are kept instead of Zapier's generic throttling text.
const addApiKey = (request, z, bundle) => {
  request.throwForThrottlingEarly = false;
  if (bundle.authData && bundle.authData.apiKey) {
    request.headers = { ...request.headers, 'x-api-key': bundle.authData.apiKey, accept: 'application/json' };
  }
  return request;
};

const RETRY_HINT = 'This is usually temporary; retrying the same call often works. Nothing was charged.';

// Turns API refusals into Zapier errors with the API's code and message. Failed calls are not charged.
const handleErrors = (response, z) => {
  if (response.status < 400 && !(response.data && response.data.success === false)) return response;
  const body = response.data && typeof response.data === 'object' ? response.data : {};
  const code = body.code || `HTTP_${response.status}`;
  const message = `${code}: ${body.message || `ScrapingRabbit returned HTTP ${response.status}`}`;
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

module.exports = { API_BASE, addApiKey, handleErrors };

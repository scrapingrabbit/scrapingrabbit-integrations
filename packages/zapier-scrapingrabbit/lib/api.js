const API_BASE = 'https://api.scrapingrabbit.com/v1';

// Sends the key in the x-api-key header on every request (never in the URL).
const addApiKey = (request, z, bundle) => {
  if (bundle.authData && bundle.authData.apiKey) {
    request.headers = { ...request.headers, 'x-api-key': bundle.authData.apiKey, accept: 'application/json' };
  }
  return request;
};

// Turns API refusals into Zapier errors with the API's code and message. Failed calls are not charged.
// 429s never reach here: zapier-platform-core throws ThrottledError first and honours Retry-After.
const handleErrors = (response, z) => {
  if (response.status < 400 && !(response.data && response.data.success === false)) return response;
  const body = response.data && typeof response.data === 'object' ? response.data : {};
  const code = body.code || `HTTP_${response.status}`;
  const message = body.message || `ScrapingRabbit returned HTTP ${response.status}`;
  throw new z.errors.Error(`${code}: ${message}`, code, response.status);
};

module.exports = { API_BASE, addApiKey, handleErrors };

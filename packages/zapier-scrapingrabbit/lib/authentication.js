const { API_BASE } = require('./api');

module.exports = {
  type: 'custom',
  fields: [
    {
      key: 'apiKey',
      label: 'API Key',
      type: 'password',
      required: true,
      helpText: 'Your ScrapingRabbit API key (starts with sr_live_). Create a free one at [scrapingrabbit.com/dashboard/keys](https://scrapingrabbit.com/dashboard/keys).',
    },
  ],
  // The balance endpoint is free, so testing the connection costs no credits.
  test: { url: `${API_BASE}/account/credits` },
  // Only the last 4 characters, so several connections can be told apart without showing the key.
  connectionLabel: (z, bundle) => `ScrapingRabbit key ending ${String(bundle.authData.apiKey || '').slice(-4)}`,
};

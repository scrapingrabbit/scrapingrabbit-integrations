// Optional live check (free): sends the credential's own test request to the real API with the key in
// SCRAPINGRABBIT_API_KEY. Prints only the HTTP status and whether a numeric balance came back, never the key.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ScrapingRabbitApi } = require('../dist/credentials/ScrapingRabbitApi.credentials.js');
const key = process.env.SCRAPINGRABBIT_API_KEY;
if (!key) {
	console.log('SKIP: SCRAPINGRABBIT_API_KEY is not set');
	process.exit(0);
}
const { request } = new ScrapingRabbitApi().test;
const response = await fetch(request.baseURL + request.url, { headers: { 'x-api-key': key } });
const body = await response.json().catch(() => ({}));
const ok = response.ok && Number.isInteger(body?.data?.credits);
console.log(`live smoke: HTTP ${response.status}, numeric balance: ${ok}`);
process.exit(ok ? 0 : 1);

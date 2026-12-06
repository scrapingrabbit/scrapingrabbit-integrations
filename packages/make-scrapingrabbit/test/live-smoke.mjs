// Optional live check (free): sends the connection's own test request (URL and header template from
// app/connection/communication.json) with SCRAPINGRABBIT_API_KEY. Prints only the status, never the key.
import { readFileSync } from 'node:fs';

const key = process.env.SCRAPINGRABBIT_API_KEY;
if (!key) {
	console.log('SKIP: SCRAPINGRABBIT_API_KEY is not set');
	process.exit(0);
}
const comm = JSON.parse(readFileSync(new URL('../app/connection/communication.json', import.meta.url), 'utf8'));
const headers = Object.fromEntries(Object.entries(comm.headers).map(([k, v]) => [k, v.replace('{{parameters.apiKey}}', key)]));
const response = await fetch(comm.url, { method: comm.method, headers });
const body = await response.json().catch(() => ({}));
const valid = response.status === 200 && body.success === true;
console.log(`live smoke: HTTP ${response.status}, connection valid: ${valid}`);
process.exit(valid ? 0 : 1);

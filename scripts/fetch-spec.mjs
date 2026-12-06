// Run: node scripts/fetch-spec.mjs
//
// Saves the live OpenAPI file to spec/openapi.json. Every package's generator reads this snapshot (or the URL/path in
// SCRAPINGRABBIT_SPEC), so all connectors list exactly the endpoints the API serves. Commit the snapshot with the
// regenerated files so a diff shows what changed upstream.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SPEC_URL = process.env.SCRAPINGRABBIT_SPEC_URL ?? "https://scrapingrabbit.com/openapi.json";
const response = await fetch(SPEC_URL, { signal: AbortSignal.timeout(30_000) });
if (!response.ok) throw new Error(`Could not read ${SPEC_URL}: HTTP ${response.status}`);
const spec = await response.json();
if (!spec.paths || !spec.openapi) throw new Error(`${SPEC_URL} is not an OpenAPI document`);
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "spec", "openapi.json");
writeFileSync(out, JSON.stringify(spec, null, 2) + "\n");
console.log(`Saved ${Object.keys(spec.paths).length} paths to ${out}`);

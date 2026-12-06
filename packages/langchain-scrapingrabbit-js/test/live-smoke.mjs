// Optional live check (free): calls GET /v1/account/credits with the key in SCRAPINGRABBIT_API_KEY.
// Prints only whether a numeric balance came back, never the key.
import { ScrapingRabbitClient } from "../dist/index.js";

if (!process.env.SCRAPINGRABBIT_API_KEY) {
  console.log("SKIP: SCRAPINGRABBIT_API_KEY is not set");
  process.exit(0);
}
try {
  const data = await new ScrapingRabbitClient().call("account_credits");
  const ok = Number.isInteger(data?.credits);
  console.log(`live smoke: numeric balance: ${ok}`);
  process.exit(ok ? 0 : 1);
} catch (error) {
  console.log(`live smoke failed: ${error.message}`);
  process.exit(1);
}

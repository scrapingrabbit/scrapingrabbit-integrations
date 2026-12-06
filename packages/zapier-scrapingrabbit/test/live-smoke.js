// Optional live check (free): runs the app's auth test against the real API with SCRAPINGRABBIT_API_KEY.
// Prints only whether a numeric balance came back, never the key.
const zapier = require('zapier-platform-core');
const App = require('../index');

const apiKey = process.env.SCRAPINGRABBIT_API_KEY;
if (!apiKey) {
  console.log('SKIP: SCRAPINGRABBIT_API_KEY is not set');
  process.exit(0);
}
zapier
  .createAppTester(App)(App.authentication.test, { authData: { apiKey } })
  .then((result) => {
    const ok = Number.isInteger(result && result.data && result.data.credits);
    console.log(`live smoke: numeric balance: ${ok}`);
    process.exit(ok ? 0 : 1);
  })
  .catch((error) => {
    console.log(`live smoke failed: ${error.message}`);
    process.exit(1);
  });

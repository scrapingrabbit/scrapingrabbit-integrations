const authentication = require('./lib/authentication');
const { addApiKey, handleErrors } = require('./lib/api');
const { creates, searches } = require('./lib/operations');

module.exports = {
  version: require('./package.json').version,
  platformVersion: require('zapier-platform-core').version,
  authentication,
  // Send what the user typed as-is; the API cleans up handles and links itself.
  flags: { cleanInputData: false },
  beforeRequest: [addApiKey],
  afterResponse: [handleErrors],
  triggers: {},
  searches,
  creates,
};

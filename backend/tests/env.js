// Jest and browser bootstrap. Never load a developer's .env or inherit real providers.
const { assertIntegrationUrl } = require('./integrationDatabaseGuard');
const { configureIsolatedRuntime } = require('./isolatedRuntime');
const explicitTestUrl = process.env.TEST_DB_URL;
assertIntegrationUrl(explicitTestUrl);
configureIsolatedRuntime(process.env, {
  dbUrl: explicitTestUrl,
  apiOrigin: 'http://127.0.0.1:5107',
  webOrigin: 'http://127.0.0.1:5177',
  jwtSecret: process.env.JWT_SECRET || 'test-secret-at-least-32-characters-long!!',
});
// Keep the explicit shell target; app.js skips dotenv in NODE_ENV=test.
process.env.TEST_DB_URL = explicitTestUrl;

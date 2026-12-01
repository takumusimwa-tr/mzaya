'use strict';
// Offline only. Exact target guard; no database connection or credentials printed.
const fs = require('node:fs');
const path = require('node:path');
const { assertIntegrationUrl } = require('../tests/integrationDatabaseGuard');
const root = path.resolve(__dirname, '..');
const fixtures = ['tests/deliveryCompletionConcurrency.e2e.test.js', 'tests/deliveryProofApi.e2e.test.js', 'tests/providerOutcomeConcurrency.e2e.test.js', 'tests/setup.js'];
function inspect(env = process.env, exists = p => fs.existsSync(path.join(root, p))) {
  const findings = fixtures.map(file => ({ check: file, ok: Boolean(exists(file)) }));
  let valid = false;
  try { assertIntegrationUrl(env.TEST_DB_URL); valid = true; } catch { /* fail closed */ }
  findings.push({ check: 'TEST_DB_URL is exactly local mzaya_integration_test', ok: valid });
  findings.push({ check: 'NODE_ENV=test (set by guarded bootstrap)', ok: env.NODE_ENV === 'test' });
  return { findings, databaseKind: valid ? 'isolated-integration' : 'refused' };
}
function main() {
  const result = inspect();
  for (const item of result.findings) console.log(`${item.ok ? 'PASS' : 'REVIEW'} ${item.check}`);
  console.log(`Database target classification: ${result.databaseKind}`);
  console.log('OFFLINE ONLY: run delivery-integration-preflight.js to verify the actual connected database.');
  return result.findings.every(x => x.ok) ? 0 : 1;
}
if (require.main === module) process.exitCode = main();
module.exports = { inspect, main, fixtures };

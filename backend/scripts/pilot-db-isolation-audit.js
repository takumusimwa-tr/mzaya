'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const files = Object.freeze({ gate: 'scripts/pilot-transaction-gate.js', resetHelper: 'tests/setup.js', guard: 'tests/integrationDatabaseGuard.js', provider: 'tests/providerOutcomeConcurrency.e2e.test.js', finance: 'tests/checkout075r.finance.postgres.test.js' });
function inspect(read = relative => fs.readFileSync(path.join(root, relative), 'utf8')) {
  const s = Object.fromEntries(Object.entries(files).map(([key, relative]) => [key, read(relative)]));
  return [
    { name: 'Legacy database gate fails closed', passed: /Legacy database fixtures are quarantined/.test(s.gate) },
    { name: 'Exact integration database name required', passed: /url\.pathname\s*!==\s*['"]\/mzaya_integration_test['"]/.test(s.guard) },
    { name: 'Database reset verifies actual database name before sync', passed: /SELECT current_database\(\)/.test(s.resetHelper) && /rows\[0\]\?\.name !== 'mzaya_integration_test'/.test(s.resetHelper) && s.resetHelper.indexOf('SELECT current_database()') < s.resetHelper.lastIndexOf('sequelize.sync({ force: true })') },
    { name: 'Provider suite calls resetDatabase', passed: /await\s+resetDatabase\s*\(/.test(s.provider) },
    { name: 'Legacy finance fixture is quarantined before DB import', passed: s.finance.includes("require('./legacyDatabaseFixtureGuard')") && s.finance.indexOf('legacyDatabaseFixtureGuard') < s.finance.indexOf('src/config/db') },
  ];
}
function main() {
  let results;
  try { results = inspect(); } catch { console.error('FAIL: cannot inspect fixture source'); return 1; }
  for (const item of results) console.log(`${item.passed ? 'PASS' : 'REVIEW'} ${item.name}`);
  console.log('OFFLINE ONLY: run delivery-integration-preflight.js before any guarded integration suite.');
  return results.every(item => item.passed) ? 0 : 1;
}
if (require.main === module) process.exitCode = main();
module.exports = { files, inspect, main };

'use strict';
// Batch 07.6G: offline preflight and guarded commands for isolated integration tests.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const targets = Object.freeze({
  claim: 'tests/checkout075m.claim.postgres.test.js',
  lifecycle: 'tests/checkout075q.lifecycle.postgres.test.js',
  deliveryFinance: 'tests/checkout075r.finance.postgres.test.js',
  providerConcurrency: 'tests/providerOutcomeConcurrency.e2e.test.js',
});
const required = [
  'src/services/order.service.js',
  'src/services/orderClaim.service.js',
  'src/services/providerOutcome.service.js',
  'scripts/migrate.js',
  ...Object.values(targets),
];
function inventory(exists = (relative) => fs.existsSync(path.join(root, relative))) {
  return required.map(relative => ({ relative, present: Boolean(exists(relative)) }));
}
function localDbGuard() {
  return 'Legacy database fixtures are quarantined; use delivery-integration-preflight.js and guarded integration suites';
}
function main(argv = process.argv.slice(2)) {
  const missing = inventory().filter(item => !item.present);
  for (const item of inventory()) console.log(`${item.present ? 'PRESENT' : 'MISSING'} ${item.relative}`);
  if (missing.length) { console.error('FAIL: required integration sources/tests are missing'); return 1; }
  if (!argv.includes('--db')) {
    console.log('PASS: offline inventory. No database connection or test execution.');
    console.log('Legacy DB fixture entrypoints are quarantined. Use the guarded integration suites.');
    return 0;
  }
  console.error(`REFUSED: ${localDbGuard()}`);
  return 1;
}
if (require.main === module) process.exitCode = main();
module.exports = { inventory, localDbGuard, main, targets };

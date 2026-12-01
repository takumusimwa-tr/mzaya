'use strict';
const { assertDemoUrl } = require('../tests/demoDatabaseGuard');
const { configureIsolatedRuntime } = require('../tests/isolatedRuntime');
const { planCatalog, seedCommercialCatalog } = require('../tests/commercialCatalog');
const { randomBytes } = require('node:crypto');
async function main() {
  const dbUrl = process.env.DEMO_DB_URL;
  assertDemoUrl(dbUrl);
  if (process.env.DEMO_SEED_CONFIRM !== 'SEED_EMPTY_MZAYA_DEMO') throw new Error('Explicit demo seed confirmation required');
  const profileName = process.env.DEMO_PROFILE || 'small';
  planCatalog(profileName);
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 12) throw new Error('DEMO_PASSWORD must contain at least 12 characters');
  const { Client } = require('pg');
  const client = new Client({ connectionString: dbUrl, ssl: false, connectionTimeoutMillis: 5000 });
  let sequelize;
  try {
    await client.connect();
    const { rows } = await client.query('SELECT current_database() AS name, pg_try_advisory_lock(72411928) AS locked');
    if (rows[0]?.name !== 'mzaya_demo' || !rows[0]?.locked) throw new Error('Unsafe or busy demo database');
    const existing = await client.query(`SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND c.relkind IN ('r','p','v','m','f','S') LIMIT 1`);
    if (existing.rowCount) throw new Error('Demo database is not empty; no reset or overwrite is permitted');
    configureIsolatedRuntime(process.env, { dbUrl, apiOrigin: 'http://127.0.0.1:5108', webOrigin: 'http://127.0.0.1:5178', jwtSecret: randomBytes(48).toString('hex') });
    require('../src/app'); // register the same active models as the API, without starting it
    ({ sequelize } = require('../src/config/db'));
    await sequelize.authenticate();
    const [connected] = await sequelize.query('SELECT current_database() AS name');
    if (connected[0]?.name !== 'mzaya_demo') throw new Error('Unsafe connected database');
    await sequelize.sync(); // create only in the verified empty disposable demo database
    const result = await seedCommercialCatalog({ sequelize, models: require('../src/models/associations'), AdCampaign: require('../src/models/adCampaignModel'), passwordHash: await require('bcrypt').hash(password, 10), profileName, assetBase: 'http://127.0.0.1:5178/tests/fixtures/catalog' });
    console.log('PASS: Synthetic catalog seeded into mzaya_demo. No real payments, orders, or ledger entries.');
    console.log(JSON.stringify({ counts: result.counts, accounts: result.accounts }, null, 2));
  } finally {
    if (sequelize) await sequelize.close();
    await client.end();
  }
}
main().catch(() => { console.error('STOP: Demo seed failed. Check empty local mzaya_demo, explicit confirmation, profile and password. No automatic cleanup/reset is performed.'); process.exitCode = 1; });

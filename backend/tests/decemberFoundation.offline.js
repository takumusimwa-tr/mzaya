'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assertDemoUrl } = require('./demoDatabaseGuard');
const { assertIntegrationUrl } = require('./integrationDatabaseGuard');
const { configureIsolatedRuntime } = require('./isolatedRuntime');
const { PROFILES, planCatalog } = require('./commercialCatalog');
const { localDbGuard } = require('../scripts/pilot-transaction-gate');
for (const profile of Object.keys(PROFILES)) {
  test(`deterministic ${profile} catalog distribution and valid prices`, () => {
    const plan = planCatalog(profile);
    assert.deepEqual(plan, planCatalog(profile));
    assert.equal(plan.vendors.length, PROFILES[profile].vendors);
    assert.equal(plan.products.length, PROFILES[profile].products);
    assert.ok(plan.products.every(p => p.price_usd > 0 && p.weight_kg >= 0 && p.vendorIndex < plan.vendors.length));
    assert.ok(plan.products.some(p => !p.is_available));
    assert.ok(plan.products.some(p => p.hasImage));
    assert.deepEqual(new Set(plan.vendors.map(v => v.category)), new Set(['food', 'grocery', 'materials']));
  });
}
test('rejects invalid catalog profiles', () => { for (const p of ['unknown', '__proto__', 'constructor', '', undefined]) assert.throws(() => planCatalog(p)); });
test('demo and integration targets are mutually exclusive and reject protected databases', () => {
  const base = 'postgresql://user:secret@localhost:5432/';
  assert.doesNotThrow(() => assertDemoUrl(base + 'mzaya_demo'));
  assert.doesNotThrow(() => assertIntegrationUrl(base + 'mzaya_integration_test'));
  assert.throws(() => assertDemoUrl(base + 'mzaya_integration_test'));
  assert.throws(() => assertIntegrationUrl(base + 'mzaya_demo'));
  for (const url of [base + 'mzaya', base + 'mzaya_test', base + 'mzaya_demo?sslmode=require', 'postgres://remote.example/mzaya_demo', '']) assert.throws(() => assertDemoUrl(url));
});
test('external credentials are blanked before importing application modules', () => {
  const env = { DB_URL: 'production', PAYNOW_INTEGRATION_ID: 'real', PAYNOW_INTEGRATION_KEY: 'real', CLOUDINARY_API_SECRET: 'real', REDIS_URL: 'real', ML_SERVICE_URL: 'real', NOTIFICATION_SMS_MODE: 'enabled' };
  configureIsolatedRuntime(env, { dbUrl: 'isolated', apiOrigin: 'api', webOrigin: 'web', jwtSecret: 'test' });
  assert.equal(env.NODE_ENV, 'test');
  assert.equal(env.DB_URL, 'isolated');
  for (const key of ['PAYNOW_INTEGRATION_ID','PAYNOW_INTEGRATION_KEY','CLOUDINARY_API_SECRET','REDIS_URL']) assert.equal(env[key], '');
  assert.equal(env.NOTIFICATION_SMS_MODE, 'disabled');
  assert.equal(env.ML_SERVICE_URL, 'http://127.0.0.1:1');
  assert.equal(env.ALLOW_MOCK_PAYMENTS, 'true');
});
test('legacy fixture gate never authorizes protected target', () => assert.match(localDbGuard(), /quarantined/));

const { paymentReplay } = require('../src/services/paymentInitiationReplay.service');
const replayIntent = { orderId: 'a', method: 'ecocash', phone: '0771234567', currency: 'USD' };
const replayAttempt = { id: 'attempt', order_id: 'a', method: 'ecocash', payment_phone: '0771234567', currency: 'USD', status: 'pending', provider_reference: 'ref', poll_url: 'mock' };
test('identical payment replay returns the existing attempt with masked phone', () => {
  const r = paymentReplay(replayAttempt, replayIntent, true);
  assert.equal(r.status, 200); assert.equal(r.body.attemptId, 'attempt'); assert.equal(r.body.sentTo, '0771***67');
});
test('cross-order and changed-intent keys reveal no payment identifiers', () => {
  for (const intent of [{...replayIntent, orderId:'b'}, {...replayIntent, method:'card'}, {...replayIntent, phone:'0770000000'}, {...replayIntent, currency:'ZIG'}]) {
    const r = paymentReplay(replayAttempt, intent, true); assert.equal(r.status,409); assert.deepEqual(Object.keys(r.body), ['error']);
  }
});
test('uncertain or failed reservations do not masquerade as successful initiation', () => {
  assert.equal(paymentReplay({...replayAttempt,poll_url:null}, replayIntent, true).status,409);
  assert.equal(paymentReplay({...replayAttempt,status:'failed'}, replayIntent, true).status,409);
  assert.equal(paymentReplay({...replayAttempt,status:'success'}, replayIntent, true).status,400);
});

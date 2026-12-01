const request = require('supertest');
const app = require('../src/app');
const { models, resetDatabase, makeCity, makeUser, makeOrder, tokenFor } = require('./setup');
const { PaymentAttempt } = models;
beforeAll(resetDatabase);
async function fixture() {
  const city = await makeCity();
  const customer = await makeUser('customer');
  const order = await makeOrder(customer, city);
  return { order, auth: { Authorization: `Bearer ${tokenFor(customer)}` } };
}
function pay(f, key, extra = {}) {
  return request(app).post(`/api/payments/${f.order.id}/pay`).set(f.auth).send({ payment_method: 'ecocash', payment_phone: '0771234567', currency: 'USD', idempotency_key: key, ...extra });
}
test('cross-order key reuse never exposes provider references or attempt identifiers', async () => {
  const a = await fixture(), b = await fixture();
  expect((await pay(a, 'cross-order-key')).status).toBe(200);
  const denied = await pay(b, 'cross-order-key');
  expect(denied.status).toBe(409);
  expect(Object.keys(denied.body)).toEqual(['error']);
  expect(await PaymentAttempt.count({ where: { order_id: b.order.id } })).toBe(0);
});
test('same key replays identical intent but rejects changed phone or method', async () => {
  const f = await fixture();
  const first = await pay(f, 'intent-key');
  const repeat = await pay(f, 'intent-key');
  expect(first.status).toBe(200);
  expect(repeat.status).toBe(200);
  expect(repeat.body.attemptId).toBe(first.body.attemptId);
  expect((await pay(f, 'intent-key', { payment_phone: '0771111111' })).status).toBe(409);
  expect((await pay(f, 'intent-key', { payment_method: 'card' })).status).toBe(409);
  expect(await PaymentAttempt.count({ where: { order_id: f.order.id } })).toBe(1);
});
test('two simultaneous distinct keys reserve only one attempt per order', async () => {
  const f = await fixture();
  const results = await Promise.all([pay(f, 'different-key-a'), pay(f, 'different-key-b')]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  expect(await PaymentAttempt.count({ where: { order_id: f.order.id } })).toBe(1);
});
test('pending reservation without provider URLs and historical failed attempts fail closed', async () => {
  for (const status of ['pending', 'failed']) {
    const f = await fixture();
    const key = `unresolved-${status}`;
    await PaymentAttempt.create({ order_id: f.order.id, idempotency_key: key, amount_usd: f.order.total_usd, currency: 'USD', method: 'ecocash', payment_phone: '0771234567', provider: 'paynow', status });
    expect((await pay(f, key)).status).toBe(409);
    expect((await pay(f, `${key}-new`)).status).toBe(409);
    expect(await PaymentAttempt.count({ where: { order_id: f.order.id } })).toBe(1);
  }
});
test('unsupported currency cannot create a mislabeled payment attempt', async () => {
  const f = await fixture();
  expect((await pay(f, 'unsupported-currency', { currency: 'ZiG' })).status).toBe(400);
  expect(await PaymentAttempt.count({ where: { order_id: f.order.id } })).toBe(0);
});

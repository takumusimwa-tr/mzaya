'use strict';
// No database or provider dependency: this is the public idempotency response contract.
function paymentReplay(attempt, intent, mock) {
  if (!attempt || attempt.order_id !== intent.orderId || attempt.method !== intent.method || (attempt.payment_phone || null) !== (intent.phone || null) || String(attempt.currency || 'USD').toUpperCase() !== intent.currency) {
    return { status: 409, body: { error: 'Payment request conflicts with an existing attempt' } };
  }
  if (attempt.status === 'success') return { status: 400, body: { error: 'Order already paid' } };
  if (attempt.status !== 'pending' || (!attempt.poll_url && !attempt.redirect_url)) {
    return { status: 409, body: { error: 'Payment attempt is awaiting reconciliation. Check the order before starting another payment.' } };
  }
  const phone = attempt.payment_phone;
  return { status: 200, body: { message: 'Payment already initiated', reference: attempt.provider_reference, redirectUrl: attempt.redirect_url, pollUrl: attempt.poll_url, status: 'pending', attemptId: attempt.id, sentTo: phone ? phone.slice(0, 4) + '***' + phone.slice(-2) : null, mock } };
}
module.exports = { paymentReplay };

'use strict';
function assertDemoUrl(raw) {
  let url;
  try { url = new URL(raw || ''); } catch { throw new Error('STOP: Explicit local DEMO_DB_URL required'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname !== '/mzaya_demo' || url.search || url.hash) {
    throw new Error('STOP: Only local mzaya_demo is permitted');
  }
  return url;
}
module.exports = { assertDemoUrl };

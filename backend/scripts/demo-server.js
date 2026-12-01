'use strict';
const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { assertDemoUrl } = require('../tests/demoDatabaseGuard');
const { configureIsolatedRuntime } = require('../tests/isolatedRuntime');
async function main() {
  const dbUrl = process.env.DEMO_DB_URL;
  assertDemoUrl(dbUrl);
  if (process.env.DEMO_SERVER_CONFIRM !== 'LOCAL_MOCK_MZAYA_DEMO') throw new Error('Explicit demo server confirmation required');
  const WEB = 'http://127.0.0.1:5178';
  const API = 'http://127.0.0.1:5108';
  configureIsolatedRuntime(process.env, { dbUrl, apiOrigin: API, webOrigin: WEB, jwtSecret: randomBytes(48).toString('hex') });
  const app = require('../src/app');
  const { sequelize } = require('../src/config/db');
  await sequelize.authenticate();
  const [rows] = await sequelize.query('SELECT current_database() AS name');
  if (rows[0]?.name !== 'mzaya_demo') throw new Error('Unsafe connected database');
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, API).pathname;
    // This is a local UI demonstration only. Do not accept uploads, callbacks or real payments.
    const allowedMethod = ['GET', 'HEAD', 'OPTIONS'].includes(req.method) || (req.method === 'POST' && ['/api/auth/login', '/api/orders/quote', '/api/promos/validate'].includes(pathname));
    if (!allowedMethod || (req.headers.origin && req.headers.origin !== WEB) || /^\/(?:__browser|uploads|api\/(?:uploads|attachments|payments|chat|order-chat))(?:\/|$)/i.test(pathname)) {
      res.writeHead(403); return res.end('Disabled in local demo');
    }
    return app(req, res);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(5108, '127.0.0.1', resolve); });
  console.log('LOCAL SYNTHETIC DEMO: http://127.0.0.1:5108 (no background jobs or payment/media endpoints)');
  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    await new Promise(resolve => server.close(resolve));
    await sequelize.close();
    process.exit(0);
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
main().catch(() => { console.error('STOP: Demo API startup failed. Check local mzaya_demo and explicit confirmation.'); process.exit(1); });

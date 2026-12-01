const path = require('path');

// Load .env — but NEVER override what's already set.
//
// index.js loads it first, so this is usually a no-op. It matters for tests:
// tests/setup.js points DB_URL at the TEST database, then requires this module.
// Without `override: false`, dotenv would quietly replace it with the DEV database
// URL from .env — and the suite would start dropping and recreating your real
// development tables. dotenv defaults to not overriding, but saying so explicitly
// is worth the one line, because getting it wrong destroys data.
if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env'), override: false });
}

// Validate configuration before anything else reads it. A misconfigured app
// should fail loudly at boot, not silently at 2am on the first request that
// happens to need the missing value.
// NOTE: env validation lives in index.js, not here. This module is imported by
// the tests, which set their own environment — running the production validator
// on import would kill the test process.

const express = require('express');
const cors    = require('cors');
const helmet  = require('helmet');
const { logger, requestLogger, attachLogger } = require('./utils/logger');
const { requestId } = require('./middleware/requestId.middleware');
const { isDeployed } = require('./config/runtimeEnv');
const { authLimiter, writeLimiter, apiLimiter } = require('./middleware/rateLimit.middleware');

const { sequelize }                  = require('./config/db');

require('./models/associations');

const authRoutes      = require('./routes/auth.routes');
const orderRoutes     = require('./routes/order.routes');
const deliveryProofRoutes = require('./routes/deliveryProof.routes');
const vendorRoutes    = require('./routes/vendor.routes');
const riderRoutes     = require('./routes/rider.routes');
const cityRoutes      = require('./routes/city.routes');
const paymentRoutes   = require('./routes/payment.routes');
const analyticsRoutes = require('./routes/analytics.routes');
const uploadRoutes    = require('./routes/upload.routes');
const favoriteRoutes  = require('./routes/favorite.routes');
const addressRoutes   = require('./routes/address.routes');
const vehicleRoutes   = require('./routes/vehicle.routes');
const geoRoutes       = require('./routes/geo.routes');
const promoRoutes     = require('./routes/promo.routes');
const adCampaignRoutes = require('./routes/adCampaign.routes');
const adAnalyticsRoutes = require('./routes/adAnalytics.routes');
const adTrendsRoutes = require('./routes/adTrends.routes');
const vendorStatsRoutes = require('./routes/vendorStats.routes');
const adminRoutes     = require('./routes/admin.routes');
const browseRoutes    = require('./routes/browse.routes');
const negotiationRoutes = require('./routes/negotiation.routes');
const chatRoutes      = require('./routes/chat.routes');
const notificationRoutes = require('./routes/notification.routes');
const orderChatRoutes = require('./routes/orderChat.routes');

// Finance event engine and operational-finance integrations.
const ledgerRoutes = require('./routes/ledger.routes');
const financeEventEngineRoutes = require('./routes/financeEventEngine.routes');
const financePostingRoutes = require('./routes/financePosting.routes');
const financeReplayRoutes = require('./routes/financeReplay.routes');
const financeDeliveryRoutes = require('./routes/financeDelivery.routes');
const financeDeadLetterRoutes = require('./routes/financeDeadLetter.routes');
const financeReliabilityRoutes = require('./routes/financeReliability.routes');
const paymentFinanceRoutes = require('./routes/paymentFinance.routes');
const orderFinanceRoutes = require('./routes/orderFinance.routes');
const vendorSettlementRoutes = require('./routes/vendorSettlement.routes');
const mzayaPayoutRoutes = require('./routes/mzayaPayout.routes');
const procurementFinanceRoutes = require('./routes/procurementFinance.routes');
const treasuryFinanceRoutes = require('./routes/treasuryFinance.routes');
const taxFinanceRoutes = require('./routes/taxFinance.routes');
const financeCutoverRoutes = require('./routes/financeCutover.routes');
const financeCrossDomainReconciliationRoutes =
  require('./routes/financeCrossDomainReconciliation.routes');


const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true })); // Paynow webhooks are form-encoded
// CORS. In development we allow anything (convenient). In production we allow
// only the origins listed in CLIENT_ORIGINS — an open CORS policy on a live API
// lets any site make authenticated requests on your users' behalf.
const allowedOrigins = (process.env.CLIENT_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// CORS.
//
// The previous version fell through to `cors({})` — which allows EVERY origin —
// whenever CLIENT_ORIGINS was empty in production. A config slip therefore
// silently opened the API to any website on the internet, able to make
// authenticated requests on a signed-in user's behalf. A missing allowlist must
// fail CLOSED, not open.
//
// validateEnv already refuses to boot production without CLIENT_ORIGINS, so this
// is the second line of defence — which is exactly where you want one.
if (isDeployed) {
  if (!allowedOrigins.length) {
    logger.error('cors_no_allowlist', { fatal: true });
    console.error('FATAL: CLIENT_ORIGINS is empty in a deployed environment. Refusing to run with open CORS.');
    process.exit(1);
  }
  app.use(cors({
    origin: (origin, cb) => {
      // Same-origin / server-to-server requests carry no Origin header.
      if (!origin) return cb(null, true);
      if (allowedOrigins.includes(origin)) return cb(null, true);
      logger.warn('cors_rejected', { origin });
      return cb(new Error('Not allowed by CORS'));
    },
    credentials: true,
  }));
} else {
  // Development: permissive, deliberately.
  app.use(cors());
}
// helmet with crossOriginResourcePolicy disabled so uploaded images load cross-origin (frontend on :5173)
app.use(helmet({ crossOriginResourcePolicy: false }));

// Trust the proxy in production (Render/Railway/Cloudflare sit in front of us).
// Without this, express-rate-limit sees every request as coming from the proxy's
// IP and would throttle all users as if they were one person.
if (isDeployed) app.set('trust proxy', 1);

// Trace every request end-to-end: an id on the way in, echoed on the way out,
// and stamped on every log line it produces.
app.use(requestId);
app.use(attachLogger);

// One structured log line per request.
app.use(requestLogger);

// Rate limiting. Without it, the login endpoint is brute-forceable at network
// speed.
//
// The strict limiter is scoped to CREDENTIAL endpoints only. It previously wrapped
// the whole auth router, which meant ten failed logins also locked a legitimate
// user out of GET /me — their own profile — and would have throttled any future
// refresh/logout endpoint too.
app.use('/api/auth/login',    authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api', apiLimiter);

// Serve uploaded images statically
app.use('/uploads', express.static(require('./controllers/imageUpload.controller').UPLOAD_DIR));

app.use('/api/auth',      authRoutes);
// Writes get a tighter budget than reads — order spam, offer spam, message spam.
app.use('/api/orders',    writeLimiter);
app.use('/api/uploads',   writeLimiter);
app.use('/api/orders',    negotiationRoutes);
// Order chat lives under /api/orders/:id/{messages,contacts}. The conversation
// chat API (GET /:conversationId) used to be mounted here too, AHEAD of the order
// routes — so it swallowed GET /api/orders/:id, /my, /vendor and /available,
// killing the whole order flow. It belongs at /api/chat, which is what useChat calls.
app.use('/api/orders',    orderChatRoutes);
app.use('/api/orders',    orderRoutes);
app.use('/api/delivery-proof', deliveryProofRoutes);
app.use('/api/chat',      chatRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/vendors',   vendorRoutes);
app.use('/api/riders',    riderRoutes);
app.use('/api/cities',    cityRoutes);
app.use('/api/payments',  paymentRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/uploads',   uploadRoutes);
app.use('/api/favorites', favoriteRoutes);
app.use('/api/addresses', addressRoutes);
app.use('/api/vehicles',  vehicleRoutes);
app.use('/api/geo',       geoRoutes);
app.use('/api/promos',    promoRoutes);
app.use('/api/ad-campaigns', adCampaignRoutes);
app.use('/api/ad-analytics', adAnalyticsRoutes);
app.use('/api/ad-trends', adTrendsRoutes);
app.use('/api/vendor-stats', vendorStatsRoutes);
app.use('/api/admin',     adminRoutes);
app.use('/api/browse',    browseRoutes);

// Finance — admin-only inside each route module.
app.use('/api/ledger', ledgerRoutes);
app.use('/api/finance-events', financeEventEngineRoutes);
app.use('/api/finance-posting', financePostingRoutes);
app.use('/api/finance-replay', financeReplayRoutes);
app.use('/api/finance-delivery', financeDeliveryRoutes);
app.use('/api/finance-dead-letters', financeDeadLetterRoutes);
app.use('/api/finance-reliability', financeReliabilityRoutes);
app.use('/api/payment-finance', paymentFinanceRoutes);
app.use('/api/order-finance', orderFinanceRoutes);
app.use('/api/vendor-settlements', vendorSettlementRoutes);
app.use('/api/mzaya-payouts', mzayaPayoutRoutes);
app.use('/api/procurement-finance', procurementFinanceRoutes);
app.use('/api/treasury-finance', treasuryFinanceRoutes);
app.use('/api/tax-finance', taxFinanceRoutes);
app.use('/api/finance-cutover', financeCutoverRoutes);
app.use(
  '/api/finance-cross-domain-reconciliation',
  financeCrossDomainReconciliationRoutes
);


// ─── Health checks ────────────────────────────────────────────────────────────
// Hosting platforms poll these to decide whether an instance is alive and
// whether it's safe to route traffic to it. Without them a deploy either has no
// health gate at all, or the platform marks a perfectly healthy box as failed.
//
//   /health — is the process up? (liveness — must be cheap, no dependencies)
//   /ready  — can it actually serve? (readiness — checks the database)
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', uptime: process.uptime() });
});

app.get('/ready', async (req, res) => {
  try {
    await sequelize.authenticate();
    return res.status(200).json({ status: 'ready', db: 'up' });
  } catch (err) {
    // Not ready — the platform should hold traffic back rather than send it here.
    return res.status(503).json({ status: 'not_ready', db: 'down' });
  }
});

app.get('/', (req, res) => {
  res.json({
    status:    'ok',
    message:   'Mzaya API running',
    version:   '1.0.0',
    endpoints: [
      '/api/auth', '/api/orders', '/api/vendors',
      '/api/riders', '/api/cities', '/api/payments',
      '/api/analytics', '/api/uploads', '/api/favorites',
      '/api/addresses', '/api/vehicles', '/api/geo', '/api/promos',
    ],
  });
});

// Unhandled errors. In production we log the detail but return a generic
// message — an error string can leak table names, file paths, and query shapes.
app.use((err, req, res, _next) => {
  logger.error('unhandled_error', {
    reqId:   req.id,
    message: err.message,
    stack:   err.stack,
    path:    req.originalUrl,
    method:  req.method,
    userId:  req.user?.id,
  });

  // A rejected CORS origin is a 403, not a 500.
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  const isProd = isDeployed;
  res.status(500).json({
    error: isProd ? 'Internal server error' : (err.message || 'Internal server error'),
    // Give the customer something to quote at support. Without it, "it broke
    // around 3pm" is all you get.
    requestId: req.id,
  });
});

// The app, without a server attached.
//
// index.js requires this and calls listen(). Tests require it and drive it with
// supertest — no port, no socket, no lifecycle. Previously index.js booted on
// require, which made it impossible to test the API at all: importing it started
// a real server on a real port.
module.exports = app;

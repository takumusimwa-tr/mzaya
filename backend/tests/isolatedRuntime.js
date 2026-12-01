'use strict';
const path = require('node:path');
const os = require('node:os');
// Environment configuration only. Call before importing the app or DB modules.
// Not an OS network sandbox. Never supply real provider credentials.
function configureIsolatedRuntime(env, { dbUrl, apiOrigin, webOrigin, jwtSecret }) {
  Object.assign(env, {
    NODE_ENV: 'test', DB_URL: dbUrl, DB_SSL: 'false', JWT_SECRET: jwtSecret,
    ALLOW_MOCK_PAYMENTS: 'true', PAYNOW_INTEGRATION_ID: '', PAYNOW_INTEGRATION_KEY: '',
    PAYNOW_WEBHOOK_VERIFICATION_MODE: '', GENERIC_WEBHOOK_SECRET: '',
    APP_URL: apiOrigin, CLIENT_URL: webOrigin, CLIENT_ORIGINS: webOrigin,
    REDIS_URL: '', ECOCASH_API_KEY: '', CLOUDINARY_CLOUD_NAME: '',
    CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '', MEDIA_STORAGE_DRIVER: 'local',
    MEDIA_BUCKET: '', LOCAL_UPLOAD_ROOT: path.join(os.tmpdir(), 'mzaya-isolated-media', String(process.pid), 'attachments'),
    CLASSIC_UPLOAD_ROOT: path.join(os.tmpdir(), 'mzaya-isolated-media', String(process.pid), 'images'), ML_SERVICE_URL: 'http://127.0.0.1:1',
    NOTIFICATION_EMAIL_MODE: 'disabled', NOTIFICATION_SMS_MODE: 'disabled',
    NOTIFICATION_PUSH_MODE: 'disabled', CHAT_PUSH_MODE: 'disabled',
    SETTLEMENT_PAYOUT_MODE: 'disabled', TREASURY_TRANSFER_MODE: 'disabled',
    FINANCE_FAILURE_INJECTION: '', FINANCE_FAILURE_POINT: '', LOG_LEVEL: 'error',
  });
}
module.exports = { configureIsolatedRuntime };

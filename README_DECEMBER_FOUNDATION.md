# Mzaya December foundation release — validation candidate

Baseline: `8c5965abbd0adcc700fcd08dd78d23080069af8b`, branch `feat/advertising-platform-20261114`. This is a patch, not a replacement repository. No database migrations are included or authorized. Do not deploy this candidate or start the normal API against protected databases. Keep `mzaya` and `mzaya_test` untouched. Run Jest and Playwright sequentially, never concurrently.

## 1. Apply safely on Windows

Extract this ZIP outside the repository. From the extracted folder:

```powershell
$repo = 'C:\Users\takum\Downloads\Projects\mzaya'
powershell -NoProfile -ExecutionPolicy Bypass -File .\Apply-MzayaFoundation.ps1 -RepoRoot $repo
```

The default is preflight only. It validates patch hashes and compares every affected local file with the baseline or a recognized prior responsive-test patch. Already-applied files are skipped. Any unexpected content stops the entire operation before any writes. Do not force a conflicting file; retain it and reconcile the diff. When preflight is clean:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Apply-MzayaFoundation.ps1 -RepoRoot $repo -Apply
```

The script backs up overwritten files outside the repository. It does not commit, push, change branches, install packages or operate on any database. It is not an atomic filesystem transaction; if a write fails, retain the backup and rerun preflight after reviewing the partial application. Stop editing the affected files while applying. The script has not been executed in Windows PowerShell in the author's environment.

## 2. Validate in a single local pass

Use the existing explicit `TEST_DB_URL` for **local `mzaya_integration_test` only**. If missing, set it in your shell using your own URL-encoded database password; do not edit `.env` or paste credentials into logs. Stop all normal API processes and ensure ports 5107/5177 are free. These commands are intentionally sequential. Stop at the first failing command.

```powershell
cd $repo\backend
node scripts/delivery-integration-guard-check.js
node scripts/pilot-db-isolation-audit.js
node scripts/audit-payment-delivery-contract.js
node --test tests/checkout075h.test.js tests/checkout075l.claim.contract.test.js tests/checkout075o.reliability.contract.test.js tests/checkout075p.lifecycle.contract.test.js tests/checkout075q1.proof.contract.test.js tests/decemberFoundation.offline.js
npm run lint
node scripts/delivery-integration-preflight.js
npx jest --runInBand --runTestsByPath tests/paymentInitiationSafety.e2e.test.js tests/payments.test.js tests/deliveryCompletionConcurrency.e2e.test.js tests/structuredCheckoutDelivery.e2e.test.js tests/pilotDbIsolation.audit.test.js tests/pilotLocalDbPreflight.audit.test.js tests/pilotTransactionGate.audit.test.js tests/paymentDeliveryContract.audit.test.js
```

The new backend safety suite contains five cases; this and all live DB tests are unexecuted in the patch authoring environment. Do not run quarantined legacy fixtures. Once targeted backend suites pass:

```powershell
cd ..\frontend
npm run lint
npm run build
node --test tests/deliveryProofPayload.test.js
npx playwright test --list
cd ..\backend
Get-NetTCPConnection -LocalPort 5107,5177 -State Listen -ErrorAction SilentlyContinue
node scripts/delivery-integration-preflight.js
cd ..\frontend
$env:MZAYA_BROWSER = 'chromium'
$env:BROWSER_TEST_RESET_CONFIRM = 'RESET_MZAYA_INTEGRATION_TEST'
try {
    npx playwright test --config=playwright.config.js
} finally {
    Remove-Item Env:BROWSER_TEST_RESET_CONFIRM -ErrorAction SilentlyContinue
    Remove-Item Env:MZAYA_BROWSER -ErrorAction SilentlyContinue
}
Get-NetTCPConnection -LocalPort 5107,5177 -State Listen -ErrorAction SilentlyContinue
Test-Path Env:BROWSER_TEST_RESET_CONFIRM
```

Expected: 18 discovered browser cases (14 previous local cases plus four commercial discovery cases). Expected port check no output, confirmation False. Capture all output; send the four new `commercial-discovery.png` screenshots. Do not stage reports or test-results. Once validated, inspect the Git diff and stage only manifest paths. No merge or deployment is authorized by this patch.

## 3. Optional separate catalog demo (only after stage 2)

Create a **new empty** PostgreSQL database named `mzaya_demo` using pgAdmin or your usual local administration tool. Never point the seed or server at an existing protected database. This database is not required for the automated tests. Set your own credentials and a separate synthetic account password in the shell (do not use a real customer password).

```powershell
cd $repo\backend
$env:DEMO_DB_URL = 'postgresql://postgres:YOUR_URL_ENCODED_PASSWORD@localhost:5432/mzaya_demo'
$env:DEMO_PROFILE = 'small'
$env:DEMO_PASSWORD = 'YOUR_SEPARATE_SYNTHETIC_PASSWORD'
$env:DEMO_SEED_CONFIRM = 'SEED_EMPTY_MZAYA_DEMO'
try { node scripts/seed-demo-city.js } finally {
    Remove-Item Env:DEMO_SEED_CONFIRM -ErrorAction SilentlyContinue
    Remove-Item Env:DEMO_PASSWORD -ErrorAction SilentlyContinue
}
```

Choose the password yourself; examples are placeholders. Save the printed synthetic login phone numbers locally. The seed checks the connected DB name, requires an empty database, and never calls force/alter. An advisory lock serializes cooperating seed processes only; do not connect competing DDL processes. If the seed fails, it may leave a partial schema; inspect it rather than running a reset. The profiles are small (20 customers, 18 vendors, 12 riders, 180 products), demo (1,000/100/150/5,000) and stress (10,000/1,000/1,500/50,000). Fictional catalog assets, approved synthetic campaigns, long names, unavailable items and paused vendors are included. No historical orders, payouts, refunds, or fabricated ledger records are generated. Those require validated lifecycle-generated scenarios. Schema derives from registered models, not a migration replay.

In backend terminal, with DEMO_DB_URL still set:

```powershell
$env:DEMO_SERVER_CONFIRM = 'LOCAL_MOCK_MZAYA_DEMO'
try { node scripts/demo-server.js } finally {
    Remove-Item Env:DEMO_SERVER_CONFIRM -ErrorAction SilentlyContinue
    Remove-Item Env:DEMO_DB_URL -ErrorAction SilentlyContinue
}
```

In a second terminal:

```powershell
cd $repo\frontend
node scripts/demo-frontend.mjs
```

Open http://127.0.0.1:5178 and log in with a synthetic account. This is a loopback catalog demo, not a transactional or production server. It restricts HTTP methods to reads and login; Socket.IO is not initialized, media/payment/chat endpoints are blocked, and no jobs are started. Other GET handlers may have side effects; isolation is environment-level, not a network sandbox. Do not expose ports or synthetic login fixtures to the internet or LAN. Stop both terminals with Ctrl+C. Physical phones require a dedicated HTTPS staging environment with proper access controls, not this loopback server.

## 4. Browser and accessibility follow-up

The configuration supports one browser engine per run. After Chromium passes, install Firefox and WebKit in the frontend with `npx playwright install firefox webkit`. Set `MZAYA_BROWSER` to `firefox` or `webkit` and run the guarded browser commands separately, with the same database safety preflight before each run. Do not run engines simultaneously. The four commercial tests include geometry, focus restoration, Escape and keyboard navigation assertions. Optional axe checks require the explicit installation of `@axe-core/playwright` (not included in the lockfile). Install and review the dependency before enabling `$env:MZAYA_A11Y = '1'`, run the commercial discovery spec, then remove the flag. Axe is not an accessibility certification. Safari on iPhone and Chrome on Samsung still require physical testing.

## 5. Payment containment and limitations

The API now rejects cross-order and changed-intent key replays, serializes payment reservation per order, and preserves uncertain reservations instead of assuming that a provider network error is proof of failure. A previous attempt, including a confirmed failed attempt, prevents a new payment key for that order. This deliberately conservative interim behavior prevents a blind second charge but also blocks legitimate retries pending implementation of a provider-authoritative reconciliation/retry workflow. Existing payment method support is retained; USD initiation only is enforced because the adapter currently uses USD order totals. This is not live payment certification. Do not enable live credentials, delete attempts, or create new orders merely to bypass an uncertain charge. Callback durability, provider references and refunds remain launch blockers.

## 6. Evidence and scope

Offline tests executed: 23 backend Node tests, 6 frontend Node tests, 10 database URL guard cases, 5 isolation source checks, 11 payment/delivery source checks. Original archive: 1,806 tracked files. Patched static inventory: 1,822 files before adding this guide; 1,461 JS-family files parsed, 2,674 relative import references resolved, 21 Python ASTs and workflow YAML parsed. No local PostgreSQL, dependency install, ESLint, Vite build, Jest integration, browser run, physical device test or live provider test was performed by the author. No GitHub branch or database was modified. The prior 14/14 browser result refers to the user's previous run, not this patch. See the separate repository audit for other launch blockers.

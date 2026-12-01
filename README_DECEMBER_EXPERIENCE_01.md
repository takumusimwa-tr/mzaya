# December Experience 01 — responsive shell and color consolidation

Apply after the December Foundation release, using the included conflict-checking installer. Stop both demo servers with Ctrl+C first. No database resets, migrations or changes to financial posting are needed.

- Removes the home wordmark; keeps the location and account/cart controls.
- Shared responsive route widths, wider storefront, tablet/desktop checkout summary, bounded cart dock, desktop item dialog, narrower vendor rail and stacked order detail on small screens.
- Consolidates legacy green colors and green/emerald Tailwind utilities to the approved emerald scale; warning/error colors remain independent. Prices on green buttons use an explicit inverse Money variant.
- Demo permits authenticated non-mutating order quote and promo validation only in addition to login. Actual orders/payments/uploads remain blocked. Demo UI disables order and errand submission. Promo controller awaits asynchronous catalog quote. Checkout requires a valid confirmed quote and does not display subtotal as final total on failure.
- Test count expected 21 (previous 18, plus 3 route layout cases). Existing tests remain mandatory; commercial test now asserts absence of wordmark.

Validation: backend lint, read-only integration preflight, targeted existing payment and delivery suites, frontend lint/build/test discovery, then sequential browser suite with existing explicit integration reset confirmation. Restart demo using existing DEMO_DB_URL and confirmation; do not seed again. Synthetic demo pricing is a preview, not evidence of live charges. Physical devices, actual accessibility, promo edge cases and richer role-specific workflows still require testing. No runtime tests executed in the patch-generation environment.

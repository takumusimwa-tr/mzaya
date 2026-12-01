import { test, expect } from '@playwright/test';
const API = 'http://127.0.0.1:5107';
const WEB = 'http://127.0.0.1:5177';
for (const width of [390, 768, 1440]) {
  test(`customer route widths remain responsive at ${width}px`, async ({ browser, request }) => {
    const response = await request.get(`${API}/__browser/fixtures`);
    expect(response.ok()).toBeTruthy();
    const { accounts, city, catalog } = (await response.json()).checkout;
    const context = await browser.newContext({ baseURL: WEB, viewport: { width, height: 900 }, serviceWorkers: 'block' });
    try {
      await context.route('**/*', route => [WEB, API].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
      const page = await context.newPage();
      await page.goto('/login');
      await page.locator('input[name="phone"]').fill(accounts.customer.phone);
      await page.locator('input[name="password"]').fill(accounts.customer.password);
      await page.getByRole('button', { name: 'Login', exact: true }).click();
      await expect(page).toHaveURL(/\/home$/);
      await page.getByRole('button', { name: 'Change delivery city' }).click();
      await page.getByRole('dialog', { name: 'Choose your city' }).getByRole('button', { name: city.name }).click();
      await page.goto(`/vendor/${catalog.branchId}`);
      const main = page.locator('main').first();
      await expect(page.getByRole('button', { name: `Add ${catalog.itemName} to cart`, exact: true })).toBeVisible();
      expect((await main.boundingBox()).width).toBeGreaterThanOrEqual(Math.min(width, 1280) - 20);
      await page.getByRole('button', { name: `Add ${catalog.itemName} to cart`, exact: true }).click();
      await page.getByRole('button', { name: /View cart/i }).click();
      await expect(page).toHaveURL(/\/cart$/);
      expect((await main.boundingBox()).width).toBeGreaterThanOrEqual(Math.min(width, 960) - 20);
      await page.getByRole('button', { name: /Go to checkout/i }).click();
      await expect(page).toHaveURL(/\/checkout$/);
      await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
      expect((await main.boundingBox()).width).toBeGreaterThanOrEqual(Math.min(width, 960) - 20);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 2);
    } finally { await context.close(); }
  });
}

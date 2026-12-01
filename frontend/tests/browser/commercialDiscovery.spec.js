import { test, expect } from '@playwright/test';
import process from 'node:process';
const API = 'http://127.0.0.1:5107';
const WEB = 'http://127.0.0.1:5177';
async function expectContained(container, element) {
  const parent = await container.boundingBox();
  const child = await element.boundingBox();
  expect(parent).not.toBeNull();
  expect(child).not.toBeNull();
  expect(child.x).toBeGreaterThanOrEqual(parent.x - 2);
  expect(child.x + child.width).toBeLessThanOrEqual(parent.x + parent.width + 2);
  expect(child.y).toBeGreaterThanOrEqual(parent.y - 2);
  expect(child.y + child.height).toBeLessThanOrEqual(parent.y + parent.height + 2);
}
for (const width of [320, 390, 768, 1440]) {
  test(`commercial discovery has contained controls and populated catalog at ${width}px`, async ({ browser, request }, testInfo) => {
    const response = await request.get(`${API}/__browser/fixtures`);
    expect(response.ok()).toBeTruthy();
    const { accounts, city, counts } = (await response.json()).commercial;
    expect(counts).toMatchObject({ vendors: 18, products: 180 });
    const context = await browser.newContext({ baseURL: WEB, viewport: { width, height: 844 }, hasTouch: width <= 768, serviceWorkers: 'block' });
    try {
      await context.route('**/*', route => [WEB, API].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
      const page = await context.newPage();
      await page.goto('/login');
      await page.locator('input[name="phone"]').fill(accounts.customer.phone);
      await page.locator('input[name="password"]').fill(accounts.customer.password);
      await page.getByRole('button', { name: 'Login', exact: true }).click();
      await expect(page).toHaveURL(/\/home$/);
      const cityButton = page.getByRole('button', { name: 'Change delivery city' });
      await cityButton.click();
      const dialog = page.getByRole('dialog', { name: 'Choose your city' });
      await expect(dialog.getByRole('button', { name: 'Close city selection' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(cityButton).toBeFocused();
      await cityButton.click();
      await dialog.getByRole('button', { name: city.name }).click();
      const header = page.getByTestId('discovery-header');
      await expect(header.getByRole('img', { name: 'Mzaya' })).toHaveCount(0);
      const controls = [cityButton, header.getByRole('button', { name: 'Account' }), header.getByRole('button', { name: /Cart,/ })];
      for (const control of controls) {
        await expect(control).toBeVisible();
        await expectContained(header, control);
      }
      const boxes = await Promise.all(controls.map(control => control.boundingBox()));
      for (let i = 1; i < boxes.length; i++) expect(boxes[i].x).toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width - 2);
      for (const button of controls) expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(42);
      const promotion = page.getByRole('region', { name: 'Featured promotions' });
      await expect(promotion.getByText('Sponsored', { exact: true })).toBeVisible();
      await promotion.getByRole('button', { name: 'Pause promotions' }).click();
      const content = page.getByTestId('promotion-content');
      const image = content.locator('img');
      await expect(image).toBeVisible();
      await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
      await expectContained(content, image);
      expect(await image.evaluate(img => getComputedStyle(img).objectFit)).toBe('contain');
      const originalTitle = await content.getByRole('heading').textContent();
      const next = promotion.getByRole('button', { name: 'Next promotion' });
      await next.focus();
      await expect(next).toBeFocused();
      await next.press('Enter');
      await expect(content.getByRole('heading')).not.toHaveText(originalTitle);
      await expect(content).toHaveClass(/mzaya-promotion-next/);
      await promotion.getByRole('button', { name: 'Previous promotion' }).click();
      await expect(content.getByRole('heading')).toHaveText(originalTitle);
      await expect(content).toHaveClass(/mzaya-promotion-previous/);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect.poll(() => content.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const products = page.getByRole('region', { name: 'Popular dishes near you' });
      await expect(products.getByRole('button')).toHaveCount(6);
      const vendors = page.getByRole('region', { name: 'All restaurants' });
      await expect(vendors.getByRole('article')).toHaveCount(6);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 2);
      await page.screenshot({ path: testInfo.outputPath('commercial-discovery.png'), fullPage: true, animations: 'disabled' });
      if (process.env.MZAYA_A11Y === '1') {
        // Optional, explicitly installed by the operator; normal tests do not require it.
        const { default: AxeBuilder } = await import('@axe-core/playwright');
        const result = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
        await testInfo.attach('accessibility-findings', { body: JSON.stringify(result.violations.map(v => ({ id: v.id, impact: v.impact, targets: v.nodes.map(n => n.target) })), null, 2), contentType: 'application/json' });
        expect(result.violations).toEqual([]);
      }
      // Search must query actual catalog data across categories, not display stale popular terms.
      await page.getByRole('button', { name: 'Search dishes or restaurants' }).click();
      const search = page.getByRole('dialog', { name: 'Search' });
      const input = search.getByRole('textbox', { name: 'Search catalog' });
      await input.fill('milk');
      const matching = search.getByRole('region', { name: 'Matching suggestions' });
      await expect(matching.getByRole('button', { name: /Long-life whole milk 1 L/ }).first()).toBeVisible();
      await expect(search.getByText('Popular right now')).toHaveCount(0);
      await input.fill('zz-no-matching-product-zz');
      await expect(search.getByRole('status')).toHaveText('No matching suggestions. Try another item or store.');
      await expect(matching).toHaveCount(0);
      await input.fill('milk');
      await matching.getByRole('button', { name: /Long-life whole milk 1 L/ }).first().click();
      await expect(search).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Items', exact: true })).toBeVisible();
      await expect(page.getByText('Long-life whole milk 1 L', { exact: true }).first()).toBeVisible();
      await page.getByRole('navigation', { name: 'Categories' }).getByRole('button', { name: 'Food', exact: true }).click();
      // Category data comes from actual server fixtures, not mocked network responses.
      await page.getByRole('navigation', { name: 'Categories' }).getByRole('button', { name: 'Grocery', exact: true }).click();
      await expect(page.getByRole('region', { name: 'All stores' }).getByRole('article')).toHaveCount(6);
      await page.getByRole('navigation', { name: 'Categories' }).getByRole('button', { name: 'Hardware', exact: true }).click();
      await expect(page.getByRole('region', { name: 'All suppliers' }).getByRole('article')).toHaveCount(6);
      // The About page uses the approved horizontal artwork; discovery stays logo-free.
      await page.goto('/about');
      await expect(page.getByRole('heading', { name: 'One trusted platform for everyday commerce.' })).toBeVisible();
      const brand = page.getByTestId('about-brand');
      const lockup = brand.getByRole('img', { name: 'Mzaya', exact: true });
      await expect(lockup).toBeVisible();
      await expect.poll(() => lockup.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
      await expect(lockup).toHaveAttribute('src', /mzaya-lockup-horizontal-primary/);
      await expectContained(brand, lockup);
      await expect(page.getByText('Tumai Mzaya', { exact: true })).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 2);
      await page.screenshot({ path: testInfo.outputPath('about-mzaya.png'), fullPage: true, animations: 'disabled' });
    } finally { await context.close(); }
  });
}


test('promotion autoplay respects manual pause, focus, hover and reduced motion', async ({ browser, request }) => {
  const response = await request.get(`${API}/__browser/fixtures`);
  expect(response.ok()).toBeTruthy();
  const { accounts, city } = (await response.json()).commercial;
  const context = await browser.newContext({ baseURL: WEB, viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion: 'no-preference' });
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
    const promotion = page.getByRole('region', { name: 'Featured promotions' });
    const heading = page.getByTestId('promotion-content').getByRole('heading');
    const pause = promotion.getByRole('button', { name: 'Pause promotions' });
    const play = promotion.getByRole('button', { name: 'Play promotions' });
    await expect(pause).toBeVisible();
    await page.clock.install();
    const leave = async () => {
      await page.mouse.move(0, 0);
      await page.getByRole('button', { name: 'Change delivery city' }).focus();
    };
    await pause.click();
    await leave();
    const initial = await heading.textContent();
    await page.clock.runFor(6100);
    await expect(heading).toHaveText(initial);
    await play.click();
    await leave();
    await page.clock.runFor(6100);
    await expect(heading).not.toHaveText(initial);
    const current = await heading.textContent();
    await promotion.hover();
    await page.clock.runFor(6100);
    await expect(heading).toHaveText(current);
    await leave();
    await promotion.getByRole('button', { name: 'Next promotion' }).focus();
    await page.clock.runFor(6100);
    await expect(heading).toHaveText(current);
    await promotion.getByRole('button', { name: 'Next promotion' }).press('Enter');
    await expect(heading).not.toHaveText(current);
    const manual = await heading.textContent();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(promotion.getByRole('button', { name: 'Automatic rotation disabled by reduced motion' })).toBeDisabled();
    await leave();
    await page.clock.runFor(6100);
    await expect(heading).toHaveText(manual);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(pause).toBeEnabled();
    await page.clock.runFor(6100);
    await expect(heading).not.toHaveText(manual);
  } finally { await context.close(); }
});

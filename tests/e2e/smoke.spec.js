import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('home page loads and backend health is reachable', async ({ page, request }) => {
  const health = await request.get('http://127.0.0.1:4000/api/health');
  expect(health.ok()).toBeTruthy();
  await page.goto('/');
  await expect(page).toHaveTitle(/Krikbuzz Live/);
  await expect(page.locator('#root')).not.toBeEmpty();
});

test('home page does not show match-only mobile navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Match centre navigation' })).toHaveCount(0);
});

test('match deep link renders the match centre on a mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?page=match&match=demo');
  await expect(page).toHaveTitle(/Krikbuzz Live/);
  await expect(page.locator('#root')).not.toBeEmpty();
  await expect(page.getByRole('navigation', { name: 'Match centre navigation' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});


test('fan can sign in through the browser and see the authenticated state', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).click();

  const dialog = page.getByRole('dialog', { name: 'Sign in to Krikbuzz Live' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Email').fill('fan@e2e.krikbuzz.test');
  await dialog.getByLabel('Password').fill('e2e-fan-password-123');
  await dialog.locator('form').getByRole('button', { name: 'Log in' }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText('Rohit Fan')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
});

test('sign-in dialog has labelled controls and passes the accessibility scan', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sign in to Krikbuzz Live' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Email')).toBeVisible();
  await expect(dialog.getByLabel('Password')).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const blocking = results.violations.filter((violation) =>
    ['critical', 'serious'].includes(violation.impact)
  );
  expect(blocking, blocking.map((item) => `${item.id}: ${item.help} (${item.nodes.length} nodes)`).join('\n')).toEqual([]);
});

test('home page accessibility scan reports no critical or serious WCAG 2A/2AA violations', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.locator('#root')).not.toBeEmpty();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  await testInfo.attach('axe-accessibility-results', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
  const blocking = results.violations.filter((violation) => ['critical', 'serious'].includes(violation.impact));
  expect(blocking, blocking.map((item) => `${item.id}: ${item.help} (${item.nodes.length} nodes)`).join('\n')).toEqual([]);
});


test('theme toggle switches between light and dark and persists after reload', async ({ page }) => {
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Switch to light mode' });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('button', { name: 'Switch to dark mode' })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('match centre has no critical or serious WCAG violations in light theme', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Switch to light mode' });
  await toggle.click();
  await page.goto('/?page=match&match=demo');
  await expect(page.getByRole('navigation', { name: 'Match centre navigation' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Fantasy XI builder' })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Player comparison' })).toHaveCount(1);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  await testInfo.attach('axe-match-centre-light', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
  const blocking = results.violations.filter((violation) => ['critical', 'serious'].includes(violation.impact));
  expect(blocking, blocking.map((item) => `${item.id}: ${item.help} (${item.nodes.length} nodes)`).join('\\n')).toEqual([]);
});

test('match centre remains within common phone and tablet viewport widths', async ({ page }) => {
  await page.goto('/?page=match&match=demo');
  for (const width of [320, 360, 390, 430, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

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


test('dark theme is enforced and remains dark after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
  await expect(page.getByRole('button', { name: /switch to (light|dark) mode/i })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('match centre has no critical or serious WCAG violations in dark theme', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?page=match&match=demo');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('navigation', { name: 'Match centre navigation' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Fantasy XI builder' })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Player comparison' })).toHaveCount(1);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  await testInfo.attach('axe-match-centre-dark', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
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


async function openSignIn(page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function signInAsDemoFan(page) {
  const dialog = await openSignIn(page);
  await dialog.getByRole('button', { name: 'Continue as Demo Fan' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
}

async function openFanChat(page) {
  await page.goto('/?page=home');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Match centre' }).click();
  await expect(page.getByRole('heading', { name: 'Fantasy XI builder' })).toBeVisible();
  await page.getByRole('tab', { name: 'Chat' }).click();
  await expect(page.getByRole('log', { name: 'Fan chat messages' })).toBeVisible();
}

test('fan can create an account through the browser signup flow', async ({ page }, testInfo) => {
  const dialog = await openSignIn(page);
  await dialog.getByRole('button', { name: 'Sign up' }).click();
  await dialog.getByLabel('Display Name').fill('Browser Signup Fan');
  await dialog.getByLabel('Email').fill(`signup-${Date.now()}-${testInfo.workerIndex}@e2e.krikbuzz.test`);
  await dialog.getByLabel('Password').fill('browser-signup-password-123');
  await dialog.getByRole('button', { name: 'Create account' }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText('Browser Signup Fan')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
});

test('Demo Fan button authenticates the browser and restores the session after reload', async ({ page }) => {
  await signInAsDemoFan(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
});

test('signed-in fan can send chat and retrieve the message after a reload', async ({ page }) => {
  await signInAsDemoFan(page);
  await openFanChat(page);

  const message = `Browser chat check ${Date.now()}`;
  await page.getByRole('textbox', { name: 'Chat message' }).fill(message);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('log', { name: 'Fan chat messages' })).toContainText(message);

  await page.reload();
  await page.getByRole('tab', { name: 'Chat' }).click();
  await expect(page.getByRole('log', { name: 'Fan chat messages' })).toContainText(message);
});

test('chat message is delivered live to a second signed-in browser', async ({ browser }) => {
  const firstContext = await browser.newContext();
  const secondContext = await browser.newContext();
  const firstPage = await firstContext.newPage();
  const secondPage = await secondContext.newPage();

  try {
    await signInAsDemoFan(firstPage);
    await signInAsDemoFan(secondPage);
    await openFanChat(firstPage);
    await openFanChat(secondPage);

    const message = `Realtime browser chat ${Date.now()}`;
    await firstPage.getByRole('textbox', { name: 'Chat message' }).fill(message);
    await firstPage.getByRole('button', { name: 'Send message' }).click();

    await expect(firstPage.getByRole('log', { name: 'Fan chat messages' })).toContainText(message);
    await expect(secondPage.getByRole('log', { name: 'Fan chat messages' })).toContainText(message, { timeout: 10_000 });
  } finally {
    await firstContext.close();
    await secondContext.close();
  }
});


test('invalid credentials keep the sign-in dialog open with a useful error', async ({ page }) => {
  const dialog = await openSignIn(page);
  await dialog.getByLabel('Email').fill('missing-user@e2e.krikbuzz.test');
  await dialog.getByLabel('Password').fill('incorrect-password-123');
  await dialog.locator('form').getByRole('button', { name: 'Log in' }).click();

  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByRole('alert')).not.toBeEmpty();
});

test('logout clears the authenticated browser session across reloads', async ({ page }) => {
  await signInAsDemoFan(page);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log out' })).toHaveCount(0);
});

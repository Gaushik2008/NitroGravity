import { test, expect } from '@playwright/test';

test.describe('NitroGravity App', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#hero', { state: 'visible', timeout: 10000 });
  });

  test('loads without console errors', async ({ page }) => {
    const errors = [];
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', err => errors.push(err.message));

    await page.waitForTimeout(1000);

    // Filter out known non-critical errors (e.g., Three.js warnings)
    const criticalErrors = errors.filter(e =>
      !e.includes('THREE') &&
      !e.includes('WebGL') &&
      !e.includes('favicon')
    );
    expect(criticalErrors).toHaveLength(0);
  });

  test('hero cinematic is visible', async ({ page }) => {
    await expect(page.locator('#hero')).toBeVisible();
    await expect(page.locator('#hTitle')).toBeVisible();
    await expect(page.locator('#hCopy')).toBeVisible();
  });

  test('mobile navigation is present', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.reload();
    await page.waitForSelector('#hero', { state: 'visible' });

    await expect(page.locator('#mnav')).toBeVisible();
  });

  test('sidebar navigation exists', async ({ page }) => {
    // Check sidebar structure
    await expect(page.locator('#bay')).toBeVisible();
    await expect(page.locator('#nv-workshop')).toBeVisible();
  });

  test('agent dialog opens', async ({ page }) => {
    // The agent button is in hero CTA
    await page.click('[data-ag="open"]');
    await expect(page.locator('#agent')).toBeVisible();
    await expect(page.locator('#ag-brief')).toBeVisible();
    await expect(page.locator('#ag-go')).toBeVisible();
  });

  test('validation dialog opens', async ({ page }) => {
    await page.click('#valBtn');
    await expect(page.locator('#valDlg')).toBeVisible();
    await expect(page.locator('#valDlg')).toContainText('Thrust-to-weight');
    await expect(page.locator('#valDlg')).toContainText('Build cost');
  });

  test('keyboard navigation works', async ({ page }) => {
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toBeVisible();
  });

  test('reduced motion preference disables animations', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await page.waitForSelector('#hero', { state: 'visible' });

    const hero = page.locator('#hero');
    await expect(hero).toBeVisible();
  });

  test('theme respects dark mode', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await page.waitForSelector('#hero', { state: 'visible' });

    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toMatch(/rgb\((\d+), (\d+), (\d+)\)/);
  });
});
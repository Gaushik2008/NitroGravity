import { test, expect } from '@playwright/test';

test.describe('3D Workshop', () => {
  test.beforeEach(async ({ page }) => {
    // Use mobile viewport so #mnav is visible
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    // Navigate to workshop via mobile nav
    await page.waitForSelector('#mnav', { state: 'visible', timeout: 10000 });
    await page.click('#mnav [data-view="workshop"]');
    await page.waitForSelector('#ws-canvas', { state: 'visible', timeout: 15000 });
  });

  test('canvas renders rocket model', async ({ page }) => {
    const canvas = page.locator('#ws-canvas');
    await expect(canvas).toBeVisible();

    // Canvas should have content (not blank)
    const hasContent = await page.evaluate(() => {
      const c = document.getElementById('ws-canvas');
      const ctx = c.getContext('2d');
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      // Check if any pixel is non-transparent
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 0) return true;
      }
      return false;
    });
    expect(hasContent).toBe(true);
  });

  test('part palette adds parts to rocket', async ({ page }) => {
    // Click a part in the palette
    await page.click('[data-part="booster-side"]');
    await page.waitForTimeout(500);

    // Rocket should update
    const parts = await page.evaluate(() => window.__ws?.state?.rocket?.parts?.length || 0);
    expect(parts).toBeGreaterThan(0);
  });

  test('material selector changes appearance', async ({ page }) => {
    await page.selectOption('#ws-material', 'ti-standard');
    await page.waitForTimeout(500);

    const material = await page.evaluate(() => window.__ws?.state?.rocket?.material);
    expect(material).toBe('ti-standard');
  });

  test('undo/redo works', async ({ page }) => {
    // Add a part
    await page.click('[data-part="booster-side"]');
    await page.waitForTimeout(300);

    // Undo
    await page.click('#ws-undo');
    await page.waitForTimeout(300);

    const partsAfterUndo = await page.evaluate(() => window.__ws?.state?.rocket?.parts?.length || 0);
    expect(partsAfterUndo).toBe(0);

    // Redo
    await page.click('#ws-redo');
    await page.waitForTimeout(300);

    const partsAfterRedo = await page.evaluate(() => window.__ws?.state?.rocket?.parts?.length || 0);
    expect(partsAfterRedo).toBe(1);
  });

  test('fly button transitions to flight view', async ({ page }) => {
    // Build a simple rocket
    await page.click('[data-part="camera"]');
    await page.click('[data-part="solar-wing"]');
    await page.click('[data-part="booster-side"]');
    await page.waitForTimeout(500);

    // Click fly
    await page.click('#ws-fly');

    // Should transition to build view (flight is part of build)
    await page.waitForSelector('#gl', { state: 'visible', timeout: 5000 });
    await expect(page.locator('#launch')).toBeVisible();
  });

  test('save/load preserves design via localStorage', async ({ page }) => {
    await page.click('[data-part="booster-side"]');
    await page.waitForTimeout(300);

    // Save
    await page.click('#ws-save');
    await page.waitForTimeout(300);

    // Reload page
    await page.reload();
    await page.click('#hero');
    await page.click('[data-view="workshop"]');
    await page.waitForSelector('#ws-canvas', { state: 'visible', timeout: 10000 });

    // Design should persist via localStorage
    const parts = await page.evaluate(() => window.__ws?.state?.rocket?.parts?.length || 0);
    expect(parts).toBe(1);
  });

  test('validation shows warnings for invalid designs', async ({ page }) => {
    // Create invalid design (no engines)
    await page.click('[data-part="camera"]');
    await page.click('[data-part="solar-wing"]');
    await page.waitForTimeout(300);

    await page.click('#ws-validate');

    // Should show validation dialog with warnings
    await expect(page.locator('#ws-validation')).toBeVisible();
    await expect(page.locator('#ws-validation')).toContainText('TWR');
  });
});
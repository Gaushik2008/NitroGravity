import { test, expect } from '@playwright/test';

test.describe.configure({ retries: 1, workers: 1 });
test.describe('Flight Simulation E2E', () => {
  test.beforeEach(async ({ page }) => {
    // Use mobile viewport so #mnav (with Setup button) is visible
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    // Click Setup button to open mission setup panel
    await page.waitForSelector('[data-pk="open"]', { state: 'visible', timeout: 15000 });
    await page.click('[data-pk="open"]');
    // Complete mission setup wizard (4 steps: Mission, Limits, Materials, Plan)
    await page.waitForSelector('#pkNext', { state: 'visible', timeout: 10000 });
    for (let i = 0; i < 4; i++) {
      await page.click('#pkNext');
      await page.waitForTimeout(500); // allow renderPeek to complete
    }
    // Now in build view - wait for tabs and catalog
    await page.waitForSelector('#tabs', { state: 'visible', timeout: 15000 });
    await page.click('[data-tab="propulsion"]');
    await page.waitForSelector('#catalog', { state: 'visible', timeout: 10000 });
  });

  async function addValidDesign(page) {
    // Add parts from correct tabs (camera is fixed, al-standard is default material)
    await page.click('[data-tab="power"]');
    await page.click('[data-add="solar-wing"]');
    await page.click('[data-tab="propulsion"]');
    await page.click('[data-add="booster-side"]');
  }

  test('launch button is enabled for valid design', async ({ page }) => {
    await addValidDesign(page);

    await expect(page.locator('#launch')).toBeVisible();
    await expect(page.locator('#launch')).not.toBeDisabled();
  });

  test('gauges and telemetry panel are present', async ({ page }) => {
    await addValidDesign(page);

    await expect(page.locator('#gauges')).toBeVisible();
    // #tele is hidden in build mode, shown during countdown/flight
    await expect(page.locator('#tele')).toBeAttached();
  });

  test('pitch program selector changes trajectory type', async ({ page }) => {
    await addValidDesign(page);

    await page.selectOption('#pitchSel', 'vertical');
    await expect(page.locator('#pitchSel')).toHaveValue('vertical');

    await page.selectOption('#pitchSel', 'gentle');
    await expect(page.locator('#pitchSel')).toHaveValue('gentle');
  });

  test('speed control UI is present', async ({ page }) => {
    await addValidDesign(page);

    // #speedRow is hidden in build mode, shown during countdown/flight
    await expect(page.locator('#speedRow')).toBeAttached();
  });

  test('pause button exists and toggles during flight', async ({ page }) => {
    await addValidDesign(page);

    // Set speed to 60x for faster test
    await page.selectOption('#speedRow select', '60');
    await page.click('#launch');

    // Wait for simulation to start
    await page.waitForTimeout(500);

    // Pause button should exist in HUD
    await expect(page.locator('[data-pause]')).toBeVisible();

    // Click pause
    await page.click('[data-pause]');
    await expect(page.locator('[data-pause]')).toHaveAttribute('aria-pressed', 'true');

    // Click resume
    await page.click('[data-pause]');
    await expect(page.locator('[data-pause]')).toHaveAttribute('aria-pressed', 'false');
  });
});
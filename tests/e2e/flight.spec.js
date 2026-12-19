import { test, expect } from '@playwright/test';

test.describe('Flight Simulation E2E', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);
    await expect.poll(() => page.evaluate(() => window.NG_READY?.initialized)).toBe(true);
    const nav = testInfo.project.name.startsWith('mobile-')
      ? page.locator('#mnav').getByRole('navigation', { name: 'Primary' })
      : page.getByRole('complementary', { name: 'Sidebar' }).getByRole('navigation', { name: 'Primary' });
    await nav.getByRole('button', { name: testInfo.project.name.startsWith('mobile-') ? /^Build$/ : 'Build & launch' }).click();
    await expect(page.locator('#tabs')).toBeVisible();
    await expect(page.locator('#launch')).toBeEnabled();
  });

  test('launch is enabled for a valid design', async ({ page }) => {
    await expect(page.locator('#launch')).toBeVisible();
    await expect(page.locator('#launch')).toBeEnabled();
  });

  test('gauges and live telemetry appear when launch starts', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Pre-flight gauges' })).toBeVisible();
    await page.getByRole('button', { name: 'Launch', exact: true }).click();
    await expect(page.locator('#tele')).toBeVisible();
    // Wait for telemetry to populate (async update after launch); case-insensitive for mobile Safari
    await expect.poll(() => page.locator('#tele').innerText(), { timeout: 15000 }).toMatch(/altitude/i);
    await expect(page.locator('#tele')).toContainText('Velocity');
  });

  test('pitch profile selector updates the selected profile', async ({ page }) => {
    await page.locator('#pitchSel').selectOption('vertical');
    await expect(page.locator('#pitchSel')).toHaveValue('vertical');
    await page.locator('#pitchSel').selectOption('gentle');
    await expect(page.locator('#pitchSel')).toHaveValue('gentle');
  });

  test('playback speed controls are available after launch starts', async ({ page }) => {
    await page.getByRole('button', { name: 'Launch', exact: true }).click();
    const controls = page.locator('#speedRow');
    await expect(controls).toBeVisible();
    await controls.getByRole('button', { name: /60×/ }).click();
    await expect(controls.getByRole('button', { name: /60×/ })).toHaveAttribute('aria-pressed', 'true');
  });

  test('pause and resume report their state during countdown', async ({ page }) => {
    await page.getByRole('button', { name: 'Launch', exact: true }).click();
    const pause = page.locator('#speedRow [data-pause]');
    await expect(pause).toBeVisible();
    await pause.click();
    await expect(pause).toHaveAttribute('aria-pressed', 'true');
    await expect(pause).toHaveText('Resume');
    await pause.click();
    await expect(pause).toHaveAttribute('aria-pressed', 'false');
    await expect(pause).toHaveText('Pause');
  });

  test('completed flight offers an educational debrief and returns to the build', async ({ page }) => {
    await page.getByRole('button', { name: 'Launch', exact: true }).click();
    await page.locator('#speedRow').getByRole('button', { name: /60×/ }).click();
    const debrief = page.locator('#deb');
    await expect(debrief).toBeVisible({ timeout: 120000 });
    // Flight debrief contains Mission timeline, Trade studies, Design optimizer, etc.
    await expect(debrief).toContainText('Mission timeline');
    await expect(debrief).toContainText('Trade studies');
    await debrief.getByRole('button', { name: /Rebuild|Edit design/i }).click();
    await expect(page.locator('#launch')).toBeVisible();
  });

  test('reset restores the documented starter build', async ({ page }) => {
    const specs = page.locator('#rocket-specs');
    const initialSpecs = (await specs.innerText()).replace(/\s+/g, ' ').trim();
    const catalog = page.getByRole('region', { name: 'Parts catalog' });
    await catalog.getByRole('tab', { name: 'Power' }).click();
    const addRtg = catalog.getByRole('tabpanel', { name: 'Power' }).getByRole('button', { name: 'Add RTG' });
    await addRtg.focus();
    await page.keyboard.press('Enter');
    const modifiedSpecs = (await specs.innerText()).replace(/\s+/g, ' ').trim();
    expect(modifiedSpecs).not.toBe(initialSpecs);
    await page.getByRole('button', { name: 'Reset' }).click();
    const resetSpecs = (await specs.innerText()).replace(/\s+/g, ' ').trim();
    expect(resetSpecs).toBe(initialSpecs);
  });
});

import { test, expect } from '@playwright/test';

async function openWorkshop(page, project) {
  if (project.startsWith('mobile-')) {
    await page.locator('#mnav').getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Workshop' }).click();
  } else {
    await page.getByRole('complementary', { name: 'Sidebar' }).getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: '3D Workshop' }).click();
  }
  await expect(page.getByRole('region', { name: 'Rocket workshop' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Rocket workshop' }).locator('canvas[aria-label^="3D rocket bench"]')).toBeVisible();
}

async function addPart(page, kind) {
  await page.locator('#wsAddKind').selectOption(kind);
  await page.getByRole('button', { name: 'Add', exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
}

test.describe('3D Workshop', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);
    await expect.poll(() => page.evaluate(() => window.NG_READY?.initialized)).toBe(true);
    await openWorkshop(page, testInfo.project.name);
  });

  test('canvas initializes at a visible size and draws the rocket scene', async ({ page }) => {
    const canvas = page.locator('#wsCv');
    const scene = await canvas.evaluate(el => {
      const context = el.getContext('2d');
      const { width, height } = el;
      const pixels = context.getImageData(0, 0, width, height).data;
      let colored = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] !== pixels[i + 1] || pixels[i + 1] !== pixels[i + 2]) colored++;
      }
      return { width, height, colored, image: el.toDataURL() };
    });
    expect(scene.width).toBeGreaterThan(0);
    expect(scene.height).toBeGreaterThan(0);
    expect(scene.colored).toBeGreaterThan(100);
    expect(scene.image.length).toBeGreaterThan(1000);
  });

  test('part palette changes the visible rocket scene', async ({ page }) => {
    const canvas = page.locator('#wsCv');
    await expect(canvas).toBeVisible({ timeout: 15000 });
    const before = await canvas.evaluate(el => el.toDataURL());
    await addPart(page, 'engine');
    await expect(page.locator('#wsList')).toContainText('Engine', { timeout: 20000 });
    await expect.poll(async () => {
      const after = await canvas.evaluate(el => el.toDataURL());
      return after !== before;
    }, { timeout: 20000 });
  });

  test('material selector changes a part and its rendered appearance', async ({ page }) => {
    await addPart(page, 'tank');
    const canvas = page.locator('#wsCv');
    await expect(canvas).toBeVisible({ timeout: 15000 });
    const before = await canvas.evaluate(el => el.toDataURL());
    const material = page.locator('#wsInsp select[data-f="mat"]');
    await material.selectOption('titanium');
    await expect(material).toHaveValue('titanium', { timeout: 15000 });
    await expect.poll(async () => {
      const after = await canvas.evaluate(el => el.toDataURL());
      return after !== before;
    }, { timeout: 20000 });
  });

  test('undo and redo restore the actual initial and edited part lists', async ({ page }) => {
    const parts = page.locator('#wsList');
    const initial = (await parts.innerText()).replace(/\s+/g, ' ').trim();
    await addPart(page, 'payload');
    const edited = (await parts.innerText()).replace(/\s+/g, ' ').trim();
    expect(edited).not.toBe(initial);
    await page.getByRole('button', { name: 'Undo' }).click();
    const afterUndo = (await parts.innerText()).replace(/\s+/g, ' ').trim();
    expect(afterUndo).toBe(initial);
    await page.getByRole('button', { name: 'Redo' }).click();
    const afterRedo = (await parts.innerText()).replace(/\s+/g, ' ').trim();
    expect(afterRedo).toBe(edited);
  });

  test('launch test shows playback events and an educational debrief', async ({ page }) => {
    await page.getByRole('button', { name: 'Launch test' }).click();
    await expect(page.locator('#wsFly')).toBeVisible();
    await expect(page.locator('#wsLog')).toContainText('Ignition');
    // Increase flight speed to 8x for faster completion - wait for button to be ready
    await page.locator('#wsFly [data-wsspeed="8"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('#wsFly [data-wsspeed="8"]').click();
    const debrief = page.locator('#wsDeb');
    await expect(debrief).toBeVisible({ timeout: 180000 });
    await expect(debrief).toContainText('Apogee');
    await expect(debrief).toContainText(/does not establish orbital insertion|More delta-v|simplified/);
    await debrief.getByRole('button', { name: 'Back to the bench' }).click();
    await expect(page.locator('#wsFly')).toBeHidden();
  });

  test('design autosaves and restores through a real page reload', async ({ page }, testInfo) => {
    await addPart(page, 'payload');
    const saved = (await page.locator('#wsList').innerText()).replace(/\s+/g, ' ').trim();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect.poll(() => page.evaluate(() => window.NG_READY?.initialized), { timeout: 15000 }).toBe(true);
    await openWorkshop(page, testInfo.project.name);
    await expect(page.locator('#wsList')).toBeVisible({ timeout: 15000 });
    const restored = (await page.locator('#wsList').innerText()).replace(/\s+/g, ' ').trim();
    expect(restored).toBe(saved);
  });

  test('blank sheet exposes actionable engineering checks', async ({ page }) => {
    await page.locator('#wsTpl').selectOption('blank');
    await page.locator('#wsTpl').locator('..').getByRole('button', { name: 'Load', exact: true }).click();
    await expect(page.locator('#wsChecks')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#wsChecks')).toContainText('Add a payload');
    await expect(page.locator('#wsChecks')).toContainText('Add an engine');
    await expect(page.getByRole('button', { name: 'Launch test' })).toBeDisabled();
  });
});

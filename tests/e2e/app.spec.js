import { test, expect } from '@playwright/test';

const browserIssues = new WeakMap();
const mobile = name => name.startsWith('mobile-');

test.describe('NitroGravity App', () => {
  test.beforeEach(async ({ page }) => {
    const issues = [];
    browserIssues.set(page, issues);
    page.on('console', message => {
      if (message.type() === 'error') issues.push(`console: ${message.text()}`);
    });
    page.on('pageerror', error => issues.push(`pageerror: ${error.message}`));
    page.on('requestfailed', request => issues.push(`requestfailed: ${request.url()} (${request.failure()?.errorText})`));

    const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);
    expect(await response.allHeaders()).toMatchObject({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    });
    await expect.poll(() => page.evaluate(() => window.NG_READY?.initialized)).toBe(true);
    await expect(page.getByRole('region', { name: '3D launchpad viewport' })).toBeVisible();
  });

  test('initializes and supports a meaningful interaction', async ({ page }, testInfo) => {
    const stage = page.getByRole('region', { name: '3D launchpad viewport' });
    await expect(stage.getByRole('heading', { name: 'Earth' })).toBeVisible();
    const diagnostic = await page.evaluate(() => {
      const details = selector => {
        const node = document.querySelector(selector);
        const style = getComputedStyle(node);
        return { display: style.display, visibility: style.visibility, rect: node.getBoundingClientRect().toJSON() };
      };
      return { url: location.href, ready: window.NG_READY, hero: details('#hero'), title: details('#hTitle'), copy: details('#hCopy'), launchpad: details('#stage') };
    });
    await testInfo.attach('application-readiness.json', {
      body: Buffer.from(JSON.stringify({ ...diagnostic, browserIssues: browserIssues.get(page) }, null, 2)),
      contentType: 'application/json',
    });
    await page.getByRole('button', { name: '3D Workshop' }).first().click();
    await expect(page.getByRole('region', { name: 'Rocket workshop' })).toBeVisible();
  });

  test('loads without browser errors or failed requests', async ({ page }) => {
    expect(browserIssues.get(page)).toEqual([]);
  });

  test('launchpad presentation shows the current mission', async ({ page }) => {
    await expect(page.getByRole('region', { name: '3D launchpad viewport' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Earth' })).toBeVisible();
    await expect(page.locator('#hCopy')).toContainText('9.81 m/s²');
    await expect(page.locator('#hStrip')).toContainText('Surface gravity');
  });

  test('one-click demo starts locally when external requests are unavailable', async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    const response = await page.reload({ waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);
    await expect.poll(() => page.evaluate(() => window.NG_READY?.initialized)).toBe(true);
    await expect.poll(() => page.evaluate(() => window.THREE?.REVISION)).toBe('128');
    await page.getByRole('region', { name: '3D launchpad viewport' }).getByRole('button', { name: 'Try the 100 km demo' }).click();
    await expect(page.locator('#status')).toContainText('Countdown');
    await expect(page.locator('#tele')).toBeVisible();
    await expect(page.locator('#launch')).toBeHidden();
  });

  test('navigation matches the active browser layout', async ({ page }, testInfo) => {
    if (mobile(testInfo.project.name)) {
      const nav = page.locator('#mnav').getByRole('navigation', { name: 'Primary' });
      await expect(nav).toBeVisible();
      const setup = nav.getByRole('button', { name: 'Setup' });
      await setup.click();
      await expect(page.getByRole('dialog', { name: 'Mission setup' })).toBeVisible();
      await page.getByRole('button', { name: 'Close mission setup' }).click();
      await nav.getByRole('button', { name: 'Workshop' }).click();
      await expect(page.getByRole('region', { name: 'Rocket workshop' })).toBeVisible();
    } else {
      const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
      const nav = sidebar.getByRole('navigation', { name: 'Primary' });
      await expect(nav.getByRole('button', { name: '3D Workshop' })).toBeVisible();
      await expect(nav.getByRole('button', { name: 'Mission setup' })).toBeVisible();
      await expect(nav.getByRole('button', { name: 'Build & launch' })).toBeVisible();
      await nav.getByRole('button', { name: '3D Workshop' }).click();
      await expect(page.getByRole('region', { name: 'Rocket workshop' })).toBeVisible();
    }
  });

  test('mobile navigation is present on mobile projects', async ({ page }, testInfo) => {
    if (mobile(testInfo.project.name)) await expect(page.locator('#mnav')).toBeVisible();
    else await expect(page.locator('#mnav')).toBeHidden();
  });

  test('Agent Build opens and accepts a mission brief', async ({ page }) => {
    await page.getByRole('region', { name: '3D launchpad viewport' }).getByRole('button', { name: 'Agent Build' }).click();
    const dialog = page.getByRole('dialog', { name: 'Agent Build' });
    await expect(dialog).toBeVisible();
    const brief = dialog.getByLabel('Mission brief');
    await brief.fill('Build an offline educational demo');
    await expect(brief).toHaveValue('Build an offline educational demo');
    await expect(dialog.getByRole('button', { name: 'Run agent' })).toBeEnabled();
  });

  test('validation dialog shows checks and scrolls its first failure into view', async ({ page }, testInfo) => {
    await page.evaluate(() => {
      const actualReport = window.validationReport;
      window.validationReport = () => [...actualReport(), {
        name: 'Injected first-failure scroll check', expected: 0, actual: 1, tol: 0, pass: false,
      }];
    });
    const validation = testInfo.project.name.startsWith('mobile-')
      ? page.locator('#mnav').getByRole('button', { name: 'Validation' })
      : page.getByRole('complementary', { name: 'Sidebar' }).getByRole('button', { name: 'Validation' });
    await validation.click();
    const dialog = page.getByRole('dialog', { name: 'Engineering validation' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Thrust-to-weight');
    await expect(dialog).toContainText('Build cost');
    const firstFailure = dialog.getByRole('row', { name: /Injected first-failure scroll check/ });
    // Wait for dialog to scroll to first failure (mobile Safari may not auto-scroll immediately)
    await expect.poll(() => dialog.locator('.val-box').evaluate(el => el.scrollTop), { timeout: 15000 }).toBeGreaterThan(0);
    await expect.poll(() => firstFailure.isInViewport(), { timeout: 15000 }).toBe(true);
  });

  test('keyboard navigation moves focus with a visible indicator', async ({ page }) => {
    await page.keyboard.press('Tab');
    const focus = page.locator(':focus');
    await expect(focus).toBeVisible();
    await expect.poll(() => focus.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
  });

  test('reduced motion disables hero animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect.poll(() => page.evaluate(() => window.NG_READY?.initialized)).toBe(true);
    await expect.poll(() => page.locator('#hTitle .lt').first().evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  });

  test('application keeps its designed dark color scheme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect.poll(() => page.evaluate(() => window.NG_READY?.initialized)).toBe(true);
    const theme = await page.evaluate(() => ({
      scheme: getComputedStyle(document.documentElement).colorScheme,
      background: getComputedStyle(document.body).backgroundColor,
      text: getComputedStyle(document.body).color,
    }));
    expect(theme.scheme).toContain('dark');
    expect(theme.background).not.toBe(theme.text);
    expect(theme.background).toBe('rgb(4, 6, 11)');
  });
});

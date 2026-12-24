import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { enterDemoCouple, signUp, uniqueEmail } from './helpers';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const details = results.violations
    .map((violation) => {
      const nodes = violation.nodes.slice(0, 4).map((node) => node.target.join(' ')).join(' | ');
      return `${violation.id} (${violation.impact}): ${violation.help} -> ${nodes}`;
    })
    .join('\n');
  expect(results.violations, `${label}\n${details}`).toEqual([]);
}

async function expectNoPageOverflow(page: Page, label: string): Promise<void> {
  const sizes = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
  }));
  expect(sizes.documentWidth, `${label} overflows horizontally at this zoom`).toBeLessThanOrEqual(sizes.viewportWidth + 1);
}

test.describe('automated accessibility checks', () => {
  test('public pages have no axe violations', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Create my account' })).toBeVisible();
    await expectNoAxeViolations(page, 'Landing page');

    await page.getByRole('button', { name: 'Install app' }).click();
    const installDialog = page.getByRole('dialog', { name: 'Install SceneMate' });
    await expect(installDialog).toBeVisible();
    await expectNoAxeViolations(page, 'Install SceneMate dialog');
    await page.keyboard.press('Escape');

    const legalPages = [
      ['/terms', 'Terms of use'],
      ['/privacy', 'Privacy policy'],
      ['/storage', 'Cookies and storage'],
      ['/tmdb-attribution', 'TMDB attribution'],
      ['/contact', 'Contact'],
    ] as const;
    for (const [path, heading] of legalPages) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expectNoAxeViolations(page, `Legal page ${path}`);
    }
  });

  test('onboarding has no axe violations', async ({ page }) => {
    await signUp(page, 'Riley Access', uniqueEmail('axe-onboarding'));
    await expect(page.getByRole('heading', { name: /Which movies and shows stay with you/i })).toBeVisible();
    await expectNoAxeViolations(page, 'Onboarding step 1');
  });

  test('signed-in pages have no axe violations', async ({ page }) => {
    await enterDemoCouple(page);
    await expect(page.locator('main#main-content h1')).toBeVisible();
    await expectNoAxeViolations(page, 'Home');

    const routes: { path: string; heading: string | RegExp }[] = [
      { path: '/discover', heading: 'Find something worth staying up for.' },
      { path: '/watchlist', heading: 'Saved for later. One day soon.' },
      { path: '/history', heading: 'Every movie and show you have shared.' },
      { path: '/couple', heading: /Alex & Sam/ },
      { path: '/profile', heading: 'Alex' },
      { path: '/movie/tmdb-27205', heading: 'Inception' },
      { path: '/night/new', heading: 'Set the scene for tonight.' },
    ];
    for (const route of routes) {
      await page.goto(route.path);
      await expect(page.locator('main#main-content h1')).toHaveText(route.heading);
      await page.waitForLoadState('networkidle');
      await expectNoAxeViolations(page, `Route ${route.path}`);
    }
  });

  test('profile dialogs have no axe violations', async ({ page }) => {
    await enterDemoCouple(page);
    await page.goto('/profile');
    await expect(page.getByRole('button', { name: 'Privacy & data' })).toBeVisible();

    await page.getByRole('button', { name: 'Privacy & data' }).click();
    await expect(page.getByRole('dialog', { name: 'What SceneMate stores' })).toBeVisible();
    await expectNoAxeViolations(page, 'Privacy & data dialog');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Edit profile & preferences' }).first().click();
    await expect(page.getByRole('dialog', { name: 'Tune your taste' })).toBeVisible();
    await expectNoAxeViolations(page, 'Edit profile dialog');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Import from Letterboxd' }).click();
    await expect(page.getByRole('dialog', { name: 'Import your films' })).toBeVisible();
    await expectNoAxeViolations(page, 'Letterboxd import dialog');
    await page.keyboard.press('Escape');
  });

  test('pages reflow at 200% zoom without horizontal scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 450 });

    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Create my account' })).toBeVisible();
    await expectNoPageOverflow(page, 'Landing page');
    await expectNoAxeViolations(page, 'Landing page at 200% zoom');

    await page.goto('/storage');
    await expect(page.getByRole('heading', { level: 1, name: 'Cookies and storage' })).toBeVisible();
    await expectNoPageOverflow(page, 'Storage notice');
    await expect(page.locator('table').evaluate((table) => {
      const scroller = table.parentElement;
      return Boolean(scroller && getComputedStyle(scroller).overflowX === 'auto');
    })).resolves.toBe(true);

    await page.goto('/');
    await page.getByRole('button', { name: /Explore a demo couple/ }).click();
    await expect(page.locator('nav[aria-label="Mobile navigation"]')).toBeVisible();
    await expectNoPageOverflow(page, 'Home at 200% zoom');

    for (const path of ['/discover', '/profile', '/movie/tmdb-27205', '/night/new']) {
      await page.goto(path);
      await expect(page.locator('#main-content')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expectNoPageOverflow(page, `${path} at 200% zoom`);
    }

    await page.goto('/profile');
    for (const name of ['Edit preferences', 'Sign out']) {
      const button = page.getByRole('button', { name, exact: true });
      const buttonBox = await button.boundingBox();
      expect(buttonBox, `${name} is off screen at 200% zoom`).not.toBeNull();
      expect(buttonBox!.x).toBeGreaterThanOrEqual(0);
      expect(buttonBox!.x + buttonBox!.width).toBeLessThanOrEqual(640 + 1);
    }
    await page.getByRole('button', { name: 'Edit profile & preferences' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Tune your taste' });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(450 + 1);
    const navCovered = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Mobile navigation"]');
      if (!nav) return false;
      const rect = nav.getBoundingClientRect();
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return !top?.closest('nav[aria-label="Mobile navigation"]');
    });
    expect(navCovered, 'Mobile navigation is above the open dialog').toBe(true);
    const save = dialog.getByRole('button', { name: 'Save changes' });
    await save.scrollIntoViewIfNeeded();
    await expect(save).toBeVisible();
  });
});

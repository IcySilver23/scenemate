import { expect, type Page } from '@playwright/test';

export function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@example.com`;
}

export async function signUp(page: Page, name: string, email: string, password = 'test-password-123'): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Create my account' })).toBeVisible();
  await page.locator('#auth-name').fill(name);
  await page.locator('#auth-email').fill(email);
  await page.locator('#auth-password').fill(password);
  await page.getByRole('button', { name: 'Create my account' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

export async function finishOnboardingLater(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Finish later' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

export async function enterDemoCouple(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /Explore a demo couple/ }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

export async function signOut(page: Page): Promise<void> {
  await page.goto('/profile');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: 'Create my account' })).toBeVisible();
}

export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.locator('#auth-email').fill(email);
  await page.locator('#auth-password').fill(password);
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

export async function setDemoSessionUser(page: Page, userId: string): Promise<void> {
  // Local demo keeps one shared session key across tabs. Set it before a reload
  // so the reloaded page keeps the same demo user as the other test page.
  await page.evaluate((id) => { localStorage.setItem('scenemate.demo.session.v1', id); }, userId);
}

export async function swipeInterested(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: 'Interested', exact: true });
  await expect(button).toBeEnabled();
  const before = (await page.locator('main h2').allInnerTexts()).join('\n');
  await button.click();
  await expect.poll(async () => (await page.locator('main h2').allInnerTexts()).join('\n')).not.toBe(before);
  await expect(button).toBeEnabled();
}

export async function stubBrowserNotifications(page: Page, permission: NotificationPermission = 'granted'): Promise<void> {
  await page.addInitScript((initialPermission) => {
    const shown: { title: string; body: string; tag: string }[] = [];
    class FakeNotification {
      static permission = initialPermission;
      static requestPermission = async () => initialPermission;
      onclick: (() => void) | null = null;
      close() { /* no-op */ }
      constructor(title: string, options: NotificationOptions = {}) {
        shown.push({ title, body: options.body || '', tag: options.tag || '' });
      }
    }
    (window as unknown as { __shownNotifications: typeof shown }).__shownNotifications = shown;
    Object.defineProperty(window, 'Notification', { configurable: true, writable: true, value: FakeNotification });
  }, permission);
}

export async function shownBrowserNotifications(page: Page): Promise<{ title: string; body: string; tag: string }[]> {
  return page.evaluate(() => (window as unknown as { __shownNotifications?: { title: string; body: string; tag: string }[] }).__shownNotifications || []);
}

export async function dismissRevealCurtain(page: Page): Promise<void> {
  const skip = page.getByRole('button', { name: 'Skip intro' });
  const confirm = page.getByRole('button', { name: /Let.s watch it/ });
  await expect(skip.or(confirm).first()).toBeVisible();
  if (await skip.isVisible().catch(() => false)) {
    // The short intro can close by itself while a busy worker is about to click.
    await skip.click({ timeout: 2500 }).catch(() => undefined);
    // A slow worker can miss the first click while the intro is still on screen.
    if (await page.getByRole('dialog', { name: /Revealing tonight/ }).count()) {
      await skip.click({ force: true, timeout: 1000 }).catch(() => undefined);
    }
  }
  await expect(page.getByRole('dialog', { name: /Revealing tonight/ })).toHaveCount(0);
  await expect(confirm).toBeVisible();
}

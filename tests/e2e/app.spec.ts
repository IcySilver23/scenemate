import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  dismissRevealCurtain,
  enterDemoCouple,
  finishOnboardingLater,
  setDemoSessionUser,
  shownBrowserNotifications,
  signIn,
  signOut,
  signUp,
  stubBrowserNotifications,
  swipeInterested,
  uniqueEmail,
} from './helpers';
import { buildLetterboxdZip } from './letterboxdZip';

test.describe('SceneMate browser flows', () => {
  test('sign up and complete onboarding', async ({ page }) => {
    const email = uniqueEmail('signup');
    await signUp(page, 'Riley Signup', email);

    await expect(page.getByText(/Step 1 of 4/)).toBeVisible();
    await expect(page.getByRole('heading', { name: /Which movies and shows stay with you/i })).toBeVisible();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: /What are you drawn to/i })).toBeVisible();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: /How should a story feel/i })).toBeVisible();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: /The details that matter/i })).toBeVisible();
    await page.getByRole('button', { name: 'Finish my profile' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.goto('/profile');
    await expect(page.getByRole('heading', { level: 1, name: 'Riley Signup' })).toBeVisible();
    await expect(page.getByText(email, { exact: true })).toBeVisible();
  });

  test('shows a timeout error for a slow sign-in and signs in after Try again', async ({ page }) => {
    const email = uniqueEmail('slow-login');
    await signUp(page, 'Slow Login', email);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Finish my profile' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await signOut(page);

    const stubSlowSignIn = () => page.evaluate(() => {
      // Make the first password check hang. Also shorten only the 15-second auth
      // timeout so the browser test does not need to wait in real time.
      const realSetTimeout = window.setTimeout.bind(window);
      window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) =>
        realSetTimeout(handler, timeout === 15_000 ? 150 : timeout, ...args)) as typeof window.setTimeout;

      const realDigest = crypto.subtle.digest.bind(crypto.subtle);
      let first = true;
      let release: (() => void) | null = null;
      (window as unknown as { __releaseSlowDigest: () => void }).__releaseSlowDigest = () => { release?.(); };
      Object.defineProperty(crypto.subtle, 'digest', {
        configurable: true,
        value: async (...args: Parameters<SubtleCrypto['digest']>) => {
          if (first) {
            first = false;
            await new Promise<void>((resolve) => { release = resolve; });
          }
          return realDigest(...args);
        },
      });
    });

    async function submitSlowSignIn() {
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.locator('#auth-email').fill(email);
      await page.locator('#auth-password').fill('test-password-123');
      await page.locator('form button[type="submit"]').click();
    }

    await stubSlowSignIn();
    await submitSlowSignIn();

    let alert = page.getByRole('alert');
    await expect(alert).toContainText('Sign in is taking too long. Check your connection, then try again.');
    await expect(alert.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);

    // Let the first slow request finish. Its late result must not sign the user in
    // or save a session that a reload can restore.
    await page.evaluate(() => (window as unknown as { __releaseSlowDigest: () => void }).__releaseSlowDigest());
    await page.waitForTimeout(250);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await expect(alert).toContainText('Sign in is taking too long. Check your connection, then try again.');

    await page.reload();
    await expect(page.getByRole('button', { name: 'Create my account' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);

    await stubSlowSignIn();
    await submitSlowSignIn();
    alert = page.getByRole('alert');
    await expect(alert).toContainText('Sign in is taking too long. Check your connection, then try again.');
    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  });

  test('searches and rates a movie and a show during onboarding', async ({ page }) => {
    const email = uniqueEmail('onboarding-titles');
    await signUp(page, 'Riley Titles', email);

    await expect(page.getByRole('heading', { name: /Which movies and shows stay with you/i })).toBeVisible();
    await page.getByLabel('Search movies to rate').fill('Inception');
    await expect(page.getByRole('button', { name: 'Add Inception', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Add Inception', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Update Inception', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Shows', exact: true }).click();
    await expect(page.getByText(/Popular shows right now/)).toBeVisible();
    await page.getByLabel('Search shows to rate').fill('Breaking Bad');
    await expect(page.getByRole('button', { name: 'Add Breaking Bad', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Add Breaking Bad', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Update Breaking Bad', exact: true })).toBeVisible();
    await expect(page.getByText('2 rated · 2 favorites')).toBeVisible();

    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByText(/You rated 2 titles/)).toBeVisible();
    await page.getByRole('button', { name: 'Finish my profile' }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/history');
    await page.getByRole('button', { name: /^Ratings/ }).click();
    await expect(page.getByRole('heading', { name: 'Inception' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test('create an invite code and join a couple', async ({ page, context }) => {
    const emailA = uniqueEmail('maya');
    await signUp(page, 'Maya Test', emailA);
    await finishOnboardingLater(page);
    await page.goto('/couple');
    await page.getByRole('button', { name: 'Create invite code' }).click();

    const codeButton = page.getByRole('button', { name: 'Copy invite code' });
    await expect(codeButton).toBeVisible();
    const code = (await page.locator('button[aria-label="Copy invite code"] span.font-display').innerText()).trim();
    expect(code).toMatch(/^[A-Z0-9]{6}$/);

    const page2 = await context.newPage();
    await signOut(page2);
    const emailB = uniqueEmail('noah');
    await signUp(page2, 'Noah Test', emailB);
    await finishOnboardingLater(page2);

    await page2.goto('/couple');
    await page2.locator('#partner-code').fill(code);
    await page2.getByRole('button', { name: 'Connect with partner' }).click();
    await expect(page2.getByRole('heading', { level: 1, name: /Noah & Maya/ })).toBeVisible();
    await expect(page2.getByText(/Connected/).first()).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: /Maya & Noah/ })).toBeVisible();

    await page.getByRole('link', { name: 'View partner profile' }).click();
    await expect(page).toHaveURL(/\/couple\/partner$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Noah Test' })).toBeVisible();
    await expect(page.getByText('Partner profile')).toBeVisible();
  });

  test('room invite link sends a signed-out partner back into the room after sign-in', async ({ page, context }) => {
    await enterDemoCouple(page);
    await page.goto('/night/new');
    await page.getByRole('button', { name: /Two devices/ }).click();
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/lobby$/);
    const lobbyPath = new URL(page.url()).pathname;

    const guest = await context.newPage();
    await signOut(guest);
    await guest.goto(lobbyPath);
    await expect(guest).toHaveURL(/\/$/);
    await expect(guest.getByText('Continue to your night room')).toBeVisible();

    await signIn(guest, 'demo.sam@scenemate.app', 'scenemate-demo');
    await expect(guest).toHaveURL(new RegExp(`${lobbyPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    await expect(guest.getByRole('button', { name: /I.m ready/ })).toBeVisible();
    await expect(guest.getByRole('heading', { level: 1, name: 'Alex is ready. Your turn.' })).toBeVisible();
  });

  test('partner invite link sends a new user through sign-up to the couple join form', async ({ page }) => {
    const emailHost = uniqueEmail('harper');
    await signUp(page, 'Harper Host', emailHost);
    await finishOnboardingLater(page);
    await page.goto('/couple');
    await page.getByRole('button', { name: 'Create invite code' }).click();
    const codeButton = page.getByRole('button', { name: 'Copy invite code' });
    await expect(codeButton).toBeVisible();
    const code = (await page.locator('button[aria-label="Copy invite code"] span.font-display').innerText()).trim();
    expect(code).toMatch(/^[A-Z0-9]{6}$/);

    await signOut(page);
    await page.goto(`/couple?code=${code}`);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Continue to your partner invite')).toBeVisible();

    await page.locator('#auth-name').fill('Riley Invited');
    await page.locator('#auth-email').fill(uniqueEmail('riley'));
    await page.locator('#auth-password').fill('test-password-123');
    await page.getByRole('button', { name: 'Create my account' }).click();
    await expect(page).toHaveURL(/\/onboarding$/);

    await page.getByRole('button', { name: 'Finish later' }).click();
    await expect(page).toHaveURL(new RegExp(`/couple\\?code=${code}$`));
    await expect(page.locator('#partner-code')).toHaveValue(code);
    await page.getByRole('button', { name: 'Connect with partner' }).click();
    await expect(page.getByRole('heading', { level: 1, name: /Riley & Harper/ })).toBeVisible();
  });

  test('new user signs up from a room link, connects and enters the room', async ({ page, context }) => {
    await signUp(page, 'Harper Host', uniqueEmail('harper'));
    await finishOnboardingLater(page);
    await page.goto('/night/new');
    await page.getByRole('button', { name: /Two devices/ }).click();
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/lobby$/);
    const lobbyPath = new URL(page.url()).pathname;
    await expect(page.getByRole('heading', { level: 1, name: 'Waiting for your partner to join.' })).toBeVisible();

    const guest = await context.newPage();
    await signOut(guest);
    await guest.goto(lobbyPath);
    await expect(guest).toHaveURL(/\/$/);
    await expect(guest.getByText('Continue to your night room')).toBeVisible();

    await guest.locator('#auth-name').fill('Riley Invited');
    await guest.locator('#auth-email').fill(uniqueEmail('riley'));
    await guest.locator('#auth-password').fill('test-password-123');
    await guest.getByRole('button', { name: 'Create my account' }).click();
    await expect(guest).toHaveURL(/\/onboarding$/);
    await guest.getByRole('button', { name: 'Finish later' }).click();

    await expect(guest).toHaveURL(new RegExp(`${lobbyPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    await expect(guest.getByRole('heading', { level: 1, name: 'Harper is ready. Your turn.' })).toBeVisible();
    await expect(guest.getByText('Harper is online', { exact: true })).toBeVisible();
    await expect(guest.getByText('Harper is ready', { exact: true })).toBeVisible();
    await expect(page.getByText('Riley is online', { exact: true })).toBeVisible();
    await expect(page.getByText('Riley is not ready', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Waiting for Riley to get ready.' })).toBeVisible();

    await guest.getByRole('button', { name: /I.m ready/ }).click();
    await Promise.all([
      page.waitForURL(/\/swipe$/),
      guest.waitForURL(/\/swipe$/),
    ]);
  });

  test('same-device movie night from lobby to two confirmations', async ({ page }) => {
    await enterDemoCouple(page);
    await page.goto('/night/new');
    await page.getByRole('button', { name: /Same device/ }).click();
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();

    await expect(page).toHaveURL(/\/night\/[^/]+\/lobby$/);
    await expect(page.getByRole('heading', { level: 1, name: /Settle in together/ })).toBeVisible();
    await page.getByRole('button', { name: 'Start swiping together' }).click();
    await expect(page).toHaveURL(/\/swipe$/);

    await expect(page.getByText(/Alex.s turn/)).toBeVisible();
    await swipeInterested(page);
    await page.getByRole('button', { name: /Pass device to Sam/ }).click();
    await expect(page.getByText(/Sam.s turn/)).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/swipe$/);
    await expect(page.getByText(/Sam.s turn/)).toBeVisible();
    await swipeInterested(page);

    await page.getByRole('button', { name: /Decide now/ }).click();
    await expect(page).toHaveURL(/\/reveal$/);
    await dismissRevealCurtain(page);

    await page.getByRole('button', { name: /Let.s watch it/ }).click();
    await expect(page.getByRole('button', { name: /Sam, let.s watch it/ })).toBeVisible();
    await page.getByRole('button', { name: /Sam, let.s watch it/ }).click();
    await expect(page.getByText('Confirmed for tonight')).toBeVisible();
    await expect(page.getByText(/is tonight.s film\./)).toBeVisible();

    await page.getByRole('button', { name: 'Save as priority for later' }).click();
    await expect(page).toHaveURL(/\/watchlist\?tab=shared$/);
    const firstShared = page.locator('main a[href^="/movie/"]').first();
    await expect(firstShared).toHaveAttribute('data-priority', 'true');
    await expect(firstShared.getByText('Priority', { exact: true })).toBeVisible();
  });

  test('saves a priority for next night without confirming it tonight', async ({ page }) => {
    await enterDemoCouple(page);
    await page.goto('/night/new');
    await page.getByRole('button', { name: /Same device/ }).click();
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();
    await page.getByRole('button', { name: 'Start swiping together' }).click();
    await expect(page).toHaveURL(/\/swipe$/);
    await swipeInterested(page);
    await page.getByRole('button', { name: /Pass device to Sam/ }).click();
    await swipeInterested(page);
    await page.getByRole('button', { name: /Decide now/ }).click();
    await expect(page).toHaveURL(/\/reveal$/);
    await dismissRevealCurtain(page);

    const pickedTitle = (await page.getByRole('heading', { level: 1 }).first().textContent())?.trim();
    expect(pickedTitle).toBeTruthy();
    await page.getByRole('button', { name: 'Save as priority for later' }).click();
    await expect(page).toHaveURL(/\/watchlist\?tab=shared$/);
    const firstShared = page.locator('main a[href^="/movie/"]').first();
    await expect(firstShared).toHaveAttribute('data-priority', 'true');
    await expect(firstShared).toContainText(pickedTitle!);
    await expect(firstShared.getByText('Priority', { exact: true })).toBeVisible();

    // The priority choice counts as the room decision, so the room is closed.
    await page.goto('/history');
    await page.getByRole('button', { name: /^Nights/ }).click();
    const closedArticle = page.locator('article').first();
    await expect(closedArticle.getByText('Closed by priority pick', { exact: true })).toBeVisible();
    await closedArticle.getByRole('link', { name: 'View priority' }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/reveal$/);
    await expect(page.getByText('Closed by priority pick', { exact: true })).toBeVisible();
    await expect(page.getByText('Confirmed for tonight')).toHaveCount(0);
  });

  test('Keep swiping needs extra swipes before the room decides again', async ({ page }) => {
    await enterDemoCouple(page);
    await page.goto('/night/new');
    await page.getByRole('button', { name: /Same device/ }).click();
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();
    await page.getByRole('button', { name: 'Start swiping together' }).click();
    await expect(page).toHaveURL(/\/swipe$/);

    const swipe = async () => {
      const button = page.getByRole('button', { name: 'Interested', exact: true });
      await expect(button).toBeEnabled();
      const before = (await page.locator('main h2').allInnerTexts()).join('\n');
      await button.click();
      await expect.poll(async () => {
        if (new URL(page.url()).pathname.endsWith('/reveal')) return 'reveal';
        return (await page.locator('main h2').allInnerTexts()).join('\n');
      }).not.toBe(before);
    };
    const passDevice = async () => {
      const pass = page.getByRole('button', { name: /Pass device to/ }).first();
      await expect(pass).toBeVisible();
      await pass.click();
    };
    const waitForReveal = (timeout = 350) => page.waitForURL(/\/reveal$/, { timeout }).then(() => true).catch(() => false);

    // Swipe together until the room makes its first decision.
    let revealed = false;
    for (let round = 0; round < 10 && !revealed; round += 1) {
      await swipe();
      revealed = await waitForReveal();
      if (revealed) break;
      await passDevice();
      await swipe();
      revealed = await waitForReveal();
      if (revealed) break;
      await passDevice();
    }
    if (!revealed) {
      await page.getByRole('button', { name: /Decide now/ }).click();
      revealed = await waitForReveal(5000);
    }
    expect(revealed).toBe(true);
    await dismissRevealCurtain(page);
    await page.getByRole('button', { name: 'Continue swiping', exact: true }).click();
    await expect(page).toHaveURL(/\/swipe$/);

    // One extra swipe each must not send the room back to the same pick.
    await swipe();
    expect(await waitForReveal()).toBe(false);
    await expect(page).toHaveURL(/\/swipe$/);
    await passDevice();
    await swipe();
    expect(await waitForReveal()).toBe(false);
    await expect(page).toHaveURL(/\/swipe$/);

    // Three more swipes each (four extra each in total) allows the next decision.
    let decidedAgain = false;
    for (let round = 0; round < 3 && !decidedAgain; round += 1) {
      await passDevice();
      await swipe();
      decidedAgain = await waitForReveal();
      if (decidedAgain) break;
      await passDevice();
      await swipe();
      decidedAgain = await waitForReveal();
    }
    if (!decidedAgain) decidedAgain = await waitForReveal(4000);
    expect(decidedAgain).toBe(true);
  });

  test('solo night priority saves to my watchlist and closes the room', async ({ page }) => {
    await enterDemoCouple(page);
    await page.goto('/night/new');
    await page.getByRole('button', { name: /Solo night/ }).click();
    await page.getByRole('button', { name: /Start solo night/ }).click();
    await expect(page).toHaveURL(/\/swipe$/);
    await swipeInterested(page);
    await page.getByRole('button', { name: /Decide now/ }).click();
    await expect(page).toHaveURL(/\/reveal$/);
    await dismissRevealCurtain(page);

    const pickedTitle = (await page.getByRole('heading', { level: 1 }).first().textContent())?.trim();
    expect(pickedTitle).toBeTruthy();
    await page.getByRole('button', { name: 'Save as priority for later' }).click();
    await expect(page).toHaveURL(/\/watchlist$/);
    const firstMine = page.locator('main a[href^="/movie/"]').first();
    await expect(firstMine).toHaveAttribute('data-priority', 'true');
    await expect(firstMine).toContainText(pickedTitle!);
    await expect(firstMine.getByText('Priority', { exact: true })).toBeVisible();
    await page.getByLabel('Sort', { exact: true }).selectOption('runtime');
    await expect(page.locator('main a[href^="/movie/"]').first()).toContainText(pickedTitle!);
    await page.reload();
    await expect(page.locator('main a[href^="/movie/"]').first()).toHaveAttribute('data-priority', 'true');

    await page.goto('/watchlist?tab=shared');
    const firstShared = page.locator('main a[href^="/movie/"]').first();
    await expect(firstShared).toHaveAttribute('data-priority', 'true');
    await expect(firstShared).toContainText(pickedTitle!);
  });

  test('two-device movie night syncs across two signed-in pages', async ({ page, context }) => {
    await enterDemoCouple(page);
    const page2 = await context.newPage();
    await signOut(page2);
    await signIn(page2, 'demo.sam@scenemate.app', 'scenemate-demo');
    await page2.goto('/profile');
    await expect(page2.getByRole('heading', { level: 1, name: 'Sam' })).toBeVisible();

    await page.getByRole('link', { name: 'Start a night' }).first().click();
    await expect(page).toHaveURL(/\/night\/new$/);
    await page.getByRole('button', { name: /Two devices/ }).click();
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/lobby$/);
    const lobbyUrl = page.url();
    const roomCode = (await page.getByRole('button', { name: 'Copy room code' }).innerText()).trim();

    // Before Sam opens the room: Sam is offline and not ready; Alex is ready.
    await expect(page.getByRole('heading', { level: 1, name: 'Waiting for Sam to join.' })).toBeVisible();
    await expect(page.getByText('Sam is offline', { exact: true })).toBeVisible();
    await expect(page.getByText('Sam is not ready', { exact: true })).toBeVisible();
    await expect(page.getByText('Not here yet', { exact: true })).toBeVisible();
    await expect(page.getByText('You’re ready')).toBeVisible();

    await page2.goto(lobbyUrl);
    await expect(page2.getByRole('heading', { level: 1, name: 'Alex is ready. Your turn.' })).toBeVisible();
    await expect(page2.getByText('Alex is online', { exact: true })).toBeVisible();
    await expect(page2.getByText('Alex is ready', { exact: true })).toBeVisible();
    await expect(page2.getByRole('button', { name: /I.m ready/ })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Waiting for Sam to get ready.' })).toBeVisible();
    await expect(page.getByText('Sam is online', { exact: true })).toBeVisible();
    await expect(page.getByText('Sam is not ready', { exact: true })).toBeVisible();

    // Refresh Alex's page in the lobby. Ready state, room code and presence must remain.
    await setDemoSessionUser(page, 'demo-user-alex');
    await page.reload();
    await expect(page).toHaveURL(lobbyUrl);
    await expect(page.getByRole('button', { name: 'Copy room code' })).toContainText(roomCode);
    await expect(page.getByRole('heading', { level: 1, name: 'Waiting for Sam to get ready.' })).toBeVisible();
    await expect(page.getByText('Sam is online', { exact: true })).toBeVisible();
    await expect(page.getByText('Sam is not ready', { exact: true })).toBeVisible();
    await expect(page.getByText('You’re ready')).toBeVisible();

    await page2.getByRole('button', { name: /I.m ready/ }).click();
    await Promise.all([
      page.waitForURL(/\/swipe$/),
      page2.waitForURL(/\/swipe$/),
    ]);
    await expect(page.getByText('Sam is online', { exact: true })).toBeVisible();
    await expect(page2.getByText('Alex is online', { exact: true })).toBeVisible();

    await swipeInterested(page);
    // Refresh Alex's page in the swipe deck. The saved swipe and ready state must remain.
    await setDemoSessionUser(page, 'demo-user-alex');
    await page.reload();
    await expect(page).toHaveURL(/\/swipe$/);
    await expect(page.getByRole('button', { name: 'Undo last swipe' })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Decide now/ })).toBeEnabled();
    await expect(page.getByText('Sam is online', { exact: true })).toBeVisible();

    await swipeInterested(page2);
    await page.getByRole('button', { name: /Decide now/ }).click();
    await Promise.all([
      page.waitForURL(/\/reveal$/),
      page2.waitForURL(/\/reveal$/),
    ]);

    await dismissRevealCurtain(page);
    await dismissRevealCurtain(page2);
    await expect(page.getByText('Sam is online', { exact: true })).toBeVisible();
    await expect(page.getByText('Sam has not confirmed yet', { exact: true })).toBeVisible();
    await expect(page2.getByText('Alex is online', { exact: true })).toBeVisible();
    await expect(page2.getByText('Alex has not confirmed yet', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: /Let.s watch it/ }).click();
    await expect(page.getByRole('button', { name: /Waiting for Sam to confirm/ })).toBeVisible();
    await expect(page2.getByText('Alex confirmed', { exact: true })).toBeVisible();

    // Refresh Alex's page after confirming. Alex stays confirmed and waits for Sam.
    await setDemoSessionUser(page, 'demo-user-alex');
    await page.reload();
    await expect(page).toHaveURL(/\/reveal$/);
    await expect(page.getByRole('button', { name: /Waiting for Sam to confirm/ })).toBeVisible();
    await expect(page.getByText('Sam is online', { exact: true })).toBeVisible();
    await expect(page.getByText('Sam has not confirmed yet', { exact: true })).toBeVisible();

    await page2.getByRole('button', { name: /Let.s watch it/ }).click();

    for (const p of [page, page2]) {
      await expect(p.getByText('Confirmed for tonight')).toBeVisible();
      await expect(p.getByText(/is tonight.s film\./)).toBeVisible();
    }
  });

  test('turns on browser notifications and shows night start and confirmation', async ({ page, context }) => {
    await stubBrowserNotifications(page);
    await enterDemoCouple(page);
    const page2 = await context.newPage();
    await stubBrowserNotifications(page2);
    await signOut(page2);
    await signIn(page2, 'demo.sam@scenemate.app', 'scenemate-demo');

    await setDemoSessionUser(page2, 'demo-user-sam');
    await page2.goto('/profile');
    await expect(page2.getByRole('heading', { level: 1, name: 'Sam' })).toBeVisible();
    const notificationSwitch = page2.getByRole('switch', { name: /Browser notifications/ });
    await expect(notificationSwitch).toHaveAttribute('aria-checked', 'false');
    await notificationSwitch.click();
    await expect(notificationSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(page2.getByText('Browser notifications are on.')).toBeVisible();
    expect((await shownBrowserNotifications(page2)).map((item) => item.title)).toContain('SceneMate notifications are on');

    await setDemoSessionUser(page, 'demo-user-alex');
    await page.goto('/night/new');
    await page.getByRole('button', { name: /Two devices/ }).click();
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/lobby$/);
    const lobbyUrl = page.url();

    await setDemoSessionUser(page2, 'demo-user-sam');
    await page2.goto(lobbyUrl);
    await expect(page2.getByRole('button', { name: /I.m ready/ })).toBeVisible();
    await page2.getByRole('button', { name: /I.m ready/ }).click();
    await Promise.all([
      page.waitForURL(/\/swipe$/),
      page2.waitForURL(/\/swipe$/),
    ]);
    await expect.poll(async () => (await shownBrowserNotifications(page2)).map((item) => item.title)).toContain('Night started');

    await swipeInterested(page);
    await swipeInterested(page2);
    await page2.getByRole('button', { name: /Decide now/ }).click();
    await Promise.all([
      page.waitForURL(/\/reveal$/),
      page2.waitForURL(/\/reveal$/),
    ]);
    await dismissRevealCurtain(page);
    await dismissRevealCurtain(page2);
    await page.getByRole('button', { name: /Let.s watch it/ }).click();
    await expect(page2.getByText('Alex confirmed', { exact: true })).toBeVisible();
    await expect.poll(async () => (await shownBrowserNotifications(page2)).map((item) => item.title)).toContain('Partner confirmed the pick');
  });

  test('shared watchlist and partner ratings update in real time', async ({ page, context }) => {
    await enterDemoCouple(page);
    const page2 = await context.newPage();
    await signOut(page2);
    await signIn(page2, 'demo.sam@scenemate.app', 'scenemate-demo');

    await page2.goto('/movie/tmdb-27205');
    await expect(page2.getByRole('heading', { level: 1, name: 'Inception' })).toBeVisible();
    await expect(page2.getByRole('img', { name: '5 out of 5 stars' })).toBeVisible();
    await page2.goto('/watchlist?tab=shared');
    await expect(page2.getByRole('link', { name: /Inception\s+2010/ })).toHaveCount(0);

    await setDemoSessionUser(page, 'demo-user-alex');
    await page.goto('/movie/tmdb-27205');
    await expect(page.getByRole('heading', { level: 1, name: 'Inception' })).toBeVisible();
    await page.getByRole('button', { name: 'Shared watchlist' }).click();
    await expect(page.getByText(/Waiting for Sam to accept or deny/)).toBeVisible();
    await expect(page2.getByRole('link', { name: /Inception\s+2010/ }).first()).toHaveCount(0);

    await setDemoSessionUser(page2, 'demo-user-sam');
    await page2.goto('/movie/tmdb-27205');
    await page2.getByRole('button', { name: 'Accept' }).click();
    await expect(page2.getByRole('button', { name: 'Saved for both' })).toBeVisible();
    await page2.goto('/watchlist?tab=shared');
    await expect(page2.getByRole('link', { name: /Inception\s+2010/ }).first()).toBeVisible();
    await page2.goto('/movie/tmdb-27205');
    await expect(page2.getByRole('img', { name: '5 out of 5 stars' })).toBeVisible();
    await page.getByRole('radio', { name: '2 stars' }).click();
    await expect(page2.getByRole('img', { name: '2 out of 5 stars' })).toBeVisible();
  });

  test('schedule a movie night and show it in both time zones on Home', async ({ page }) => {
    await enterDemoCouple(page);
    await page.goto('/night/new');
    const expected = await page.evaluate(() => {
      const iso = new Date('2030-05-04T20:00').toISOString();
      const hour = (timeZone: string) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(iso));
      return { ny: hour('America/New_York'), la: hour('America/Los_Angeles') };
    });
    expect(expected.ny).not.toBe(expected.la);
    await page.locator('#night-schedule').fill('2030-05-04T20:00');
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();

    await expect(page).toHaveURL(/\/night\/[^/]+\/lobby$/);
    const schedule = page.getByRole('region', { name: 'Scheduled night' });
    await expect(schedule).toBeVisible();
    await expect(schedule.getByText(/Your time · America\/New_York/)).toBeVisible();
    await expect(schedule.getByText(/Sam's time:.*America\/Los_Angeles/)).toBeVisible();
    await expect(schedule).toContainText(expected.ny);
    await expect(schedule).toContainText(expected.la);

    await page.goto('/');
    const next = page.getByRole('region', { name: 'Next scheduled night' });
    await expect(next).toBeVisible();
    await expect(next.getByText('Next night')).toBeVisible();
    await expect(next.getByText(/Your time · America\/New_York/)).toBeVisible();
    await expect(next.getByText(/Sam's time:.*America\/Los_Angeles/)).toBeVisible();
    await expect(next).toContainText(expected.ny);
    await expect(next).toContainText(expected.la);
  });

  test('scheduled room waits for its time and lets the host start early', async ({ page, context }) => {
    await enterDemoCouple(page);
    await page.goto('/night/new');
    await page.locator('#night-schedule').fill('2030-06-01T20:00');
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/lobby$/);
    const lobbyUrl = page.url();

    const page2 = await context.newPage();
    await signOut(page2);
    await signIn(page2, 'demo.sam@scenemate.app', 'scenemate-demo');
    await page2.goto(lobbyUrl);
    await expect(page2.getByRole('button', { name: /I.m ready/ })).toBeVisible();
    await page2.getByRole('button', { name: /I.m ready/ }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Both of you are ready.' })).toBeVisible();
    await expect(page2.getByRole('heading', { level: 1, name: 'Both of you are ready.' })).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL(/\/lobby$/);
    await expect(page2).toHaveURL(/\/lobby$/);
    await expect(page2.getByRole('button', { name: 'Start early' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Start early' }).click();
    await Promise.all([
      page.waitForURL(/\/swipe$/),
      page2.waitForURL(/\/swipe$/),
    ]);
  });

  test('host deletes an unfinished room from the lobby', async ({ page }) => {
    await enterDemoCouple(page);
    await page.goto('/night/new');
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/lobby$/);

    await page.getByRole('button', { name: 'Delete room' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete this room?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete room' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Waiting in the lobby')).toHaveCount(0);
  });

  test('filters the watchlist by kind and genre', async ({ page }) => {
    const email = uniqueEmail('watchlist-filters');
    await signUp(page, 'Riley Filters', email);
    await finishOnboardingLater(page);

    await page.goto('/movie/tmdb-27205');
    await expect(page.getByRole('heading', { level: 1, name: 'Inception' })).toBeVisible();
    await page.getByRole('button', { name: 'Watchlist', exact: true }).click();
    await expect(page.getByRole('button', { name: /In your watchlist/ })).toBeVisible();

    await page.goto('/discover?kind=show');
    await page.getByLabel('Search shows').fill('Breaking Bad');
    await page.getByRole('link', { name: /Breaking Bad/ }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Breaking Bad' })).toBeVisible();
    await page.getByRole('button', { name: 'Watchlist', exact: true }).click();
    await expect(page.getByRole('button', { name: /In your watchlist/ })).toBeVisible();

    await page.goto('/watchlist');
    const inception = page.getByRole('button', { name: 'Remove Inception from your watchlist' });
    const breakingBad = page.getByRole('button', { name: 'Remove Breaking Bad from your watchlist' });
    await expect(inception).toBeVisible();
    await expect(breakingBad).toBeVisible();

    await page.getByRole('button', { name: 'Shows', exact: true }).click();
    await expect(breakingBad).toBeVisible();
    await expect(inception).toHaveCount(0);

    await page.getByRole('button', { name: 'Movies', exact: true }).click();
    await expect(inception).toBeVisible();
    await expect(breakingBad).toHaveCount(0);
    await page.getByLabel('Genre', { exact: true }).selectOption('Drama');
    await expect(page.getByText('No saved titles match these filters', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Clear filters', exact: true }).last().click();
    await expect(inception).toBeVisible();
    await expect(breakingBad).toBeVisible();

    await page.getByLabel('Genre', { exact: true }).selectOption('Drama');
    await expect(breakingBad).toBeVisible();
    await expect(inception).toHaveCount(0);
  });

  test('lists all streaming services with majors first and a grouped Free filter', async ({ page }) => {
    const email = uniqueEmail('service-filters');
    await signUp(page, 'Riley Services', email);
    await finishOnboardingLater(page);

    await page.goto('/night/new');
    const nightServices = page.locator('section', { hasText: 'Streaming services' });
    await expect(nightServices.getByRole('button', { name: 'Netflix', exact: true })).toBeVisible();
    const nightLabels = await nightServices.locator('button[aria-pressed]').allTextContents();
    expect(nightLabels[0].trim()).toBe('Netflix');
    expect(nightLabels.map((label) => label.trim())).toContain('Free');
    expect(nightLabels.map((label) => label.trim())).not.toContain('Tubi');

    await page.goto('/discover');
    const discoverServices = page.locator('section', { hasText: 'On my services' });
    await expect(discoverServices.getByRole('button', { name: 'Netflix', exact: true })).toBeVisible();
    const discoverLabels = await discoverServices.locator('button[aria-pressed]').allTextContents();
    expect(discoverLabels[0].trim()).toBe('Netflix');
    expect(discoverLabels.map((label) => label.trim()).filter((label) => label === 'Free')).toHaveLength(1);
    await discoverServices.getByRole('button', { name: 'Free', exact: true }).click();
    await expect(discoverServices.getByText(/Only titles available on Free in United States/)).toBeVisible();
    await expect(page.getByText(/Showing .* on Free in United States/)).toBeVisible();
    const freeMovie = page.locator('main a[href^="/movie/"]').first();
    await expect(freeMovie).toBeVisible();
    await freeMovie.click();
    await expect(page).toHaveURL(/\/movie\//);
    await page.getByRole('button', { name: 'Watchlist', exact: true }).click();
    await expect(page.getByRole('button', { name: /In your watchlist/ })).toBeVisible();

    await page.goto('/watchlist');
    await expect(page.getByRole('button', { name: 'Free', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('main a[href^="/movie/"]').first()).toBeVisible();
  });

  test('import ratings, watched films and watchlist from a Letterboxd ZIP', async ({ page }) => {
    const email = uniqueEmail('letterboxd');
    await signUp(page, 'Robin Import', email);
    await finishOnboardingLater(page);
    await page.goto('/profile');

    await page.getByRole('button', { name: 'Import from Letterboxd' }).click();
    const zip = buildLetterboxdZip({
      'ratings.csv': [
        'Date,Name,Year,Letterboxd URI,Rating',
        '2024-01-01,Inception,2010,https://letterboxd.com/film/inception/,5',
        '2024-01-02,Parasite,2019,https://letterboxd.com/film/parasite-2019/,4.5',
      ].join('\n'),
      'watched.csv': [
        'Date,Name,Year,Letterboxd URI',
        '2024-01-01,Inception,2010,https://letterboxd.com/film/inception/',
        '2024-01-02,Parasite,2019,https://letterboxd.com/film/parasite-2019/',
        '2024-01-03,Whiplash,2014,https://letterboxd.com/film/whiplash/',
      ].join('\n'),
      'watchlist.csv': [
        'Date,Name,Year,Letterboxd URI',
        '2024-02-01,Arrival,2016,https://letterboxd.com/film/arrival/',
      ].join('\n'),
      'reviews.csv': [
        'Date,Name,Year,Letterboxd URI,Rating,Review,Watched Date',
        '2024-01-04,Inception,2010,https://letterboxd.com/film/inception/,5,"A dream within a dream, and it still works.",2024-01-01',
      ].join('\n'),
    });

    await page.locator('input[type="file"]').setInputFiles({
      name: 'letterboxd-export.zip',
      mimeType: 'application/zip',
      buffer: zip,
    });

    const apply = page.getByRole('button', { name: 'Apply import' });
    await expect(apply).toBeEnabled();
    await expect(page.getByText(/4 of 4 films matched/)).toBeVisible();
    await apply.click();

    await expect(page.getByRole('heading', { name: 'Import complete' })).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Ratings applied' }).locator('xpath=following-sibling::dd')).toHaveText('2');
    await expect(page.locator('dt', { hasText: 'Diary entries / reviews saved' }).locator('xpath=following-sibling::dd')).toHaveText('0 / 1');
    await page.getByRole('button', { name: 'Close' }).click();

    await expect(page.getByText('Titles rated', { exact: true }).locator('..')).toContainText('2');
    await expect(page.getByRole('heading', { name: 'Your reviews' })).toBeVisible();
    await expect(page.getByText('A dream within a dream, and it still works.')).toBeVisible();
    await page.goto('/movie/tmdb-27205');
    await expect(page.getByText('A dream within a dream, and it still works.')).toBeVisible();
    await page.goto('/watchlist');
    await expect(page.getByRole('button', { name: 'Remove Arrival from your watchlist' })).toBeVisible();
  });

  test('shows a clear offline state and keeps cached pages working', async ({ page, context }) => {
    await enterDemoCouple(page);
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await nav.getByRole('link', { name: 'Discover' }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect(page.getByRole('heading', { name: 'Find something worth staying up for.' })).toBeVisible();
    await nav.getByRole('link', { name: 'Home', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    const banner = page.getByRole('status').filter({ hasText: /You.re offline/i });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Cached pages still work.');

    await nav.getByRole('link', { name: 'Discover' }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect(page.getByRole('heading', { name: 'Find something worth staying up for.' })).toBeVisible();

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(banner).toHaveCount(0);
  });

  test('add a film to the watchlist and save a rating', async ({ page }) => {
    const email = uniqueEmail('watchlist');
    await signUp(page, 'Riley Watch', email);
    await finishOnboardingLater(page);

    await page.goto('/movie/tmdb-27205');
    await expect(page.getByRole('heading', { level: 1, name: 'Inception' })).toBeVisible();
    await page.getByRole('button', { name: 'Favorite director Christopher Nolan' }).click();
    await expect(page.getByRole('button', { name: 'Remove director Christopher Nolan' })).toBeVisible();
    await page.getByRole('button', { name: 'Favorite actor Leonardo DiCaprio' }).click();
    await expect(page.getByRole('button', { name: 'Remove actor Leonardo DiCaprio' })).toBeVisible();
    await page.getByRole('button', { name: 'Watchlist', exact: true }).click();
    await expect(page.getByRole('button', { name: /In your watchlist/ })).toBeVisible();
    await expect(page.getByText('Added to your watchlist.')).toBeVisible();

    await page.goto('/watchlist');
    await expect(page.getByRole('button', { name: 'Remove Inception from your watchlist' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Inception\s+2010/ }).first()).toBeVisible();

    await page.goto('/movie/tmdb-27205');
    await expect(page.getByRole('heading', { level: 1, name: 'Inception' })).toBeVisible();
    await page.getByRole('radio', { name: '4.5 stars' }).click();
    await expect(page.getByRole('radio', { name: '4.5 stars' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText('Rating saved. Future picks will use it.')).toBeVisible();

    await page.goto('/profile');
    await expect(page.getByText('Titles rated', { exact: true }).locator('..')).toContainText('1');
    await expect(page.getByText('4.5 ★', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: /Inception/ }).first()).toBeVisible();
    await expect(page.getByText('Christopher Nolan', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Leonardo DiCaprio', { exact: true }).first()).toBeVisible();
  });

  test('writes, edits and deletes a movie review', async ({ page }) => {
    const email = uniqueEmail('review');
    await signUp(page, 'Riley Review', email);
    await finishOnboardingLater(page);

    await page.goto('/movie/tmdb-27205');
    await expect(page.getByRole('heading', { level: 1, name: 'Inception' })).toBeVisible();
    await page.getByRole('radio', { name: '4 stars' }).click();
    await page.getByLabel('Your review').fill('A clever dream heist with real heart.');
    await page.getByRole('button', { name: 'Post review' }).click();
    await expect(page.getByText('Review posted.')).toBeVisible();
    await expect(page.getByText('A clever dream heist with real heart.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit review' })).toBeVisible();

    await page.getByRole('button', { name: 'Edit review' }).click();
    await page.getByLabel('Your review').fill('Even better on a second watch.');
    await page.getByRole('button', { name: 'Update review' }).click();
    await expect(page.getByText('Review updated.')).toBeVisible();
    await expect(page.getByText('Even better on a second watch.')).toBeVisible();
    await expect(page.getByText('A clever dream heist with real heart.')).toHaveCount(0);

    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Your reviews' })).toBeVisible();
    await expect(page.getByText('Even better on a second watch.')).toBeVisible();

    await page.goto('/history');
    await page.getByRole('button', { name: /Ratings/ }).click();
    await expect(page.getByText('Even better on a second watch.').first()).toBeVisible();

    await page.goto('/movie/tmdb-27205');
    await page.getByRole('button', { name: 'Delete review' }).click();
    await expect(page.getByText('Review deleted.')).toBeVisible();
    await expect(page.getByText('Even better on a second watch.')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Post review' })).toBeVisible();
  });

  test('searches and adds favorite directors and actors in profile edit', async ({ page }) => {
    const email = uniqueEmail('people-search');
    await signUp(page, 'Riley People', email);
    await finishOnboardingLater(page);

    await page.goto('/profile');
    await page.getByRole('button', { name: 'Edit preferences' }).click();

    const directors = page.getByRole('combobox', { name: 'Favorite directors' });
    await directors.fill('Christopher Nolan');
    await expect(page.getByRole('option', { name: 'Christopher Nolan' })).toBeVisible();
    await directors.press('Enter');
    await expect(page.getByRole('button', { name: 'Remove Christopher Nolan' })).toBeVisible();

    const actors = page.getByRole('combobox', { name: 'Favorite actors' });
    await actors.fill('Margot Robbie');
    await expect(page.getByRole('option', { name: 'Margot Robbie' })).toBeVisible();
    await actors.press('Enter');
    await expect(page.getByRole('button', { name: 'Remove Margot Robbie' })).toBeVisible();

    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Christopher Nolan', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Margot Robbie', { exact: true }).first()).toBeVisible();
  });

  test('scrolls Picked for you and Favorite titles rows', async ({ page }) => {
    await enterDemoCouple(page);
    await page.goto('/discover');
    const discoverRow = page.locator('section').filter({ has: page.getByRole('heading', { name: /^(Picked for you|For Alex & Sam)$/ }) });
    const discoverRail = discoverRow.locator('div.overflow-x-auto');
    await expect(discoverRail).toBeVisible();

    // Mouse wheel over the row scrolls it sideways.
    await discoverRail.hover();
    await page.mouse.wheel(0, 180);
    await expect.poll(() => discoverRail.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);

    // Arrow buttons scroll by a page.
    const before = await discoverRail.evaluate((el) => el.scrollLeft);
    await discoverRow.getByRole('button', { name: /^Scroll .* right$/ }).click();
    await expect.poll(() => discoverRail.evaluate((el) => el.scrollLeft)).toBeGreaterThan(before);

    await page.goto('/profile');
    const favoritesRow = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Favorite titles' }) });
    const favoritesRail = favoritesRow.locator('div.overflow-x-auto');
    const favoritesBefore = await favoritesRail.evaluate((el) => el.scrollLeft);
    await favoritesRow.getByRole('button', { name: 'Scroll Favorite titles right' }).click();
    await expect.poll(() => favoritesRail.evaluate((el) => el.scrollLeft)).toBeGreaterThan(favoritesBefore);
  });

  test('restores genre browsing and its scroll position after going back from a result', async ({ page }) => {
    const email = uniqueEmail('discover-genre-back');
    await signUp(page, 'Riley Genre', email);
    await finishOnboardingLater(page);

    await page.goto('/discover');
    await expect(page.getByRole('heading', { name: 'Explore by genre' })).toBeVisible();
    await page.getByRole('button', { name: 'Drama', exact: true }).click();
    const genreButton = page.getByRole('button', { name: 'Drama', exact: true });
    await expect(genreButton).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: 'Drama', exact: true })).toBeVisible();
    const browseSection = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Drama', exact: true }) }).last();
    const resultLinks = browseSection.locator('a[href^="/movie/"]');
    await expect.poll(() => resultLinks.count()).toBeGreaterThan(20);

    const target = resultLinks.last();
    await target.scrollIntoViewIfNeeded();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    const targetHref = await target.getAttribute('href');
    expect(targetHref).toBeTruthy();
    await target.click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(targetHref);
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/discover');
    await expect(genreButton).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: 'Drama', exact: true })).toBeVisible();
    const restoredSection = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Drama', exact: true }) }).last();
    await expect(restoredSection.locator('a[href^="/movie/"]').last()).toBeInViewport();
    await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore)).toBeLessThanOrEqual(2);
  });

  test('restores a search and its scroll position after going back from a result', async ({ page }) => {
    const email = uniqueEmail('discover-back');
    await signUp(page, 'Riley Search', email);
    await finishOnboardingLater(page);

    await page.goto('/discover');
    await page.getByLabel('Search films', { exact: true }).fill('the');
    await expect(page.getByRole('heading', { name: /Results for “the”/ })).toBeVisible();
    const resultLinks = page.locator('main a[href^="/movie/"]');
    await expect.poll(() => resultLinks.count()).toBeGreaterThan(12);

    const target = resultLinks.last();
    await target.scrollIntoViewIfNeeded();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    const targetHref = await target.getAttribute('href');
    expect(targetHref).toBeTruthy();
    await target.click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(targetHref);
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/discover');
    await expect(page.getByLabel('Search films', { exact: true })).toHaveValue('the');
    await expect(page.getByRole('heading', { name: /Results for “the”/ })).toBeVisible();
    await expect(page.locator('main a[href^="/movie/"]').last()).toBeInViewport();
    await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore)).toBeLessThanOrEqual(2);
  });

  test('picks, swipes and rates a show in a solo show night', async ({ page }) => {
    const email = uniqueEmail('shows');
    await signUp(page, 'Riley Shows', email);
    await finishOnboardingLater(page);
    await page.goto('/night/new');
    await page.getByRole('button', { name: /^Shows\b/ }).click();
    await page.getByRole('button', { name: /Start solo night/ }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/swipe$/);
    await expect(page.getByText('TV show', { exact: true }).first()).toBeVisible();

    for (let i = 0; i < 3; i += 1) await swipeInterested(page);
    await page.getByRole('button', { name: /Decide now/ }).click();
    await expect(page).toHaveURL(/\/reveal$/);
    await dismissRevealCurtain(page);
    await expect(page.getByText('Why this show')).toBeVisible();
    await page.getByRole('button', { name: /Let.s watch it/ }).click();
    await expect(page.getByText('Confirmed for tonight')).toBeVisible();
    await expect(page.getByText(/is tonight.s show\./)).toBeVisible();

    // Discover shows and rate one. Ratings use the same taste profile as films.
    await page.goto('/discover');
    await page.getByRole('button', { name: /^Shows\b/ }).click();
    await page.getByRole('link', { name: /Breaking Bad/ }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Breaking Bad' })).toBeVisible();
    await page.getByRole('radio', { name: '4 stars' }).click();
    await expect(page.getByRole('radio', { name: '4 stars' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('link', { name: 'Make it a show night' })).toBeVisible();

    await page.goto('/profile');
    await expect(page.getByText('Titles rated', { exact: true }).locator('..')).toContainText('1');
  });

  test('searches and opens a show from the full TVMaze catalog', async ({ page }) => {
    const email = uniqueEmail('full-shows');
    await signUp(page, 'Riley Catalog', email);
    await finishOnboardingLater(page);

    // Fixture for a show outside the bundled 502 picks. The full catalog shard still drives search and navigation.
    await page.route('https://api.tvmaze.com/shows/91776*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 91776,
        name: "Nation's Dumbest",
        premiered: '2026-01-15',
        averageRuntime: 30,
        genres: ['Comedy'],
        language: 'English',
        summary: '<p>Silly clips and the stories behind them.</p>',
        rating: { average: 8.2 },
        weight: 80,
        status: 'Running',
        network: { name: 'TruTV' },
        image: { medium: '', original: '' },
        _embedded: { cast: [{ person: { name: 'A Host' } }] },
      }),
    }));

    await page.goto('/discover');
    await page.getByRole('button', { name: /^Shows\b/ }).click();
    await expect(page.getByText(/all [\d,]+ shows and anime/)).toBeVisible();
    await expect(page.getByRole('heading', { name: /Explore by genre/ })).toBeVisible();

    // "dumbest" is a word match, not the title start, for a show outside the bundled picks.
    await page.getByLabel('Search shows').fill('dumbest');
    await page.getByRole('link', { name: /Nation's Dumbest/ }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: "Nation's Dumbest" })).toBeVisible();
    await expect(page.getByText('Silly clips and the stories behind them.')).toBeVisible();
    await expect(page.getByText('A Host').first()).toBeVisible();
    await page.getByRole('radio', { name: '4 stars' }).click();
    await expect(page.getByRole('radio', { name: '4 stars' })).toHaveAttribute('aria-checked', 'true');

    // The details link carries the show into a show night and keeps it in the swipe pool.
    await page.getByRole('link', { name: 'Make it a show night' }).click();
    await expect(page).toHaveURL(/\/night\/new\?show=tvmaze-91776/);
    await expect(page.getByRole('button', { name: /^Shows\b/ })).toHaveAttribute('aria-pressed', 'true');
  });

  test('returns to the Shows tab when going back from a show page', async ({ page }) => {
    const email = uniqueEmail('show-back');
    await signUp(page, 'Riley Back', email);
    await finishOnboardingLater(page);

    await page.goto('/discover');
    await page.getByRole('button', { name: /^Shows\b/ }).click();
    await expect(page).toHaveURL(/\/discover\?kind=show$/);
    await page.getByLabel('Search shows').fill('Breaking Bad');
    await page.getByRole('link', { name: /Breaking Bad/ }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Breaking Bad' })).toBeVisible();

    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/discover\?kind=show$/);
    await expect(page.getByRole('button', { name: /^Shows\b/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Search shows')).toBeVisible();

    await page.getByRole('link', { name: /Breaking Bad/ }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Breaking Bad' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('button', { name: /^Shows\b/ })).toHaveAttribute('aria-pressed', 'true');
  });

  test('marks a show as in progress and shows it on the profile', async ({ page }) => {
    await enterDemoCouple(page);
    await page.goto('/discover?kind=show');
    await expect(page.getByRole('button', { name: /^Shows\b/ })).toHaveAttribute('aria-pressed', 'true');
    await page.getByLabel('Search shows').fill('Breaking Bad');
    await page.getByRole('link', { name: /Breaking Bad/ }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Breaking Bad' })).toBeVisible();

    await page.getByRole('button', { name: 'Mark as in progress', exact: true }).click();
    await expect(page.getByRole('button', { name: 'In progress', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Marked as in progress.', { exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('button', { name: 'In progress', exact: true })).toHaveAttribute('aria-pressed', 'true');

    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'In progress', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: /Breaking Bad/ }).first()).toBeVisible();
  });

  test('marks a show in progress from a show night deck and keeps the watched action working', async ({ page }) => {
    const email = uniqueEmail('deck-progress');
    await signUp(page, 'Riley Deck', email);
    await finishOnboardingLater(page);
    await page.goto('/night/new');
    await page.getByRole('button', { name: /^Shows\b/ }).click();
    await page.getByRole('button', { name: /Start solo night/ }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/swipe$/);
    await expect(page.getByText('TV show', { exact: true }).first()).toBeVisible();

    const topTitle = async () => ((await page.locator('main .swipe-card h2').last().innerText()) || '').trim();
    const progress = page.getByText(/about 8 for a confident pick/);
    await expect(progress).toContainText('0 swipes');
    const firstTitle = await topTitle();
    await page.getByRole('button', { name: 'Mark as in progress', exact: true }).click();
    await expect.poll(topTitle).not.toBe(firstTitle);
    await expect(page.getByText('Marked as in progress.', { exact: true })).toBeVisible();
    await expect(progress).toContainText('1 swipe');
    const secondTitle = await topTitle();

    // The swipe is saved with the room and the marked show stays out of the deck after a reload.
    await page.reload();
    await expect.poll(topTitle).toBe(secondTitle);
    await expect(page.getByText(/about 8 for a confident pick/)).toContainText('1 swipe');

    // Undo removes the saved swipe, brings the show back and clears its progress count.
    await page.getByRole('button', { name: 'Undo last swipe' }).click();
    await expect.poll(topTitle).toBe(firstTitle);
    await expect(page.getByText(/about 8 for a confident pick/)).toContainText('0 swipes');
    await expect(page.getByRole('heading', { name: 'In progress', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Mark as in progress', exact: true }).click();
    await expect.poll(topTitle).not.toBe(firstTitle);
    await expect(page.getByText(/about 8 for a confident pick/)).toContainText('1 swipe');

    // The existing watched action still advances the deck and marks the show watched.
    const watchedButton = page.getByRole('button', { name: 'Already watched', exact: true });
    await expect(watchedButton).toBeEnabled();
    await watchedButton.click();
    await expect.poll(topTitle).not.toBe(secondTitle);
    await expect(page.getByText(/about 8 for a confident pick/)).toContainText('2 swipes');

    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'In progress', exact: true })).toBeVisible();
    const escapedFirst = firstTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await expect(page.getByRole('link', { name: new RegExp(escapedFirst) }).first()).toBeVisible();
    await expect(page.getByText('Watched', { exact: true }).locator('..')).toContainText('1');
  });

  test('keeps a full-catalog show summary after undo and reload', async ({ page }) => {
    const email = uniqueEmail('show-summary');
    await signUp(page, 'Riley Summary', email);
    await finishOnboardingLater(page);

    const summary = 'Silly clips and the stories behind them.';
    const otherSummary = 'A quieter second show for the deck.';
    const showDetails = (id: number, name: string, text: string, cast: string) => ({
      id,
      name,
      premiered: id === 91776 ? '2026-01-15' : '2020-01-15',
      averageRuntime: 30,
      genres: ['Comedy'],
      language: 'English',
      summary: `<p>${text}</p>`,
      rating: { average: id === 91776 ? 9.2 : 2 },
      weight: id === 91776 ? 100 : 5,
      status: 'Running',
      network: { name: 'TruTV' },
      image: { medium: '', original: '' },
      _embedded: { cast: [{ person: { name: cast } }] },
    });
    // Only full-catalog compact rows are offered to this show night.
    await page.route('**/tvmaze/browse/all-*.json', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        [91776, "Nation's Dumbest", 2026, 30, 'Comedy', 'English', 9.2, 100, ''],
        [91777, 'Other Show', 2020, 30, 'Comedy', 'English', 2, 5, ''],
      ]),
    }));
    await page.route('https://api.tvmaze.com/shows/91776*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(showDetails(91776, "Nation's Dumbest", summary, 'A Host')),
    }));
    await page.route('https://api.tvmaze.com/shows/91777*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(showDetails(91777, 'Other Show', otherSummary, 'Another Host')),
    }));

    await page.goto('/night/new');
    await page.getByRole('button', { name: /^Shows\b/ }).click();
    await page.getByRole('button', { name: /Start solo night/ }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/swipe$/);
    await expect(page.getByRole('heading', { level: 2, name: "Nation's Dumbest" })).toBeVisible();
    await expect(page.getByText(summary)).toBeVisible();
    await expect(page.getByText('No synopsis is available yet.')).toHaveCount(0);

    // Undo brings the show back to the top with its remembered summary.
    await swipeInterested(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Other Show' })).toBeVisible();
    await page.getByRole('button', { name: 'Undo last swipe' }).click();
    await expect(page.getByRole('heading', { level: 2, name: "Nation's Dumbest" })).toBeVisible();
    await expect(page.getByText(summary)).toBeVisible();
    await expect(page.getByText('No synopsis is available yet.')).toHaveCount(0);

    // Reload with the details endpoint down: the saved summary still shows at once.
    await page.unroute('https://api.tvmaze.com/shows/91776*');
    await page.route('https://api.tvmaze.com/shows/91776*', (route) => route.abort());
    await page.reload();
    await expect(page.getByRole('heading', { level: 2, name: "Nation's Dumbest" })).toBeVisible();
    await expect(page.getByText(summary)).toBeVisible();
    await expect(page.getByText('No synopsis is available yet.')).toHaveCount(0);
  });

  test('supports keyboard focus, dialog focus trap and star rating keys', async ({ page }) => {
    const email = uniqueEmail('a11y');
    await signUp(page, 'Riley Access', email);
    await finishOnboardingLater(page);

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
    await page.keyboard.press('Tab');
    const skipLink = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skipLink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();

    await page.goto('/movie/tmdb-27205');
    await expect(page.getByRole('heading', { level: 1, name: 'Inception' })).toBeVisible();
    await page.getByRole('radio', { name: '1 star' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: '2 stars' })).toBeFocused();
    await expect(page.getByRole('radio', { name: '2 stars' })).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('End');
    await expect(page.getByRole('radio', { name: '5 stars' })).toBeFocused();
    await expect(page.getByRole('radio', { name: '5 stars' })).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Home');
    await expect(page.getByRole('radio', { name: '1 star' })).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('radio', { name: '5 stars' })).toBeFocused();

    await page.goto('/profile');
    const trigger = page.getByRole('button', { name: 'Privacy & data' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'What SceneMate stores' });
    await expect(dialog).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))).toBe(true);
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('exports account data and clears local browser data', async ({ page }) => {
    const email = uniqueEmail('privacy');
    await signUp(page, 'Riley Privacy', email);
    await finishOnboardingLater(page);
    await page.goto('/profile');
    await expect(page.getByRole('heading', { level: 1, name: 'Riley Privacy' })).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export my data' }).click();
    const download = await downloadPromise;
    const exportPath = await download.path();
    expect(exportPath).toBeTruthy();
    const exported = JSON.parse(fs.readFileSync(exportPath as string, 'utf8'));
    expect(exported).toMatchObject({ app: 'SceneMate', formatVersion: 2, account: { email } });
    expect(exported.profile.id).toBeTruthy();
    expect(exported.pushSubscriptions).toEqual([]);
    expect(exported.browser).toEqual({ notificationsEnabled: false, pendingOfflineSwipes: [] });

    await page.getByRole('button', { name: 'Privacy & data' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'In this browser' })).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'In local demo mode' })).toBeVisible();
    await expect(dialog.getByText(/Nothing is sent to Supabase/)).toBeVisible();

    await dialog.getByRole('button', { name: 'Clear browser data' }).click();
    await expect(dialog.getByText(/You will be signed out/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Clear data' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', { name: 'Create my account' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('scenemate.demo.db.v1'))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('scenemate.demo.session.v1'))).toBeNull();
  });

  test('opens legal and trust pages from landing, app footer and privacy dialog', async ({ page }) => {
    await page.goto('/terms');
    await expect(page).toHaveURL(/\/terms$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeVisible();

    const legalNav = page.getByRole('navigation', { name: 'Legal and trust' });
    await legalNav.getByRole('link', { name: 'Privacy policy' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible();
    await legalNav.getByRole('link', { name: 'Cookies and storage' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Cookies and storage' })).toBeVisible();
    await legalNav.getByRole('link', { name: 'TMDB attribution' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'TMDB attribution' })).toBeVisible();
    await expect(page.getByText('This product uses the TMDB API but is not endorsed or certified by TMDB.').first()).toBeVisible();
    await legalNav.getByRole('link', { name: 'Contact' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Contact' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open a support issue' })).toHaveAttribute('href', 'https://github.com/IcySilver23/scenemate/issues');
    await page.getByRole('link', { name: 'Back to SceneMate' }).click();
    await expect(page.getByRole('button', { name: 'Create my account' })).toBeVisible();

    await page.locator('footer').getByRole('link', { name: 'Privacy policy' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to SceneMate' }).click();

    await enterDemoCouple(page);
    await page.locator('footer').getByRole('link', { name: 'Terms of use' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to SceneMate' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();

    await page.goto('/profile');
    await page.getByRole('button', { name: 'Privacy & data' }).click();
    const dialog = page.getByRole('dialog', { name: 'What SceneMate stores' });
    await expect(dialog.getByRole('navigation', { name: 'Legal and trust in dialog' })).toBeVisible();
    await dialog.getByRole('link', { name: 'Cookies and storage' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Cookies and storage' })).toBeVisible();
  });

  test('records a sanitized browser error report without sending in demo mode', async ({ page }) => {
    await enterDemoCouple(page);
    const reports = await page.evaluate(() => {
      window.dispatchEvent(new ErrorEvent('error', {
        error: new Error('Boom for user@example.com password=secret'),
        message: 'Boom for user@example.com password=secret',
      }));
      return JSON.parse(localStorage.getItem('scenemate.errors.v1') || '[]');
    });
    expect(reports.length).toBeGreaterThan(0);
    const report = reports[reports.length - 1];
    expect(report).toMatchObject({ source: 'window', name: 'Error' });
    expect(report.message).toContain('[email]');
    expect(report.message).not.toContain('user@example.com');
    expect(report.message).not.toContain('secret');
    expect(report.route).not.toContain('?');
  });

  test('shows a clear message and records the error when live TMDB calls are down', async ({ page }) => {
    await page.route('**/api/tmdb/configuration', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ images: { secure_base_url: 'https://image.tmdb.org/t/p/' } }),
    }));
    await page.route(/\/api\/tmdb\/movie\/999999(\?|$)/, (route) => route.fulfill({
      status: 503,
      contentType: 'application/json',
      headers: { 'Retry-After': '30' },
      body: JSON.stringify({ error: 'The movie service is temporarily unavailable. Try again soon.' }),
    }));
    await enterDemoCouple(page);
    await page.goto('/movie/tmdb-999999');
    await expect(page.getByRole('heading', { name: 'We could not find that title' })).toBeVisible();
    await expect(page.getByText('The movie service is temporarily unavailable. Try again soon.')).toBeVisible();
    const reports = await page.evaluate(() => JSON.parse(localStorage.getItem('scenemate.errors.v1') || '[]'));
    expect(reports.some((item: { source?: string; context?: { status?: number } }) => item.source === 'movie-service' && item.context?.status === 503)).toBe(true);
  });

  test('shows the store-style install guide with app screenshots', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Install app' }).click();
    const dialog = page.getByRole('dialog', { name: 'Install SceneMate' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Full-screen app', { exact: true })).toBeVisible();

    for (const name of ['SceneMate home screen on a phone', 'SceneMate swipe deck on a phone', 'SceneMate home screen on a large screen']) {
      const image = dialog.getByRole('img', { name });
      await image.scrollIntoViewIfNeeded();
      await expect(image).toHaveAttribute('src', /\/screenshots\//);
      await expect.poll(() => image.evaluate((element) => {
        const img = element as HTMLImageElement;
        return img.complete && img.naturalWidth > 0;
      })).toBe(true);
    }

    await dialog.getByRole('button', { name: 'Got it' }).click();
    await expect(dialog).toHaveCount(0);

    await enterDemoCouple(page);
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Install SceneMate' })).toBeVisible();
    await page.getByRole('button', { name: 'Show install steps' }).click();
    await expect(page.getByRole('dialog', { name: 'Install SceneMate' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Install SceneMate' }).getByRole('img', { name: 'SceneMate home screen on a phone' })).toBeVisible();
  });

  test('shows the install banner, hides it after dismissal and uses a native prompt', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Install app' })).toBeVisible();
    const banner = page.getByRole('region', { name: 'Install SceneMate' });
    await expect(banner).toHaveCount(0);

    const firePrompt = () => page.evaluate(() => {
      const promptEvent = new Event('beforeinstallprompt', { cancelable: true });
      Object.defineProperty(promptEvent, 'prompt', { value: async () => undefined });
      Object.defineProperty(promptEvent, 'userChoice', { value: Promise.resolve({ outcome: 'accepted', platform: 'web' }) });
      window.dispatchEvent(promptEvent);
    });

    await firePrompt();
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: 'Install app' }).click();
    await expect(banner).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Install app' })).toHaveCount(0);

    await page.reload();
    await firePrompt();
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: 'Dismiss install prompt' }).click();
    await expect(banner).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('scenemate.install.dismissed.v1'))).toBe('1');
    await firePrompt();
    await expect(banner).toHaveCount(0);
  });

  test('shows an offline start screen for signed-out visitors and clears on reconnect', async ({ page, context }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Create my account' })).toBeVisible();

    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(page.getByRole('heading', { name: 'SceneMate opened offline.' })).toBeVisible();
    await expect(page.getByText(/Saved pages and queued swipes stay on this device/)).toBeVisible();

    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('status')).toContainText('Still offline.');

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByRole('heading', { name: 'SceneMate opened offline.' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Create my account' })).toBeVisible();
  });

  test('keeps the long Edit profile dialog inside the viewport and scrolls to save', async ({ page }) => {
    await enterDemoCouple(page);
    await page.goto('/profile');
    await page.getByRole('button', { name: 'Edit profile & preferences' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Tune your taste' });
    await expect(dialog).toBeVisible();

    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height + 1);
    expect(await dialog.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);

    const save = dialog.getByRole('button', { name: 'Save changes' });
    await save.scrollIntoViewIfNeeded();
    await expect(save).toBeVisible();
    const saveBox = await save.boundingBox();
    expect(saveBox).not.toBeNull();
    expect(saveBox!.y + saveBox!.height).toBeLessThanOrEqual(viewport!.height + 1);
  });

  test('does not save an evaluation log when only one partner has opted in', async ({ page }) => {
    await enterDemoCouple(page);
    await page.goto('/profile');
    const alexSwitch = page.getByRole('switch', { name: /Share anonymous session logs/ });
    await expect(alexSwitch).toHaveAttribute('aria-checked', 'false');
    await alexSwitch.click();
    await expect(alexSwitch).toHaveAttribute('aria-checked', 'true');

    await page.goto('/night/new');
    await page.getByRole('button', { name: /Same device/ }).click();
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/lobby$/);
    const sessionId = new URL(page.url()).pathname.split('/')[2];
    await page.getByRole('button', { name: 'Start swiping together' }).click();
    await expect(page).toHaveURL(/\/swipe$/);

    await expect(page.getByText(/Alex.s turn/)).toBeVisible();
    await swipeInterested(page);
    await page.getByRole('button', { name: /Pass device to Sam/ }).click();
    await expect(page.getByText(/Sam.s turn/)).toBeVisible();
    await swipeInterested(page);

    await page.getByRole('button', { name: /Decide now/ }).click();
    await expect(page).toHaveURL(/\/reveal$/);
    await dismissRevealCurtain(page);
    await page.getByRole('button', { name: /Let.s watch it/ }).click();
    await expect(page.getByRole('button', { name: /Sam, let.s watch it/ })).toBeVisible();
    await page.getByRole('button', { name: /Sam, let.s watch it/ }).click();
    await expect(page.getByText('Confirmed for tonight')).toBeVisible();

    const state = await page.evaluate((id) => {
      const raw = localStorage.getItem('scenemate.demo.db.v1');
      const db = raw ? JSON.parse(raw) : null;
      const session = db?.sessions?.[id];
      return {
        alexConsent: Boolean(db?.accounts?.['demo-user-alex']?.evaluationConsent),
        samConsent: Boolean(db?.accounts?.['demo-user-sam']?.evaluationConsent),
        status: session?.status,
        hasLog: Boolean(session?.evaluationLog),
      };
    }, sessionId);

    expect(state).toEqual({
      alexConsent: true,
      samConsent: false,
      status: 'confirmed',
      hasLog: false,
    });
  });

  test('stores anonymous evaluation logs only with both partners opted in and removes them on opt-out', async ({ page, context }) => {
    await enterDemoCouple(page);
    const page2 = await context.newPage();
    await signOut(page2);
    await signIn(page2, 'demo.sam@scenemate.app', 'scenemate-demo');

    await setDemoSessionUser(page2, 'demo-user-sam');
    await page2.goto('/profile');
    await expect(page2.getByRole('heading', { level: 1, name: 'Sam' })).toBeVisible();
    const samSwitch = page2.getByRole('switch', { name: /Share anonymous session logs/ });
    await expect(samSwitch).toHaveAttribute('aria-checked', 'false');
    await samSwitch.click();
    await expect(samSwitch).toHaveAttribute('aria-checked', 'true');

    await setDemoSessionUser(page, 'demo-user-alex');
    await page.goto('/profile');
    await expect(page.getByRole('heading', { level: 1, name: 'Alex' })).toBeVisible();
    const alexSwitch = page.getByRole('switch', { name: /Share anonymous session logs/ });
    await expect(alexSwitch).toHaveAttribute('aria-checked', 'false');
    await alexSwitch.click();
    await expect(alexSwitch).toHaveAttribute('aria-checked', 'true');

    await page.goto('/night/new');
    await page.getByRole('button', { name: /Two devices/ }).click();
    await page.getByRole('button', { name: /^Create (movie night room|room)$/ }).click();
    await expect(page).toHaveURL(/\/night\/[^/]+\/lobby$/);
    const sessionId = new URL(page.url()).pathname.split('/')[2];
    const lobbyUrl = page.url();

    await setDemoSessionUser(page2, 'demo-user-sam');
    await page2.goto(lobbyUrl);
    await expect(page2.getByRole('button', { name: /I.m ready/ })).toBeVisible();
    await page2.getByRole('button', { name: /I.m ready/ }).click();
    await Promise.all([
      page.waitForURL(/\/swipe$/),
      page2.waitForURL(/\/swipe$/),
    ]);

    // One undo by Alex must show up in the evaluation log.
    await swipeInterested(page);
    await page.getByRole('button', { name: 'Undo last swipe' }).click();
    await expect(page.getByRole('button', { name: 'Undo last swipe' })).toBeDisabled();
    await swipeInterested(page);
    await swipeInterested(page2);
    await page2.getByRole('button', { name: /Decide now/ }).click();
    await Promise.all([
      page.waitForURL(/\/reveal$/),
      page2.waitForURL(/\/reveal$/),
    ]);
    await dismissRevealCurtain(page);
    await dismissRevealCurtain(page2);
    await page.getByRole('button', { name: /Let.s watch it/ }).click();
    await expect(page2.getByText('Alex confirmed', { exact: true })).toBeVisible();
    await page2.getByRole('button', { name: /Let.s watch it/ }).click();
    await expect(page.getByText('Confirmed for tonight')).toBeVisible();
    await expect(page2.getByText('Confirmed for tonight')).toBeVisible();

    const stored = await page.evaluate((id) => {
      const raw = localStorage.getItem('scenemate.demo.db.v1');
      const db = raw ? JSON.parse(raw) : null;
      const log = db?.sessions?.[id]?.evaluationLog;
      return log ? { log, raw: JSON.stringify(log) } : null;
    }, sessionId);
    expect(stored).not.toBeNull();
    expect(stored!.log).toMatchObject({
      version: 1,
      sessionId,
      mode: 'couple',
      memberCount: 2,
      status: 'confirmed',
      topPickChosen: true,
      undoCount: 1,
    });
    expect(Array.isArray(stored!.log.swipes)).toBe(true);
    expect(typeof stored!.log.timeToPickMs).toBe('number');
    expect(stored!.raw).not.toContain('demo-user-alex');
    expect(stored!.raw).not.toContain('demo-user-sam');
    expect(stored!.raw).not.toContain('ROOM');

    // Turning consent off as either partner removes the evaluation log from the room.
    await setDemoSessionUser(page, 'demo-user-alex');
    await page.goto('/profile');
    const alexSwitchAfter = page.getByRole('switch', { name: /Share anonymous session logs/ });
    await expect(alexSwitchAfter).toHaveAttribute('aria-checked', 'true');
    await alexSwitchAfter.click();
    await expect(alexSwitchAfter).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByText('Anonymous session logs are off.')).toBeVisible();

    await expect.poll(async () => page.evaluate((id) => {
      const raw = localStorage.getItem('scenemate.demo.db.v1');
      const db = raw ? JSON.parse(raw) : null;
      return Boolean(db?.sessions?.[id]?.evaluationLog);
    }, sessionId)).toBe(false);
  });
});

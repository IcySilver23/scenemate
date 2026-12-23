import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dismissInstallBanner,
  getInstallSnapshot,
  initInstallPrompt,
  promptInstall,
  resetInstallPromptForTests,
  subscribeInstall,
} from './installPrompt';

interface PromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function fireBeforeInstallPrompt(outcome: 'accepted' | 'dismissed' = 'accepted') {
  let prompted = 0;
  const event = new Event('beforeinstallprompt', { cancelable: true }) as PromptEvent;
  event.prompt = async () => { prompted += 1; };
  event.userChoice = Promise.resolve({ outcome, platform: 'web' });
  window.dispatchEvent(event);
  return { event, prompted: () => prompted };
}

beforeEach(() => {
  resetInstallPromptForTests();
  initInstallPrompt();
});

afterEach(() => {
  resetInstallPromptForTests();
});

describe('install prompt state', () => {
  it('captures beforeinstallprompt and resolves a native install', async () => {
    expect(getInstallSnapshot().canNativeInstall).toBe(false);
    const { event, prompted } = fireBeforeInstallPrompt('accepted');
    expect(event.defaultPrevented).toBe(true);
    expect(getInstallSnapshot().canNativeInstall).toBe(true);

    await expect(promptInstall()).resolves.toBe('accepted');
    expect(prompted()).toBe(1);
    expect(getInstallSnapshot().canNativeInstall).toBe(false);
    expect(getInstallSnapshot().installed).toBe(true);
  });

  it('returns dismissed and clears the captured prompt', async () => {
    fireBeforeInstallPrompt('dismissed');
    await expect(promptInstall()).resolves.toBe('dismissed');
    expect(getInstallSnapshot().canNativeInstall).toBe(false);
    expect(getInstallSnapshot().installed).toBe(false);
    await expect(promptInstall()).resolves.toBe('unavailable');
  });

  it('persists banner dismissal and notifies subscribers', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeInstall(listener);
    expect(getInstallSnapshot().dismissed).toBe(false);

    dismissInstallBanner();
    expect(getInstallSnapshot().dismissed).toBe(true);
    expect(localStorage.getItem('scenemate.install.dismissed.v1')).toBe('1');
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });

  it('marks the app installed when appinstalled fires', () => {
    fireBeforeInstallPrompt('accepted');
    window.dispatchEvent(new Event('appinstalled'));
    const snapshot = getInstallSnapshot();
    expect(snapshot.installed).toBe(true);
    expect(snapshot.canNativeInstall).toBe(false);
  });
});

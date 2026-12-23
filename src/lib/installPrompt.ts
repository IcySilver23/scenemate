export type InstallPlatform = 'ios' | 'android' | 'desktop' | 'other';
export type InstallPromptOutcome = 'accepted' | 'dismissed' | 'unavailable';

export interface InstallSnapshot {
  /** A native browser install prompt is waiting to be shown. */
  canNativeInstall: boolean;
  /** SceneMate is running as an installed app, or was installed in this session. */
  installed: boolean;
  /** The user hid the landing install banner on this device. */
  dismissed: boolean;
  platform: InstallPlatform;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'scenemate.install.dismissed.v1';

let initialized = false;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let dismissed = false;
let mediaQuery: MediaQueryList | null = null;
let snapshot: InstallSnapshot | null = null;
const listeners = new Set<() => void>();

function hasDom(): boolean {
  return typeof window !== 'undefined' && typeof window.addEventListener === 'function';
}

function readDismissed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function detectPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  const touchMac = /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  if (/iPad|iPhone|iPod/i.test(ua) || touchMac) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) return 'desktop';
  return 'other';
}

export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  } catch {
    // matchMedia can be unavailable or blocked.
  }
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

function buildSnapshot(): InstallSnapshot {
  return {
    canNativeInstall: Boolean(deferredPrompt),
    installed: installed || isStandaloneApp(),
    dismissed,
    platform: detectPlatform(),
  };
}

function emit(): void {
  snapshot = buildSnapshot();
  listeners.forEach((listener) => listener());
}

function handleBeforeInstallPrompt(event: Event): void {
  event.preventDefault();
  deferredPrompt = event as BeforeInstallPromptEvent;
  emit();
}

function handleAppInstalled(): void {
  deferredPrompt = null;
  installed = true;
  emit();
}

function handleDisplayModeChange(): void {
  if (isStandaloneApp()) installed = true;
  emit();
}

/** Starts listening for the browser install prompt. Safe to call more than once. */
export function initInstallPrompt(): void {
  if (initialized || !hasDom()) return;
  initialized = true;
  installed = installed || isStandaloneApp();
  dismissed = readDismissed();
  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);
  try {
    mediaQuery = window.matchMedia?.('(display-mode: standalone)') || null;
    mediaQuery?.addEventListener?.('change', handleDisplayModeChange);
  } catch {
    mediaQuery = null;
  }
  emit();
}

export function subscribeInstall(listener: () => void): () => void {
  initInstallPrompt();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getInstallSnapshot(): InstallSnapshot {
  initInstallPrompt();
  if (!snapshot) snapshot = buildSnapshot();
  return snapshot;
}

/** Shows the browser install prompt when it is available. */
export async function promptInstall(): Promise<InstallPromptOutcome> {
  initInstallPrompt();
  const promptEvent = deferredPrompt;
  if (!promptEvent) return 'unavailable';
  deferredPrompt = null;
  emit();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      installed = true;
      emit();
    }
    return choice.outcome;
  } catch {
    return 'unavailable';
  }
}

/** Hides the landing install banner on this device. */
export function dismissInstallBanner(): void {
  dismissed = true;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // Storage can be blocked. The banner still hides for this page view.
  }
  emit();
}

/** Test helper: removes listeners, storage and captured prompt state. */
export function resetInstallPromptForTests(): void {
  if (hasDom()) {
    window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.removeEventListener('appinstalled', handleAppInstalled);
    try {
      mediaQuery?.removeEventListener?.('change', handleDisplayModeChange);
    } catch {
      // Ignore media query cleanup failures.
    }
  }
  initialized = false;
  deferredPrompt = null;
  installed = false;
  dismissed = false;
  mediaQuery = null;
  snapshot = null;
  listeners.clear();
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(DISMISS_KEY);
  } catch {
    // Ignore storage cleanup failures.
  }
}

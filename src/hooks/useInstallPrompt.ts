import { useState, useSyncExternalStore } from 'react';
import {
  dismissInstallBanner,
  getInstallSnapshot,
  promptInstall,
  subscribeInstall,
  type InstallSnapshot,
} from '../lib/installPrompt';

export function useInstallPrompt(): InstallSnapshot & {
  promptInstall: typeof promptInstall;
  dismissInstallBanner: typeof dismissInstallBanner;
} {
  const snapshot = useSyncExternalStore(subscribeInstall, getInstallSnapshot, getInstallSnapshot);
  return { ...snapshot, promptInstall, dismissInstallBanner };
}

/** Shared install action: native prompt when possible, store-style guide otherwise. */
export function useInstallAction() {
  const prompt = useInstallPrompt();
  const [guideOpen, setGuideOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function install() {
    if (busy) return;
    if (!prompt.canNativeInstall) {
      setGuideOpen(true);
      return;
    }
    setBusy(true);
    try {
      const result = await prompt.promptInstall();
      if (result === 'unavailable') setGuideOpen(true);
    } finally {
      setBusy(false);
    }
  }

  return { ...prompt, guideOpen, setGuideOpen, busy, install };
}

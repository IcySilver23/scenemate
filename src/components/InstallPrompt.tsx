import { useState } from 'react';
import { Check, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { Modal, Spinner } from './Ui';
import { useInstallAction, useInstallPrompt } from '../hooks/useInstallPrompt';
import type { InstallPlatform } from '../lib/installPrompt';

const BASE = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;

export const INSTALL_SCREENSHOTS = [
  { src: `${BASE}screenshots/home-mobile.png`, width: 390, height: 844, label: 'SceneMate home screen on a phone', caption: 'Home' },
  { src: `${BASE}screenshots/swipe-mobile.png`, width: 390, height: 844, label: 'SceneMate swipe deck on a phone', caption: 'Swipe' },
  { src: `${BASE}screenshots/home-wide.png`, width: 1280, height: 720, label: 'SceneMate home screen on a large screen', caption: 'Desktop' },
];

const BENEFITS = [
  { icon: Smartphone, title: 'Full-screen app', text: 'Opens from your home screen without browser bars.' },
  { icon: WifiOff, title: 'Offline ready', text: 'Saved pages and queued swipes work without a signal.' },
  { icon: Check, title: 'No store needed', text: 'Install straight from your browser in a few taps.' },
];

function stepsFor(platform: InstallPlatform, canNativeInstall: boolean): string[] {
  if (canNativeInstall) {
    return ['Tap Install app below, then confirm in the browser prompt.', 'SceneMate opens from your home screen or app list.'];
  }
  if (platform === 'ios') {
    return [
      'Open this page in Safari on your iPhone or iPad.',
      'Tap Share in the toolbar.',
      'Tap Add to Home Screen, then tap Add.',
    ];
  }
  if (platform === 'android') {
    return [
      'Open the browser menu (three dots).',
      'Tap Install app or Add to Home screen.',
      'Confirm to add SceneMate to your home screen.',
    ];
  }
  return [
    'Look for the install icon in the address bar, or open the browser menu.',
    'Choose Install SceneMate. In Chrome or Edge it is under Cast, save and share.',
    'Confirm to add SceneMate to your desktop or app list.',
  ];
}

function InstallGuideBody({ onClose }: { onClose: () => void }) {
  const { installed, canNativeInstall, platform, promptInstall } = useInstallPrompt();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'accepted' | 'dismissed' | 'unavailable' | null>(null);
  const steps = stepsFor(platform, canNativeInstall);

  async function handleInstall() {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const outcome = await promptInstall();
      setResult(outcome);
    } finally {
      setBusy(false);
    }
  }

  const isInstalled = installed || result === 'accepted';

  return (
    <div className="space-y-4">
      <p className="text-[12.5px] leading-relaxed text-muted">
        Add SceneMate to your home screen for a full-screen app. It opens in one tap and keeps saved pages ready offline.
      </p>

      <div className="no-scrollbar -mx-1 flex items-start gap-3 overflow-x-auto px-1 pb-1">
        {INSTALL_SCREENSHOTS.map((shot) => (
          <figure key={shot.src} className="w-[128px] shrink-0 sm:w-[136px]">
            <div className="overflow-hidden rounded-xl border border-white/10 bg-surface shadow-lg">
              <img
                src={shot.src}
                width={shot.width}
                height={shot.height}
                alt={shot.label}
                loading="lazy"
                decoding="async"
                className="aspect-[9/16] w-full object-cover object-top"
              />
            </div>
            <figcaption className="mt-1.5 text-center text-[10.5px] font-semibold text-faint">{shot.caption}</figcaption>
          </figure>
        ))}
      </div>

      <ul className="grid gap-2 sm:grid-cols-3">
        {BENEFITS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3">
            <span className="mb-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-brand/15 text-brand"><Icon size={14} /></span>
            <p className="text-[12px] font-bold text-cream">{title}</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{text}</p>
          </li>
        ))}
      </ul>

      {isInstalled ? (
        <div role="status" className="notice flex items-start gap-2 border-mint/25 bg-mint/10 text-mint">
          <Check size={15} className="mt-0.5 shrink-0" />
          <span>SceneMate is installed on this device. Open it from your home screen or app list.</span>
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
            <p className="eyebrow mb-2">How to install</p>
            <ol className="list-decimal space-y-1.5 pl-5 text-[12.5px] leading-relaxed text-cream/80">
              {steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
          </div>
          {result === 'dismissed' && (
            <p role="status" className="text-[12px] leading-relaxed text-amber">The install prompt closed. You can try again from the browser menu.</p>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2.5">
        {!isInstalled && canNativeInstall && (
          <button type="button" onClick={() => void handleInstall()} disabled={busy} className="btn btn-primary">
            {busy ? <Spinner className="h-4 w-4" /> : <Download size={15} />} Install app
          </button>
        )}
        <button type="button" onClick={onClose} className="btn btn-secondary">
          {isInstalled ? 'Close' : canNativeInstall ? 'Not now' : 'Got it'}
        </button>
      </div>
    </div>
  );
}

export function InstallGuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} eyebrow="SceneMate app" title="Install SceneMate" wide>
      {open && <InstallGuideBody onClose={onClose} />}
    </Modal>
  );
}

/** Header button that prompts install or opens the guide. Hidden when already installed. */
export function InstallTrigger({ className = 'btn btn-secondary btn-sm', label = 'Install app' }: { className?: string; label?: string }) {
  const action = useInstallAction();
  if (action.installed) return null;
  return (
    <>
      <button type="button" onClick={() => void action.install()} disabled={action.busy} className={className}>
        {action.busy ? <Spinner className="h-3.5 w-3.5" /> : <Download size={14} />} {action.busy ? 'Opening…' : label}
      </button>
      <InstallGuideModal open={action.guideOpen} onClose={() => action.setGuideOpen(false)} />
    </>
  );
}

/** Landing banner shown until the user installs or dismisses it. */
export function InstallBanner({ className = '' }: { className?: string }) {
  const action = useInstallAction();
  const showBanner = !action.installed && !action.dismissed && (action.canNativeInstall || action.platform === 'ios' || action.guideOpen);

  async function handleInstall() {
    if (action.canNativeInstall) {
      await action.install();
      return;
    }
    action.setGuideOpen(true);
  }

  return (
    <>
      {showBanner && (
        <section
          aria-label="Install SceneMate"
          className={`flex flex-col gap-3 rounded-2xl border border-brand/25 bg-brand/[0.07] p-3.5 sm:flex-row sm:items-center sm:justify-between ${className}`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <img src={`${BASE}icons/icon-192.png`} alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-xl border border-white/10" />
            <div className="min-w-0">
              <p className="eyebrow mb-0.5">Get the app</p>
              <p className="text-[13px] font-bold text-cream">Install SceneMate</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">One tap from your home screen. Works offline and feels like a native app.</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => void handleInstall()} disabled={action.busy} className="btn btn-primary btn-sm">
              {action.busy ? <Spinner className="h-3.5 w-3.5" /> : action.canNativeInstall ? <Download size={14} /> : <Share size={14} />}
              {action.busy ? 'Opening…' : action.canNativeInstall ? 'Install app' : 'How to install'}
            </button>
            <button
              type="button"
              onClick={() => action.dismissInstallBanner()}
              aria-label="Dismiss install prompt"
              className="btn btn-ghost btn-icon !h-8 !w-8"
            >
              <X size={15} />
            </button>
          </div>
        </section>
      )}
      <InstallGuideModal open={action.guideOpen} onClose={() => action.setGuideOpen(false)} />
    </>
  );
}

/** Profile page card with install state and the guide. */
export function InstallCard() {
  const action = useInstallAction();
  return (
    <section className="panel p-5">
      <div className="flex items-start gap-3">
        <img src={`${BASE}icons/icon-192.png`} alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-xl border border-white/10" />
        <div className="min-w-0">
          <p className="eyebrow mb-1.5">Get the app</p>
          <h2 className="font-display text-[1.45rem] font-medium leading-tight tracking-[-0.02em] text-cream">Install SceneMate</h2>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            {action.installed
              ? 'SceneMate is installed on this device. Open it from your home screen or app list.'
              : 'Add SceneMate to your home screen. It opens full screen and keeps saved pages and movie and show nights ready offline.'}
          </p>
        </div>
      </div>
      {action.installed ? (
        <p className="badge badge-mint mt-4"><Check size={11} /> Installed on this device</p>
      ) : (
        <button type="button" onClick={() => void action.install()} disabled={action.busy} className="btn btn-primary btn-sm mt-4 w-full">
          {action.busy ? <Spinner className="h-3.5 w-3.5" /> : <Download size={14} />}
          {action.busy ? 'Opening…' : action.canNativeInstall ? 'Install app' : 'Show install steps'}
        </button>
      )}
      <InstallGuideModal open={action.guideOpen} onClose={() => action.setGuideOpen(false)} />
    </section>
  );
}

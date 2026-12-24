import { useState } from 'react';
import { RotateCw, WifiOff } from 'lucide-react';
import { LogoMark } from './Logo';

/**
 * Shown when the app opens offline and nobody is signed in on this device.
 * Disappears as soon as the browser reports a connection again.
 */
export function OfflineStartScreen() {
  const [stillOffline, setStillOffline] = useState(false);

  function tryAgain() {
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      window.location.reload();
      return;
    }
    setStillOffline(true);
  }

  return (
    <div className="app-shell relative flex min-h-[100dvh] flex-col overflow-hidden">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 top-[-160px] h-[460px] w-[460px] rounded-full bg-amber/[0.08] blur-[120px]" />
        <div className="absolute right-[-140px] bottom-[-120px] h-[420px] w-[420px] rounded-full bg-brand/[0.08] blur-[120px]" />
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-[520px] flex-1 flex-col px-5 py-6 sm:px-8">
        <header className="flex items-center gap-2.5">
          <LogoMark size={32} />
          <span className="font-display text-[1.2rem] font-medium tracking-[-0.02em] text-cream">SceneMate</span>
        </header>

        <main id="main-content" tabIndex={-1} className="flex flex-1 items-center py-10">
          <section className="panel w-full p-6 sm:p-8" aria-labelledby="offline-start-title">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber/25 bg-amber/10 text-amber">
              <WifiOff size={22} />
            </span>
            <p className="eyebrow mt-5">Offline start</p>
            <h1 id="offline-start-title" className="font-display mt-2 text-balance text-[2rem] font-medium leading-[1.04] tracking-[-0.03em] text-cream sm:text-[2.35rem]">
              SceneMate opened offline.
            </h1>
            <p className="mt-3 text-[13px] leading-relaxed text-muted">
              You need a connection to sign in, load movie and show details, or sync nights. Saved pages and queued swipes stay on this device.
            </p>
            <p className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5 text-[12px] leading-relaxed text-cream/80">
              Tip: open SceneMate once while online after you install it, so this device saves the pages you need.
            </p>

            {stillOffline && (
              <p role="status" className="notice mt-4 border-amber/25 bg-amber/10 text-amber">
                Still offline. Check Wi-Fi or mobile data, then try again.
              </p>
            )}

            <button type="button" onClick={tryAgain} className="btn btn-primary btn-block mt-5">
              <RotateCw size={16} /> Try again
            </button>

            <p className="mt-4 text-center text-[11.5px] leading-relaxed text-faint">
              Already signed in? Open SceneMate from your home screen or app list to use saved pages.
            </p>
          </section>
        </main>

        <footer className="border-t border-white/[0.06] pt-4 text-center text-[11px] leading-relaxed text-faint">
          <p>Reconnect and this screen clears by itself.</p>
        </footer>
      </div>
    </div>
  );
}

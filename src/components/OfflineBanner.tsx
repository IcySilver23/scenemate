import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineBanner({ className = '' }: { className?: string }) {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-start justify-center gap-2 rounded-2xl border border-amber/30 bg-amber/15 px-4 py-2.5 text-center text-[12px] leading-relaxed text-cream ${className}`}
    >
      <WifiOff size={14} className="mt-0.5 shrink-0 text-amber" />
      <span><strong className="font-bold">You’re offline.</strong> Cached pages still work. Solo and two-device swipes save here and sync when you reconnect. Sign-in and live movie search need a connection.</span>
    </div>
  );
}

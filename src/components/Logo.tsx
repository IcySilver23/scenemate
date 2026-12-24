import { useId } from 'react';
import { Link } from 'react-router-dom';

export function LogoMark({ size = 34 }: { size?: number }) {
  const gradientId = `sm-logo-grad-${useId().replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="13" y1="16" x2="51" y2="48">
          <stop stopColor="#ff6a94" />
          <stop offset="1" stopColor="#8b6cff" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill="#121218" />
      <rect x="13" y="16" width="21" height="32" rx="7" fill={`url(#${gradientId})`} transform="rotate(-8 23 32)" />
      <rect x="30" y="16" width="21" height="32" rx="7" fill={`url(#${gradientId})`} transform="rotate(8 41 32)" />
      <circle cx="26" cy="30" r="2.4" fill="#0b0b10" />
      <circle cx="38" cy="30" r="2.4" fill="#0b0b10" />
      <path d="M25 39c3 3.2 11 3.2 14 0" fill="none" stroke="#0b0b10" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className = '', showWord = true, to = '/' }: { className?: string; showWord?: boolean; to?: string }) {
  return (
    <Link to={to} className={`inline-flex items-center gap-2.5 ${className}`} aria-label="SceneMate home">
      <LogoMark size={34} />
      {showWord && (
        <span className="font-display text-[1.42rem] font-semibold leading-none tracking-[-0.025em] text-cream">
          Scene<span className="text-brand">Mate</span>
        </span>
      )}
    </Link>
  );
}

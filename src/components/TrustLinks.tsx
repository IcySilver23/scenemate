import { NavLink } from 'react-router-dom';

export const TRUST_LINKS = [
  { to: '/terms', label: 'Terms of use' },
  { to: '/privacy', label: 'Privacy policy' },
  { to: '/storage', label: 'Cookies and storage' },
  { to: '/tmdb-attribution', label: 'TMDB attribution' },
  { to: '/contact', label: 'Contact' },
] as const;

interface TrustLinksProps {
  className?: string;
  linkClassName?: string;
  ariaLabel?: string;
}

/** Shared footer and dialog links to the public legal and trust pages. */
export function TrustLinks({
  className = '',
  linkClassName = 'inline-flex min-h-8 items-center text-muted underline decoration-white/20 underline-offset-4 transition-colors hover:text-cream hover:decoration-brand',
  ariaLabel = 'Legal and trust',
}: TrustLinksProps) {
  return (
    <nav aria-label={ariaLabel} className={className}>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
        {TRUST_LINKS.map(({ to, label }) => (
          <li key={to}>
            <NavLink
              to={to}
              className={({ isActive }) => `${linkClassName} ${isActive ? 'text-cream' : ''}`}
            >
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

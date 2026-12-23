import { useEffect, useRef } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bookmark, ChevronLeft, Compass, HeartHandshake, History, Home, LogIn, SearchX, Sparkles, UserRound, X, CheckCircle2, AlertCircle, Info,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { rememberRedirect } from '../lib/authRedirect';
import { Logo, LogoMark } from './Logo';
import { OfflineBanner } from './OfflineBanner';
import { Avatar, Spinner } from './Ui';
import { TRUST_LINKS, TrustLinks } from './TrustLinks';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/discover', label: 'Discover', icon: Compass },
  { to: '/watchlist', label: 'Watchlist', icon: Bookmark },
  { to: '/history', label: 'History', icon: History },
  { to: '/couple', label: 'Couple', icon: HeartHandshake },
  { to: '/profile', label: 'Profile', icon: UserRound },
];

const MOBILE_NAV = NAV_ITEMS.slice(0, 5);

const ROUTE_TITLES: [RegExp, string][] = [
  [/^\/$/, 'Home'],
  [/^\/discover/, 'Discover'],
  [/^\/movie\//, 'Movie details'],
  [/^\/watchlist/, 'Watchlist'],
  [/^\/history/, 'History'],
  [/^\/couple/, 'Couple'],
  [/^\/profile/, 'Profile'],
  [/^\/night\/new/, 'Movie night setup'],
  [/^\/night\/.*\/lobby/, 'Movie night lobby'],
  [/^\/night\/.*\/swipe/, 'Movie night'],
  [/^\/night\/.*\/reveal/, 'Tonight’s pick'],
  [/^\/terms\/?$/, 'Terms of use'],
  [/^\/privacy\/?$/, 'Privacy policy'],
  [/^\/storage\/?$/, 'Cookies and storage'],
  [/^\/tmdb-attribution\/?$/, 'TMDB attribution'],
  [/^\/contact\/?$/, 'Contact'],
];

function usePageChrome(mainRef: React.RefObject<HTMLElement | null>) {
  const location = useLocation();
  useEffect(() => {
    const match = ROUTE_TITLES.find(([pattern]) => pattern.test(location.pathname));
    document.title = match ? `${match[1]} · SceneMate` : 'SceneMate';
    if (location.pathname !== '/') mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname, mainRef]);
  return location;
}

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { booting, user } = useApp();
  const location = useLocation();
  if (booting) {
    return (
      <div className="app-shell flex min-h-[100dvh] flex-col items-center justify-center gap-4">
        <LogoMark size={52} />
        <Spinner className="h-5 w-5 text-brand" />
      </div>
    );
  }
  if (!user) {
    rememberRedirect(location.pathname + location.search + location.hash);
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export function Toasts() {
  const { notifications, dismissNotification } = useApp();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[100] flex flex-col items-center gap-2 px-4 md:bottom-8 md:left-auto md:right-8 md:items-end md:px-0">
      <AnimatePresence>
        {notifications.map((n) => {
          const Icon = n.tone === 'success' ? CheckCircle2 : n.tone === 'error' ? AlertCircle : Info;
          return (
            <motion.div
              key={n.id}
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              className="pointer-events-auto flex max-w-md items-start gap-2.5 rounded-2xl border border-white/10 bg-[#191921]/95 px-4 py-3 text-sm text-cream shadow-2xl backdrop-blur-xl"
              role="status"
            >
              <Icon size={17} className={`mt-0.5 shrink-0 ${n.tone === 'error' ? 'text-red-300' : n.tone === 'success' ? 'text-mint' : 'text-brand'}`} />
              <span className="leading-snug">{n.message}</span>
              <button type="button" onClick={() => dismissNotification(n.id)} className="ml-2 rounded-full p-1.5 text-faint hover:text-cream" aria-label="Dismiss notification">
                <X size={14} aria-hidden="true" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

function SidebarContent() {
  const { profile, partner, backendMode, movieSource } = useApp();
  const location = useLocation();
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-7 pt-6">
        <Logo />
      </div>
      <nav className="flex flex-col gap-1 px-3" aria-label="Main navigation">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}>
            <Icon size={18} strokeWidth={2} />
            {label}
            {to === '/couple' && partner && <span role="img" className="ml-auto h-1.5 w-1.5 rounded-full bg-mint" aria-label="Partner connected" />}
          </NavLink>
        ))}
      </nav>
      <div className="mt-7 px-4">
        <NavLink to="/night/new" className="btn btn-primary btn-block">
          <Sparkles size={16} /> Start a movie night
        </NavLink>
        <p className="mt-3 px-1 text-center text-[11px] leading-relaxed text-faint">
          {movieSource === 'live' ? 'Live movies & providers from TMDB' : 'Real movie catalog · sample region providers'}
        </p>
      </div>
      <div className="mt-auto px-4 pb-5">
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.035] p-3">
          <NavLink to="/profile" className="flex items-center gap-3">
            <Avatar name={profile?.displayName || 'Guest'} size="md" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-cream">{profile?.displayName}</span>
              <span className="block truncate text-[11px] text-faint">
                {partner ? `Watching with ${partner.displayName}` : 'No partner yet'}
              </span>
            </span>
          </NavLink>
          <div className="mt-3 flex items-center gap-1.5 px-0.5">
            <span className={`badge ${backendMode === 'demo' ? 'badge-amber' : 'badge-mint'} !text-[10px]`}>
              {backendMode === 'demo' ? 'Local demo' : 'Cloud sync'}
            </span>
            {partner && <span className="badge badge-mint !text-[10px]"><span className="h-1.5 w-1.5 rounded-full bg-mint" /> Partner linked</span>}
          </div>
        </div>
        {location.pathname === '/couple' && !partner && (
          <p className="mt-2 px-1 text-[11px] leading-relaxed text-faint">Connect your partner to unlock shared taste and synchronized nights.</p>
        )}
      </div>
    </div>
  );
}

export function MainLayout() {
  const { profile, partner } = useApp();
  const mainRef = useRef<HTMLElement>(null);
  const location = usePageChrome(mainRef);
  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <aside aria-label="Sidebar" className="fixed inset-y-0 left-0 z-40 hidden w-[248px] border-r border-white/[0.06] bg-[#0a0a0e]/80 backdrop-blur-xl lg:block">
        <SidebarContent />
      </aside>

      <header className="glass safe-top sticky top-0 z-40 flex items-center justify-between px-4 py-2.5 lg:hidden">
        <NavLink to="/" className="inline-flex items-center gap-2" aria-label="SceneMate home">
          <LogoMark size={30} />
          <span className="font-display text-[1.25rem] font-semibold leading-none tracking-[-0.025em] text-cream">Scene<span className="text-brand">Mate</span></span>
        </NavLink>
        <div className="flex items-center gap-2.5">
          {partner && (
            <span className="hidden items-center gap-1.5 text-[11px] font-semibold text-muted sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-mint" aria-hidden="true" /> {partner.displayName}
            </span>
          )}
          <NavLink to="/profile" aria-label="Your profile">
            <Avatar name={profile?.displayName || 'Guest'} size="sm" />
          </NavLink>
        </div>
      </header>

      <div className="lg:pl-[248px]">
        <OfflineBanner className="mx-4 mt-3 sm:mx-6 lg:mx-10" />
        <main ref={mainRef} id="main-content" tabIndex={-1} className="min-h-[100dvh] pb-24 lg:pb-0">
          <motion.div key={location.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }}>
            <Outlet />
          </motion.div>
          <footer className="page-wrap mt-4 border-t border-white/[0.06] pb-6 pt-5 text-[11px] leading-relaxed text-faint">
            <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
              <TrustLinks />
              <p className="md:text-right">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
            </div>
          </footer>
        </main>
      </div>

      <nav className="glass safe-bottom fixed inset-x-0 bottom-0 z-50 flex items-stretch justify-around px-2 pt-1.5 lg:hidden" aria-label="Mobile navigation">
        {MOBILE_NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `flex flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition-colors ${isActive ? 'text-brand' : 'text-faint hover:text-muted'}`}
          >
            {({ isActive }) => (
              <>
                <span className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${isActive ? 'bg-brand/15' : ''}`}>
                  <Icon size={19} strokeWidth={isActive ? 2.3 : 1.9} />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function TrustLayout() {
  const mainRef = useRef<HTMLElement>(null);
  const location = usePageChrome(mainRef);
  return (
    <div className="app-shell min-h-[100dvh]">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <header className="glass safe-top sticky top-0 z-40">
        <div className="mx-auto flex w-full max-w-[1080px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Logo />
          <Link to="/" className="btn btn-secondary btn-sm">
            <ChevronLeft size={15} /> Back to SceneMate
          </Link>
        </div>
        <nav aria-label="Legal and trust" className="border-t border-white/[0.06]">
          <div className="no-scrollbar mx-auto flex w-full max-w-[1080px] gap-1.5 overflow-x-auto px-4 py-2 sm:px-6">
            {TRUST_LINKS.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) => `shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors ${isActive ? 'bg-brand/15 text-brand' : 'text-muted hover:bg-white/[0.05] hover:text-cream'}`}
              >
                {label}
              </NavLink>
            ))}
          </div>
        </nav>
      </header>
      <main ref={mainRef} id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1080px] px-4 pb-14 pt-6 sm:px-6 sm:pt-9">
        <motion.div key={location.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }}>
          <Outlet />
        </motion.div>
        <footer className="mt-8 flex flex-col gap-2 border-t border-white/[0.06] pt-5 text-[11px] leading-relaxed text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
          <p>SceneMate is not affiliated with TMDB, JustWatch, YouTube or Letterboxd.</p>
        </footer>
      </main>
    </div>
  );
}

export function FocusLayout() {
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);
  const location = usePageChrome(mainRef);
  const { partner } = useApp();
  return (
    <div className="app-shell min-h-[100dvh]">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <header className="glass safe-top sticky top-0 z-40 flex h-[56px] items-center justify-between px-4 md:px-7">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => navigate(-1)} className="btn btn-ghost btn-icon !h-9 !w-9" aria-label="Go back">
            <ChevronLeft size={20} />
          </button>
          <Logo />
        </div>
        <div className="flex items-center gap-3">
          {partner && location.pathname.includes('/night/') && (
            <span className="hidden items-center gap-1.5 text-[11px] font-semibold text-muted sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-mint" aria-hidden="true" /> {partner.displayName} linked
            </span>
          )}
          <NavLink to="/" className="btn btn-ghost btn-sm hidden sm:inline-flex">Home</NavLink>
        </div>
      </header>
      <OfflineBanner className="mx-4 mt-3 md:mx-7" />
      <main ref={mainRef} id="main-content" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="app-shell flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center">
      <SearchX size={36} className="text-brand" />
      <h1 className="font-display mt-5 text-4xl font-medium tracking-[-0.03em]">This scene was cut.</h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">The page you wanted does not exist. Head back home and pick a movie instead.</p>
      <NavLink to="/" className="btn btn-primary mt-6"><Home size={16} /> Back to home</NavLink>
    </div>
  );
}

export function SignInPrompt() {
  return (
    <div className="flex flex-col items-center gap-3">
      <NavLink to="/" className="btn btn-primary"><LogIn size={16} /> Sign in to continue</NavLink>
    </div>
  );
}

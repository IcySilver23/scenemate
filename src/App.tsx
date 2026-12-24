import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useApp } from './context/AppContext';
import { cancelDissolve, dissolve } from './lib/dissolve';
import { hasCloudSessionHint } from './lib/cloudConfig';
import { rememberRedirect } from './lib/authRedirect';
import { FocusLayout, MainLayout, NotFoundPage, ProtectedRoute, Toasts, TrustLayout } from './components/Layout';
import { LogoMark } from './components/Logo';
import { Spinner } from './components/Ui';
import { OfflineStartScreen } from './components/OfflineStartScreen';
import { useOnlineStatus } from './hooks/useOnlineStatus';

const LandingPage = lazy(() => import('./pages/Landing').then((m) => ({ default: m.LandingPage })));
const OnboardingPage = lazy(() => import('./pages/Onboarding').then((m) => ({ default: m.OnboardingPage })));
const HomePage = lazy(() => import('./pages/Home').then((m) => ({ default: m.HomePage })));
const DiscoverPage = lazy(() => import('./pages/Discover').then((m) => ({ default: m.DiscoverPage })));
const MovieDetailsPage = lazy(() => import('./pages/MovieDetails').then((m) => ({ default: m.MovieDetailsPage })));
const PersonPage = lazy(() => import('./pages/Person').then((m) => ({ default: m.PersonPage })));
const RatingsByStarPage = lazy(() => import('./pages/RatingsByStar').then((m) => ({ default: m.RatingsByStarPage })));
const WatchlistPage = lazy(() => import('./pages/Watchlist').then((m) => ({ default: m.WatchlistPage })));
const HistoryPage = lazy(() => import('./pages/History').then((m) => ({ default: m.HistoryPage })));
const CouplePage = lazy(() => import('./pages/Couple').then((m) => ({ default: m.CouplePage })));
const PartnerProfilePage = lazy(() => import('./pages/PartnerProfile').then((m) => ({ default: m.PartnerProfilePage })));
const ProfilePage = lazy(() => import('./pages/Profile').then((m) => ({ default: m.ProfilePage })));
const NightSetupPage = lazy(() => import('./pages/NightSetup').then((m) => ({ default: m.NightSetupPage })));
const NightLobbyPage = lazy(() => import('./pages/NightLobby').then((m) => ({ default: m.NightLobbyPage })));
const SwipePage = lazy(() => import('./pages/Swipe').then((m) => ({ default: m.SwipePage })));
const RevealPage = lazy(() => import('./pages/Reveal').then((m) => ({ default: m.RevealPage })));
const ResetPasswordPage = lazy(() => import('./pages/ResetPassword').then((m) => ({ default: m.ResetPasswordPage })));
const TermsPage = lazy(() => import('./pages/Legal').then((m) => ({ default: m.TermsPage })));
const PrivacyPolicyPage = lazy(() => import('./pages/Legal').then((m) => ({ default: m.PrivacyPolicyPage })));
const TmdbAttributionPage = lazy(() => import('./pages/Legal').then((m) => ({ default: m.TmdbAttributionPage })));
const StorageNoticePage = lazy(() => import('./pages/Legal').then((m) => ({ default: m.StorageNoticePage })));
const ContactPage = lazy(() => import('./pages/Legal').then((m) => ({ default: m.ContactPage })));

function BootSplash() {
  return (
    <div className="app-shell flex min-h-[100dvh] flex-col items-center justify-center gap-4">
      <LogoMark size={52} />
      <Spinner className="h-5 w-5 text-brand" />
    </div>
  );
}

/**
 * The root route shows the landing page to guests and the main app shell
 * (with the home page as its index) to signed-in users.
 */
function RootGate() {
  const { booting, user, seedCatalogReady, movieSourceReady, backendMode } = useApp();
  const location = useLocation();
  const online = useOnlineStatus();
  const [readyUser, setReadyUser] = useState(user);
  const prevUser = useRef(user);

  useEffect(() => {
    if (booting) return;
    const was = prevUser.current;
    prevUser.current = user;
    if (user && !was && location.pathname === '/') {
      const card = document.getElementById('login-card');
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      if (card && !reduce) {
        let alive = true;
        const fallback = window.setTimeout(() => { if (alive) setReadyUser(user); }, 2200);
        void dissolve(card, { count: 1800, duration: 1.5, colors: ['#5ef2c0', '#7fd2ff', '#b79bff', '#ff5c8a'], rise: 520 }).then(() => {
          if (alive) setReadyUser(user);
        });
        return () => {
          alive = false;
          window.clearTimeout(fallback);
          cancelDissolve();
        };
      }
    }
    setReadyUser(user);
  }, [user, booting, location.pathname]);

  // Cloud guests with no stored session can see the landing page while auth restores in the background.
  const waitingForAuth = booting && (backendMode === 'demo' || location.pathname !== '/' || hasCloudSessionHint());
  if (waitingForAuth || (user && (!seedCatalogReady || !movieSourceReady))) return <BootSplash />;
  if (!online && !user) return <OfflineStartScreen />;
  if (!user) {
    if (location.pathname !== '/') {
      rememberRedirect(location.pathname + location.search + location.hash);
      return <Navigate to="/" replace />;
    }
    return <LandingPage />;
  }
  if (!readyUser) return <LandingPage />;
  return (
    <div className="page-enter">
      <MainLayout />
    </div>
  );
}

const routerBase = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

export default function App() {
  return (
    <BrowserRouter basename={routerBase}>
      <Suspense fallback={<BootSplash />}>
        <Routes>
        <Route element={<RootGate />}>
          <Route index element={<HomePage />} />
          <Route path="discover" element={<DiscoverPage />} />
          <Route path="movie/:id" element={<MovieDetailsPage />} />
          <Route path="person/:id" element={<PersonPage />} />
          <Route path="ratings/:stars" element={<RatingsByStarPage />} />
          <Route path="watchlist" element={<WatchlistPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="couple" element={<CouplePage />} />
          <Route path="couple/partner" element={<PartnerProfilePage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="night/:id/lobby" element={<NightLobbyPage />} />
        </Route>

        {/* Focused flows with their own chrome */}
        <Route path="/onboarding" element={<ProtectedRoute><OnboardingPage /></ProtectedRoute>} />
        <Route element={<ProtectedRoute><FocusLayout /></ProtectedRoute>}>
          <Route path="/night/new" element={<NightSetupPage />} />
        </Route>
        <Route path="/night/:id/swipe" element={<ProtectedRoute><SwipePage /></ProtectedRoute>} />
        <Route path="/night/:id/reveal" element={<ProtectedRoute><RevealPage /></ProtectedRoute>} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* Public legal and trust pages: available signed in or signed out */}
        <Route element={<TrustLayout />}>
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/storage" element={<StorageNoticePage />} />
          <Route path="/tmdb-attribution" element={<TmdbAttributionPage />} />
          <Route path="/contact" element={<ContactPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      <Toasts />
    </BrowserRouter>
  );
}

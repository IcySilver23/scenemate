import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from './context/AppContext';
import { FocusLayout, MainLayout, NotFoundPage, ProtectedRoute, Toasts } from './components/Layout';
import { LogoMark } from './components/Logo';
import { Spinner } from './components/Ui';
import { LandingPage } from './pages/Landing';
import { OnboardingPage } from './pages/Onboarding';
import { HomePage } from './pages/Home';
import { DiscoverPage } from './pages/Discover';
import { MovieDetailsPage } from './pages/MovieDetails';
import { WatchlistPage } from './pages/Watchlist';
import { HistoryPage } from './pages/History';
import { CouplePage } from './pages/Couple';
import { ProfilePage } from './pages/Profile';
import { NightSetupPage } from './pages/NightSetup';
import { NightLobbyPage } from './pages/NightLobby';
import { SwipePage } from './pages/Swipe';
import { RevealPage } from './pages/Reveal';
import { ResetPasswordPage } from './pages/ResetPassword';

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
  const { booting, user } = useApp();
  const location = useLocation();
  if (booting) return <BootSplash />;
  if (!user && location.pathname !== '/') {
    try { sessionStorage.setItem('scenemate.redirect', location.pathname + location.search); } catch { /* private mode */ }
    return <Navigate to="/" replace />;
  }
  return (
    <AnimatePresence mode="wait" initial={false}>
      {user ? (
        <motion.div
          key="app"
          initial={{ opacity: 0, scale: 1.015 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <MainLayout />
        </motion.div>
      ) : (
        <motion.div
          key="landing"
          exit={{ opacity: 0, scale: 0.97, filter: 'blur(14px)' }}
          transition={{ duration: 0.45, ease: [0.4, 0, 0.2, 1] }}
        >
          <LandingPage />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const routerBase = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

export default function App() {
  return (
    <BrowserRouter basename={routerBase}>
      <Toasts />
      <Routes>
        <Route element={<RootGate />}>
          <Route index element={<HomePage />} />
          <Route path="discover" element={<DiscoverPage />} />
          <Route path="movie/:id" element={<MovieDetailsPage />} />
          <Route path="watchlist" element={<WatchlistPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="couple" element={<CouplePage />} />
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

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}

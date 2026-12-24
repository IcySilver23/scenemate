import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, HeartHandshake, Link2, Mail, Play, Sparkles, Wand2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Logo } from '../components/Logo';
import { OfflineBanner } from '../components/OfflineBanner';
import { InstallBanner, InstallTrigger } from '../components/InstallPrompt';
import { ErrorBanner, Spinner } from '../components/Ui';
import { TrustLinks } from '../components/TrustLinks';
import { captureNextParam, inviteDestinationLabel, peekRedirect, takeRedirect } from '../lib/authRedirect';
import { imageUrl } from '../lib/movieService';
import { AUTH_TIMEOUT_MS, withTimeout } from '../lib/withTimeout';

interface HeroMovie {
  title: string;
  year: number;
  genres: string[];
  posterPath: string;
  backdropPath?: string;
}

const HERO_POSTERS: HeroMovie[] = [
  { title: 'Inception', year: 2010, genres: ['Action', 'Science Fiction', 'Adventure'], posterPath: '/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg', backdropPath: '/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg' },
  { title: 'Eternal Sunshine of the Spotless Mind', year: 2004, genres: ['Science Fiction', 'Drama', 'Romance'], posterPath: '/5MwkWH9tYHv3mV9OdYTMR5qreIz.jpg', backdropPath: '/jz9Kep0xWjiA6QDHSsd43ASxNfj.jpg' },
  { title: 'Parasite', year: 2019, genres: ['Comedy', 'Thriller', 'Drama'], posterPath: '/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg', backdropPath: '/hiKmpZMGZsrkA3cdce8a7Dpos1j.jpg' },
  { title: 'Spirited Away', year: 2001, genres: ['Animation', 'Family', 'Fantasy'], posterPath: '/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg', backdropPath: '/Ab8mkHmkYADjU7wQiOkia9BzGvS.jpg' },
  { title: 'La La Land', year: 2016, genres: ['Comedy', 'Drama', 'Romance', 'Music'], posterPath: '/uDO8zWDhfWwoFdKS4fzkUJt0Rf0.jpg', backdropPath: '/qJeU7KM4nT2C1WpOrwPcSDGFUWE.jpg' },
  { title: 'Arrival', year: 2016, genres: ['Drama', 'Science Fiction', 'Mystery'], posterPath: '/x2FJsf1ElAgr63Y3PNPtJrcmpoe.jpg', backdropPath: '/5B14ls1dftgOyTSRdzV9EPCa5pR.jpg' },
];

function HeroPosters() {
  const [a, b, c] = HERO_POSTERS;
  if (!a || !b || !c) return null;
  const posterSet = (path: string) => `${imageUrl(path, 'w342')} 342w, ${imageUrl(path, 'w500')} 500w`;
  const centerPath = c.backdropPath || c.posterPath;
  const centerSet = `${imageUrl(centerPath, 'w500')} 500w, ${imageUrl(centerPath, 'w780')} 780w`;
  return (
    <div className="relative mx-auto h-[430px] w-full max-w-[520px] select-none sm:h-[520px] lg:h-[590px]" aria-hidden="true">
      <div className="absolute left-1/2 top-1/2 h-[360px] w-[360px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/20 blur-[100px] sm:h-[440px] sm:w-[440px]" />
      <div className="absolute left-1/2 top-1/2 h-[300px] w-[300px] -translate-x-[20%] -translate-y-[30%] rounded-full bg-plum/20 blur-[100px]" />

      <div className="hero-card hero-card-left absolute left-[4%] top-[12%] w-[43%] max-w-[220px] overflow-hidden rounded-[1.6rem] border border-white/10 shadow-[0_30px_70px_-20px_rgba(0,0,0,.9)]">
        <img src={imageUrl(a.posterPath, 'w342')} srcSet={posterSet(a.posterPath)} sizes="(min-width: 640px) 220px, 180px" alt="" className="aspect-[2/3] w-full object-cover" loading="lazy" decoding="async" fetchPriority="low" />
      </div>

      <div className="hero-card hero-card-right absolute right-[3%] top-[20%] w-[42%] max-w-[214px] overflow-hidden rounded-[1.6rem] border border-white/10 shadow-[0_30px_70px_-20px_rgba(0,0,0,.9)]">
        <img src={imageUrl(b.posterPath, 'w342')} srcSet={posterSet(b.posterPath)} sizes="(min-width: 640px) 214px, 180px" alt="" className="aspect-[2/3] w-full object-cover" loading="lazy" decoding="async" fetchPriority="low" />
        <div className="absolute inset-0 bg-gradient-to-t from-canvas/70 to-transparent" />
      </div>

      <div className="hero-card hero-card-center absolute left-1/2 top-[6%] z-10 w-[50%] max-w-[256px] overflow-hidden rounded-[1.8rem] border border-white/15 shadow-[0_44px_90px_-22px_rgba(0,0,0,.95)]">
        <img src={imageUrl(centerPath, 'w500')} srcSet={centerSet} sizes="(min-width: 640px) 256px, 220px" alt="" className={`w-full object-cover ${c.backdropPath ? 'aspect-[3/4]' : 'aspect-[2/3]'}`} loading="lazy" decoding="async" fetchPriority="low" />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/25 to-transparent" />
        <div className="absolute inset-x-4 bottom-4">
          <span className="badge badge-brand mb-2"><Sparkles size={11} /> Tonight’s pick</span>
          <p className="font-display text-2xl font-medium leading-none tracking-[-0.02em] text-cream">{c.title}</p>
          <p className="mt-1.5 text-[11px] font-medium text-cream/60">{c.year} · {c.genres.slice(0, 2).join(' · ')}</p>
        </div>
      </div>

      <div className="glass landing-badge absolute bottom-[7%] left-[6%] z-20 flex items-center gap-3 rounded-2xl px-3.5 py-3 shadow-2xl sm:bottom-[10%]" style={{ animationDelay: '0.55s' }}>
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand/20 text-brand"><HeartHandshake size={17} /></span>
        <div>
          <p className="text-[11px] font-bold text-cream">A match for both of you</p>
          <p className="text-[10px] text-muted">88% predicted fit · 142 min</p>
        </div>
      </div>

      <div className="glass landing-badge absolute bottom-[22%] right-[1%] z-20 hidden items-center gap-2.5 rounded-2xl px-3.5 py-2.5 shadow-2xl sm:flex" style={{ animationDelay: '0.7s' }}>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-plum/20 text-plum"><Wand2 size={15} /></span>
        <div>
          <p className="text-[11px] font-bold text-cream">Learning as you swipe</p>
          <p className="text-[10px] text-muted">Every choice reshapes the queue</p>
        </div>
      </div>
    </div>
  );
}

export function LandingPage() {
  const { signIn, signUp, requestPasswordReset, enterDemoCouple, backendMode, notify } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<'form' | 'demo' | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [invitePath, setInvitePath] = useState<string | null>(() => peekRedirect());
  const inviteLabel = inviteDestinationLabel(invitePath);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    captureNextParam(location.search);
    setInvitePath(peekRedirect());
  }, [location.search]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setInfo('');
    setBusy('form');
    try {
      if (mode === 'forgot') {
        await withTimeout(
          requestPasswordReset(email),
          AUTH_TIMEOUT_MS,
          'Sending the reset link is taking too long. Check your connection, then try again.',
        );
        setInfo('If an account exists for that email, a reset link is on its way. Check your inbox.');
        setMode('signin');
        return;
      }
      if (mode === 'signup') {
        const result = await withTimeout(
          signUp(email, password, name),
          AUTH_TIMEOUT_MS,
          'Creating your account is taking too long. Check your connection, then try again.',
        );
        if (result.needsConfirmation) {
          // Keep the invite destination until the confirmed user signs in.
          setInfo('Check your inbox to confirm your email, then sign in here. Your invite link will still be waiting.');
          setMode('signin');
        } else {
          // Onboarding reads the saved invite destination after the profile is saved.
          navigate('/onboarding', { replace: true });
        }
      } else {
        const result = await signIn(email, password);
        const target = takeRedirect() || (result.profile.onboardingComplete ? '/' : '/onboarding');
        navigate(target, { replace: true });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(null);
    }
  }

  async function handleDemo() {
    setError('');
    setBusy('demo');
    try {
      await enterDemoCouple();
      navigate(takeRedirect() || '/', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Demo mode is not available.');
    } finally {
      setBusy(null);
    }
  }

  function switchMode(next: 'signin' | 'signup' | 'forgot') {
    setMode(next);
    setError('');
    setInfo('');
  }

  return (
    <div className="app-shell relative overflow-hidden">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-48 top-[-180px] h-[520px] w-[520px] rounded-full bg-brand/[0.09] blur-[130px]" />
        <div className="absolute right-[-160px] top-[20%] h-[460px] w-[460px] rounded-full bg-plum/[0.1] blur-[130px]" />
      </div>

      <div className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-[1320px] flex-col px-5 py-6 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between gap-3">
          <Logo />
          <div className="flex items-center gap-2">
            <span className="badge badge-amber hidden md:inline-flex">{backendMode === 'demo' ? 'Local demo mode' : 'Cloud sync enabled'}</span>
            <InstallTrigger className="btn btn-secondary btn-sm" />
          </div>
        </header>
        <OfflineBanner className="mt-4" />
        <InstallBanner className="mt-4" />

        <main id="main-content" tabIndex={-1} className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:gap-14 lg:py-8">
          <div className="max-w-[590px]">
            <div>
              <p className="eyebrow mb-5">Movie and show nights, decided together</p>
              <h1 className="font-display text-balance text-[2.9rem] font-medium leading-[0.98] tracking-[-0.038em] text-cream sm:text-[3.7rem] lg:text-[4.15rem]">
                Stop scrolling.<br />
                <span className="text-brand">Start watching</span> together.
              </h1>
              <p className="mt-6 max-w-[490px] text-[0.98rem] leading-relaxed text-muted sm:text-[1.04rem]">
                SceneMate learns what each of you loves, adapts after every swipe, and finds the movie or show you will both say yes to. No endless debate. No compromise picks.
              </p>
              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2.5 text-[12px] font-semibold text-cream/80">
                <span className="inline-flex items-center gap-1.5"><Sparkles size={14} className="text-brand" /> Learns both tastes</span>
                <span className="inline-flex items-center gap-1.5"><Wand2 size={14} className="text-plum" /> Adapts every swipe</span>
                <span className="inline-flex items-center gap-1.5"><Play size={14} className="text-mint" /> Decides in 10–25 swipes</span>
              </div>
            </div>

            <div id="login-card" className="mt-8 max-w-[440px]">
              <div className="panel p-5 sm:p-6">
                <div className="mb-5 grid grid-cols-2 rounded-full border border-white/[0.07] bg-black/25 p-1" role="group" aria-label="Account action">
                  <button type="button" onClick={() => switchMode('signup')} aria-pressed={mode === 'signup'} className={`rounded-full py-2.5 text-[13px] font-bold transition-colors ${mode === 'signup' ? 'bg-cream text-[#15151a]' : 'text-muted hover:text-cream'}`}>
                    Create account
                  </button>
                  <button type="button" onClick={() => switchMode('signin')} aria-pressed={mode === 'signin'} className={`rounded-full py-2.5 text-[13px] font-bold transition-colors ${mode === 'signin' ? 'bg-cream text-[#15151a]' : 'text-muted hover:text-cream'}`}>
                    Sign in
                  </button>
                </div>

                {inviteLabel && (
                  <div className="notice mb-4 flex items-center gap-2 border-brand/25 bg-brand/10 text-cream">
                    <Link2 size={15} className="shrink-0 text-brand" />
                    <span><strong className="font-bold">{inviteLabel}</strong> after you sign in or create an account.</span>
                  </div>
                )}

                <form ref={formRef} onSubmit={handleSubmit} className="space-y-3.5">
                  {mode === 'signup' && (
                    <div>
                      <label htmlFor="auth-name" className="field-label">Your name</label>
                      <input id="auth-name" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex" autoComplete="given-name" maxLength={40} required />
                    </div>
                  )}
                  <div>
                    <label htmlFor="auth-email" className="field-label">Email</label>
                    <input id="auth-email" className="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required />
                  </div>
                  {mode === 'forgot' && (
                    <p className="text-[12.5px] leading-relaxed text-muted">Enter your account email. We will send you a link to choose a new password.</p>
                  )}
                  {mode !== 'forgot' && (
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="auth-password" className="field-label">Password</label>
                      {mode === 'signin' && backendMode === 'cloud' && (
                        <button type="button" onClick={() => switchMode('forgot')} className="mb-1 text-[11px] font-semibold text-brand-soft hover:text-brand">Forgot password?</button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-password"
                        className="field !pr-12"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        minLength={6}
                        required
                      />
                      <button type="button" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword} className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-faint hover:text-cream" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                        {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>
                  )}

                  {error && <ErrorBanner message={error} onRetry={() => formRef.current?.requestSubmit()} />}
                  {info && <div role="status" className="notice border-mint/25 bg-mint/10 text-mint">{info}</div>}

                  <button type="submit" className="btn btn-primary btn-lg btn-block !mt-5" disabled={busy !== null}>
                    {busy === 'form' ? <Spinner className="h-4 w-4" /> : mode === 'signup' ? <Sparkles size={17} /> : mode === 'forgot' ? <Mail size={17} /> : <ArrowRight size={17} />}
                    {mode === 'signup' ? 'Create my account' : mode === 'forgot' ? 'Send reset link' : 'Sign in'}
                  </button>
                </form>

                {mode === 'forgot' && (
                  <button type="button" onClick={() => switchMode('signin')} className="mt-3 w-full text-center text-[12px] font-semibold text-muted hover:text-cream">Back to sign in</button>
                )}

                {backendMode === 'demo' && (
                  <>
                    <div className="my-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
                      <span className="divider flex-1" /> or look around first <span className="divider flex-1" />
                    </div>
                    <button type="button" onClick={handleDemo} className="btn btn-secondary btn-block" disabled={busy !== null}>
                      {busy === 'demo' ? <Spinner className="h-4 w-4" /> : <HeartHandshake size={16} className="text-brand" />}
                      Explore a demo couple
                    </button>
                    <p className="mt-3 text-center text-[11px] leading-relaxed text-faint">
                      Demo partner sign-in for a second tab: <span className="text-muted">demo.sam@scenemate.app</span> · <span className="text-muted">scenemate-demo</span>
                    </p>
                  </>
                )}
                {backendMode === 'cloud' && (
                  <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] text-faint">
                    <Mail size={12} /> Your account, tastes and sessions sync through Supabase.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="hidden sm:block">
            <HeroPosters />
          </div>
        </main>

        <footer className="flex flex-col gap-3 border-t border-white/[0.06] pt-5 text-[11px] leading-relaxed text-faint">
          <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
            <span>This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
            <span>{backendMode === 'demo' ? 'Demo mode stores data only in this browser.' : 'Cloud mode · row-level security enabled'}</span>
          </div>
          <TrustLinks className="text-[11px]" />
        </footer>
      </div>
    </div>
  );
}

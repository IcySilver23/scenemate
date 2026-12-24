import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Ban, Bell, Bookmark, Check, Download, Eye, Film, Heart, KeyRound, LogOut, Mail, Pencil, Settings2, ShieldAlert, Sparkles, Star, Trash2, Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Avatar, EmptyState, ErrorBanner, Modal, Spinner, SectionHeader } from '../components/Ui';
import { MovieCard, MovieRow, RowItem } from '../components/MovieCard';
import { MoviePoster } from '../components/MoviePoster';
import { RatingStars } from '../components/RatingStars';
import { PersonSearch } from '../components/PersonSearch';
import { LetterboxdImport } from '../components/LetterboxdImport';
import { InstallCard } from '../components/InstallPrompt';
import { TrustLinks } from '../components/TrustLinks';
import { useResolveMovies } from '../hooks/useResolveMovies';
import type { AffinityLevel, LengthPref, Pacing } from '../types';
import {
  DECADES, EMOTIONS, GENRES, LANGUAGES, LANGUAGE_LABELS, LENGTH_OPTIONS, PACING_OPTIONS, REGIONS, THEMES,
} from '../lib/constants';
import { formatLongDate, formatShortDate } from '../lib/format';
import { clearRedirect } from '../lib/authRedirect';
import {
  browserNotificationPermission, getNotificationPreference, requestBrowserNotificationPermission,
  setNotificationPreference, showBrowserNotification,
} from '../lib/notifications';
import { hasPushSubscription } from '../lib/push';

interface FormState {
  displayName: string;
  region: string;
  favoriteGenres: string[];
  favoriteThemes: string[];
  favoriteDirectors: string[];
  favoriteActors: string[];
  emotions: string[];
  languages: string[];
  decades: number[];
  pacing: Pacing;
  lengthPref: LengthPref;
  animation: AffinityLevel;
  anime: AffinityLevel;
  horrorTolerance: number;
  experimental: number;
  indieAffinity: number;
}

const AFFINITY_LABELS: Record<AffinityLevel, string> = { love: 'Love them', ok: 'Fine with them', avoid: 'Avoid them' };

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function ProfilePage() {
  const {
    profile, partner, couple, user, region, updateProfile, setEvaluationConsent, saveTaste, signOut, signOutAll, updatePassword, updateEmail, deleteAccount, exportMyData,
    backendMode, notify, movieSource, enablePushNotifications, disablePushNotifications, clearBrowserData,
  } = useApp();
  const navigate = useNavigate();
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signError, setSignError] = useState('');
  const [securityOpen, setSecurityOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [securityBusy, setSecurityBusy] = useState<'' | 'password' | 'email' | 'signoutall' | 'delete'>('');
  const [securityError, setSecurityError] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState('');
  const [notificationsOn, setNotificationsOn] = useState(() => (user ? getNotificationPreference(user.id) : false));
  const [notificationPermission, setNotificationPermission] = useState(() => browserNotificationPermission());
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [notificationError, setNotificationError] = useState('');
  const [pushActive, setPushActive] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [evaluationConsentBusy, setEvaluationConsentBusy] = useState(false);
  const [evaluationConsentError, setEvaluationConsentError] = useState('');
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [clearError, setClearError] = useState('');

  useEffect(() => {
    let alive = true;
    if (backendMode !== 'cloud' || !notificationsOn) {
      setPushActive(false);
      return;
    }
    void hasPushSubscription().then((active) => { if (alive) setPushActive(active); }).catch(() => undefined);
    return () => { alive = false; };
  }, [backendMode, notificationsOn]);

  const taste = profile!.taste;
  const favoriteIds = useMemo(() => [...taste.favoriteMovies].reverse(), [taste.favoriteMovies]);
  const inProgressIds = useMemo(() => [...(taste.inProgress ?? [])].reverse(), [taste.inProgress]);
  const dislikedIds = useMemo(() => [...taste.dislikedMovies].reverse(), [taste.dislikedMovies]);
  const recentRatedIds = useMemo(
    () => Object.entries(taste.rated).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => id),
    [taste.rated],
  );
  const reviewEntries = useMemo(
    () => Object.entries(taste.reviews ?? {})
      .map(([movieId, review]) => ({ movieId, review }))
      .sort((a, b) => new Date(b.review.updatedAt).getTime() - new Date(a.review.updatedAt).getTime()),
    [taste.reviews],
  );
  const resolveIds = useMemo(
    () => [...new Set([...favoriteIds, ...inProgressIds, ...dislikedIds, ...recentRatedIds, ...reviewEntries.map((entry) => entry.movieId)])],
    [favoriteIds, inProgressIds, dislikedIds, recentRatedIds, reviewEntries],
  );
  const { engineCatalog, busy: resolving, failed, retry } = useResolveMovies(resolveIds);

  const ratedEntries = Object.entries(taste.rated);
  const avgRating = ratedEntries.length ? ratedEntries.reduce((sum, [, r]) => sum + r, 0) / ratedEntries.length : null;
  const distribution = [5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5].map((stars) => ({ stars, count: ratedEntries.filter(([, r]) => Math.abs(r - stars) < 0.001).length }));
  const maxDist = Math.max(1, ...distribution.map((d) => d.count));

  const favoriteMovies = favoriteIds.map((id) => engineCatalog[id]).filter(Boolean);
  const inProgressShows = inProgressIds.map((id) => engineCatalog[id]).filter(Boolean);
  const dislikedMovies = dislikedIds.map((id) => engineCatalog[id]).filter(Boolean);
  const topRated = recentRatedIds
    .map((id) => ({ movie: engineCatalog[id], rating: taste.rated[id] }))
    .filter((x) => x.movie)
    .slice(0, 5);

  const peopleSuggestions = useMemo(() => {
    const movies = Object.values(engineCatalog);
    const directors: Record<string, number> = {};
    const actors: Record<string, number> = {};
    for (const m of movies) {
      for (const d of m.directors?.length ? m.directors : m.director ? [m.director] : []) directors[d] = (directors[d] || 0) + 1 + m.popularity / 100;
      for (const a of (m.cast || []).slice(0, 4)) actors[a] = (actors[a] || 0) + 1 + m.popularity / 150;
    }
    const ranked = (record: Record<string, number>) => Object.entries(record).sort((a, b) => b[1] - a[1]).map(([name]) => name);
    return { directors: ranked(directors), actors: ranked(actors) };
  }, [engineCatalog]);

  function openEdit() {
    setForm({
      displayName: profile?.displayName || '',
      region: region || 'US',
      favoriteGenres: [...taste.favoriteGenres],
      favoriteThemes: [...taste.favoriteThemes],
      favoriteDirectors: [...taste.favoriteDirectors],
      favoriteActors: [...taste.favoriteActors],
      emotions: [...taste.emotions],
      languages: [...taste.languages],
      decades: [...taste.decades],
      pacing: taste.pacing,
      lengthPref: taste.lengthPref,
      animation: taste.animation,
      anime: taste.anime,
      horrorTolerance: taste.horrorTolerance,
      experimental: taste.experimental,
      indieAffinity: taste.indieAffinity,
    });
    setFormError('');
    setEditOpen(true);
  }

  async function handleExportData() {
    if (exportBusy) return;
    setExportBusy(true);
    setExportError('');
    try {
      const data = await exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `scenemate-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Your data export has been downloaded.', 'success');
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Could not export your data.');
    } finally {
      setExportBusy(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!form || !profile || saving) return;
    if (form.displayName.trim().length < 2) { setFormError('Your name must have at least 2 characters.'); return; }
    setSaving(true);
    setFormError('');
    try {
      await updateProfile({
        displayName: form.displayName,
        region: form.region,
        taste: {
          ...profile.taste,
          favoriteGenres: form.favoriteGenres,
          favoriteThemes: form.favoriteThemes,
          favoriteDirectors: form.favoriteDirectors,
          favoriteActors: form.favoriteActors,
          emotions: form.emotions,
          languages: form.languages,
          decades: form.decades,
          pacing: form.pacing,
          lengthPref: form.lengthPref,
          animation: form.animation,
          anime: form.anime,
          horrorTolerance: form.horrorTolerance,
          experimental: form.experimental,
          indieAffinity: form.indieAffinity,
        },
      });
      notify('Profile and taste preferences saved.', 'success');
      setEditOpen(false);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignError('');
    try {
      await signOut();
      clearRedirect();
      navigate('/', { replace: true });
    } catch (e) {
      setSignError(e instanceof Error ? e.message : 'Could not sign out.');
      setSigningOut(false);
    }
  }

  async function handleSignOutAll() {
    if (securityBusy) return;
    setSecurityBusy('signoutall');
    setSignError('');
    try {
      await signOutAll();
      clearRedirect();
      navigate('/', { replace: true });
    } catch (e) {
      setSignError(e instanceof Error ? e.message : 'Could not sign out of all devices.');
      setSecurityBusy('');
    }
  }

  async function handlePasswordChange(event: FormEvent) {
    event.preventDefault();
    if (securityBusy) return;
    setSecurityError('');
    if (newPassword.length < 6) { setSecurityError('Use a password with at least 6 characters.'); return; }
    if (newPassword !== confirmPassword) { setSecurityError('The two passwords do not match.'); return; }
    setSecurityBusy('password');
    try {
      await updatePassword(newPassword);
      notify('Password updated.', 'success');
      setSecurityOpen(false);
      setNewPassword('');
      setConfirmPassword('');
    } catch (e) {
      setSecurityError(e instanceof Error ? e.message : 'Could not update the password.');
    } finally {
      setSecurityBusy('');
    }
  }

  async function handleEmailChange(event: FormEvent) {
    event.preventDefault();
    if (securityBusy) return;
    setSecurityError('');
    setSecurityBusy('email');
    try {
      const result = await updateEmail(newEmail);
      notify(result.needsConfirmation ? 'Check your new inbox to confirm the email change.' : 'Email updated.', 'success');
      setEmailOpen(false);
      setNewEmail('');
    } catch (e) {
      setSecurityError(e instanceof Error ? e.message : 'Could not update the email.');
    } finally {
      setSecurityBusy('');
    }
  }

  async function handleDeleteAccount(event: FormEvent) {
    event.preventDefault();
    if (securityBusy) return;
    setSecurityError('');
    if (deleteConfirm.trim().toUpperCase() !== 'DELETE') { setSecurityError('Type DELETE to confirm.'); return; }
    setSecurityBusy('delete');
    try {
      await deleteAccount();
      clearRedirect();
      navigate('/', { replace: true });
    } catch (e) {
      setSecurityError(e instanceof Error ? e.message : 'Could not delete the account.');
    } finally {
      setSecurityBusy('');
    }
  }

  async function handleClearBrowserData() {
    if (clearBusy) return;
    setClearBusy(true);
    setClearError('');
    const demo = backendMode === 'demo';
    try {
      await clearBrowserData();
      setNotificationsOn(false);
      setPushActive(false);
      setNotificationPermission(browserNotificationPermission());
      setClearConfirmOpen(false);
      setPrivacyOpen(false);
      if (demo) {
        clearRedirect();
        navigate('/', { replace: true });
      }
    } catch (error) {
      setClearError(error instanceof Error ? error.message : 'Could not clear browser data.');
    } finally {
      setClearBusy(false);
    }
  }

  async function handleToggleEvaluationConsent() {
    if (!profile || evaluationConsentBusy) return;
    setEvaluationConsentBusy(true);
    setEvaluationConsentError('');
    const next = !profile.evaluationConsent;
    try {
      await setEvaluationConsent(next);
      notify(next
        ? 'Anonymous session logs are on. Future nights are logged when both partners agree.'
        : 'Anonymous session logs are off. Evaluation logs were removed from your sessions.', 'info');
    } catch (error) {
      setEvaluationConsentError(error instanceof Error ? error.message : 'Could not update the evaluation setting.');
    } finally {
      setEvaluationConsentBusy(false);
    }
  }

  async function handleToggleNotifications() {
    if (!user || notificationBusy) return;
    setNotificationError('');
    if (notificationsOn) {
      setNotificationBusy(true);
      try {
        setNotificationPreference(user.id, false);
        setNotificationsOn(false);
        setPushActive(false);
        if (backendMode === 'cloud') {
          try { await disablePushNotifications(); } catch { /* ignore cleanup errors */ }
        }
        notify('Browser notifications turned off.', 'info');
      } finally {
        setNotificationBusy(false);
      }
      return;
    }
    setNotificationBusy(true);
    try {
      const permission = await requestBrowserNotificationPermission();
      setNotificationPermission(permission);
      if (permission !== 'granted') {
        setNotificationError(permission === 'denied'
          ? 'Notifications are blocked in your browser settings. Allow them for this site, then try again.'
          : 'Your browser did not allow notifications.');
        return;
      }
      setNotificationPreference(user.id, true);
      setNotificationsOn(true);
      if (backendMode === 'cloud') {
        try {
          const active = await enablePushNotifications();
          setPushActive(active);
          if (!active) setNotificationError('Background delivery is not available in this browser. Notifications will show while SceneMate is open.');
        } catch (pushError) {
          setPushActive(false);
          setNotificationError(pushError instanceof Error
            ? `Browser notifications are on, but background delivery failed: ${pushError.message}`
            : 'Browser notifications are on, but background delivery could not start.');
        }
      }
      notify('Browser notifications are on.', 'success');
      showBrowserNotification(
        'SceneMate notifications are on',
        'You will see a note here when your partner connects, starts a night, or confirms a pick.',
        '/profile',
        `notify-on-${user.id}`,
      );
    } catch (error) {
      setNotificationError(error instanceof Error ? error.message : 'Could not turn on notifications.');
    } finally {
      setNotificationBusy(false);
    }
  }

  if (!profile) return null;

  const genreThemes = THEMES.filter((t) => taste.favoriteThemes.includes(t.id));
  const emotionItems = EMOTIONS.filter((e) => taste.emotions.includes(e.id));
  const people = [...new Set([...taste.favoriteDirectors, ...taste.favoriteActors, ...taste.favoritePeople])];
  const languages = taste.languages.map((code) => LANGUAGE_LABELS[code] || code.toUpperCase());
  const decades = taste.decades.length ? [...taste.decades].sort((a, b) => a - b).map((d) => DECADES.find((x) => x.value === d)?.label || `${d}s`) : [];
  const stats = [
    { label: 'Titles rated', value: String(ratedEntries.length), icon: Star },
    { label: 'Average rating', value: avgRating !== null ? `${avgRating.toFixed(1)} ★` : '—', icon: Sparkles },
    { label: 'Watched', value: String(taste.watched.length), icon: Eye },
    { label: 'Swipes logged', value: String(taste.swipeHistory.length), icon: Film },
  ];

  return (
    <div className="page-wrap pb-12 pt-6 md:pt-10">
      {/* Header */}
      <section className="relative overflow-hidden rounded-[1.8rem] border border-white/[0.07] bg-[#111118] p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-brand/15 blur-[90px]" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-plum/15 blur-[90px]" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-center gap-4 sm:gap-5">
            <div className="rounded-full p-[3px]" style={{ background: 'linear-gradient(135deg, rgba(255,138,168,.85), rgba(154,117,255,.85))' }}>
              <div className="rounded-full bg-[#111118] p-1"><Avatar name={profile.displayName} size="xl" /></div>
            </div>
            <div className="min-w-0">
              <p className="eyebrow mb-1.5">Personal profile</p>
              <h1 className="font-display text-balance text-[2rem] font-medium leading-none tracking-[-0.03em] text-cream sm:text-[2.5rem]">{profile.displayName}</h1>
              <p className="mt-2 truncate text-[12.5px] text-muted">{user?.email || profile.email}{profile.createdAt ? ` · Joined ${formatLongDate(profile.createdAt)}` : ''}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="badge !bg-white/[0.06] !px-2.5 !py-1 !text-[10.5px] text-cream/75">Region: {REGIONS.find((r) => r.code === region)?.label || region}</span>
                {partner && couple ? (
                  <Link to="/couple/partner" className="badge badge-mint min-h-8 !px-3 !py-1 !text-[10.5px] transition-opacity hover:opacity-85"><Heart size={10} fill="currentColor" /> {partner.displayName}</Link>
                ) : (
                  <Link to="/couple" className="badge min-h-8 !bg-white/[0.06] !px-3 !py-1 !text-[10.5px] text-cream/70 transition-colors hover:text-cream"><Users size={10} /> Connect a partner</Link>
                )}
                <span className="badge !bg-white/[0.06] !px-2.5 !py-1 !text-[10.5px] text-faint">{movieSource === 'live' ? 'Live TMDB' : 'Demo catalog'}</span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5 md:justify-end">
            <button type="button" onClick={openEdit} className="btn btn-primary btn-sm"><Pencil size={14} /> Edit preferences</button>
            <button type="button" onClick={() => void handleSignOut()} disabled={signingOut} className="btn btn-secondary btn-sm">
              {signingOut ? <Spinner className="h-3.5 w-3.5" /> : <LogOut size={14} />} Sign out
            </button>
          </div>
        </div>
        {signError && <div className="relative mt-4"><ErrorBanner message={signError} /></div>}
      </section>

      {/* Stats */}
      <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.07] sm:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className="bg-[#111118] px-4 py-4">
            <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint"><Icon size={12} className="text-brand" /> {label}</p>
            <p className="mt-1.5 font-display text-[2rem] font-medium leading-none tracking-[-0.03em] text-cream">{value}</p>
          </div>
        ))}
      </div>

      {failed.length > 0 && <div className="mt-5"><ErrorBanner message={`${failed.length} saved title${failed.length === 1 ? '' : 's'} could not be loaded from the catalog.`} onRetry={retry} /></div>}

      <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-start">
        <div className="min-w-0 space-y-9">
          {/* Taste story */}
          <section>
            <SectionHeader
              eyebrow="Your taste"
              title="The shape of what you love"
              subtitle="These preferences start every recommendation. Onboarding ratings, swipes and post-watch feedback keep refining them."
              action={<button type="button" onClick={openEdit} className="btn btn-secondary btn-sm"><Pencil size={13} /> Edit</button>}
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="panel p-5">
                <p className="eyebrow mb-2.5">Genres & storytelling</p>
                <div className="flex flex-wrap gap-1.5">
                  {taste.favoriteGenres.map((g) => <span key={g} className="chip chip-sm chip-active !cursor-default">{g}</span>)}
                  {genreThemes.map((t) => <span key={t.id} className="chip chip-sm !cursor-default border-plum/30 bg-plum/10 text-plum" title={t.description}>{t.label}</span>)}
                </div>
                {!taste.favoriteGenres.length && !genreThemes.length && <p className="text-[12.5px] leading-relaxed text-faint">No favorite genres or storytelling styles picked yet. Edit preferences to choose the lanes you reach for.</p>}
                {emotionItems.length > 0 && (
                  <>
                    <p className="eyebrow mb-2 mt-4">Moods you seek</p>
                    <div className="flex flex-wrap gap-1.5">{emotionItems.map((e) => <span key={e.id} className="chip chip-sm !cursor-default">{e.label}</span>)}</div>
                  </>
                )}
                {people.length > 0 && (
                  <>
                    <p className="eyebrow mb-2 mt-4">People you follow</p>
                    <div className="flex flex-wrap gap-1.5">{people.slice(0, 14).map((p) => <span key={p} className="chip chip-sm !cursor-default">{p}</span>)}</div>
                  </>
                )}
              </div>

              <div className="panel p-5">
                <p className="eyebrow mb-3">How you watch</p>
                <dl className="space-y-2.5 text-[12px]">
                  <div className="flex justify-between gap-3"><dt className="text-faint">Pacing</dt><dd className="text-right font-semibold text-cream/85">{PACING_OPTIONS.find((p) => p.value === taste.pacing)?.label || 'No preference'}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-faint">Typical length</dt><dd className="text-right font-semibold text-cream/85">{LENGTH_OPTIONS.find((l) => l.value === taste.lengthPref)?.label || 'Any length'}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="shrink-0 text-faint">Decades</dt><dd className="text-right font-semibold text-cream/85">{decades.length ? decades.join(', ') : 'Open to all'}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="shrink-0 text-faint">Languages</dt><dd className="text-right font-semibold text-cream/85">{languages.length ? languages.slice(0, 5).join(', ') + (languages.length > 5 ? ` +${languages.length - 5}` : '') : 'Open to all'}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-faint">Animation</dt><dd className="text-right font-semibold text-cream/85">{AFFINITY_LABELS[taste.animation]}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-faint">Anime</dt><dd className="text-right font-semibold text-cream/85">{AFFINITY_LABELS[taste.anime]}</dd></div>
                </dl>
                <div className="mt-4 space-y-3.5 border-t border-white/[0.07] pt-4">
                  <div>
                    <div className="flex items-center justify-between text-[11px]"><span className="font-semibold text-cream/75">Horror tolerance</span><span className="text-faint">{taste.horrorTolerance <= 1 ? 'Low' : taste.horrorTolerance === 2 ? 'Moderate' : 'High'}</span></div>
                    <div className="meter mt-1.5"><span style={{ width: `${(taste.horrorTolerance / 4) * 100}%` }} /></div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[11px]"><span className="font-semibold text-cream/75">Experimental appetite</span><span className="text-faint">{taste.experimental <= 1 ? 'Low' : taste.experimental === 2 ? 'Moderate' : 'High'}</span></div>
                    <div className="meter mt-1.5"><span style={{ width: `${(taste.experimental / 4) * 100}%` }} /></div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[11px]"><span className="font-semibold text-cream/75">Indie vs. mainstream</span><span className="text-faint">{taste.indieAffinity < 35 ? 'Mainstream' : taste.indieAffinity > 65 ? 'Indie' : 'A mix'}</span></div>
                    <div className="meter mt-1.5"><span style={{ width: `${taste.indieAffinity}%` }} /></div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Letterboxd import */}
          <section>
            <LetterboxdImport
              taste={taste}
              persistUndo
              onApply={async (next) => { await saveTaste(next); }}
              onRestore={async (previous) => { await saveTaste(previous); }}
            />
          </section>

          {/* Reviews */}
          {reviewEntries.length > 0 && (
            <section>
              <SectionHeader
                eyebrow="Reviews"
                title="Your reviews"
                subtitle="Reviews you wrote. Your partner can see them on your profile and on each title page."
              />
              <div className="space-y-3">
                {reviewEntries.map(({ movieId, review }) => {
                  const movie = engineCatalog[movieId];
                  const rating = taste.rated[movieId];
                  return (
                    <article key={movieId} className="panel flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
                      {movie ? (
                        <Link to={`/movie/${movie.id}`} className="group flex min-w-0 flex-1 gap-4">
                          <div className="w-[54px] shrink-0 self-start overflow-hidden rounded-lg border border-white/10 shadow-lg transition-transform group-hover:scale-[1.03]"><MoviePoster movie={movie} size="w342" /></div>
                          <div className="min-w-0">
                            <h3 className="font-display text-[1.2rem] font-medium leading-tight tracking-[-0.015em] text-cream group-hover:text-brand-soft">{movie.title}</h3>
                            <p className="mt-1 text-[11.5px] font-semibold text-faint">{movie.year}{rating ? ` · ${rating} ★` : ''}{review.updatedAt ? ` · ${formatShortDate(review.updatedAt)}` : ''}</p>
                            <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-cream/85">{review.text}</p>
                          </div>
                        </Link>
                      ) : (
                        <div className="min-w-0 flex-1">
                          <div className="skeleton h-5 w-1/2" />
                          <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-cream/85">{review.text}</p>
                        </div>
                      )}
                      {rating ? <div className="shrink-0"><RatingStars value={rating} size={15} readOnly /></div> : null}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Favorites */}
          <section>
            {favoriteMovies.length > 0 ? (
              <MovieRow title="Favorite titles" subtitle="Titles you love most. They anchor your positive taste profile and help the engine read your tone.">
                {favoriteMovies.map((m) => <RowItem key={m.id}><MovieCard movie={m} badge={<span className="badge badge-brand !p-1.5"><Heart size={11} fill="currentColor" /></span>} /></RowItem>)}
              </MovieRow>
            ) : (
              <div>
                <SectionHeader eyebrow="Favorites" title="Favorite titles" subtitle="Rate titles 4–5 stars or add favorites from any detail page. Favorites anchor your positive taste profile." />
                <div className="panel">
                  <EmptyState icon={Heart} title="No favorite titles yet" text="Find a few movies and shows you love and rate them from their detail pages." action={<Link to="/discover" className="btn btn-primary">Browse Discover</Link>} />
                </div>
              </div>
            )}
            {resolving && favoriteMovies.length === 0 && favoriteIds.length > 0 && <p className="mt-3 flex items-center gap-2 text-[12px] text-faint"><Spinner className="h-3.5 w-3.5 text-brand" /> Loading your favorites…</p>}
          </section>

          {/* In progress */}
          {inProgressShows.length > 0 && (
            <section>
              <MovieRow title="In progress" subtitle="Shows you have started. Pick them up again, or mark them watched when you finish.">
                {inProgressShows.map((m) => <RowItem key={m.id}><MovieCard movie={m} badge={<span className="badge badge-mint !px-2 !py-1 !text-[10px]">In progress</span>} /></RowItem>)}
              </MovieRow>
            </section>
          )}

          {/* Disliked */}
          {dislikedIds.length > 0 && (
            <section>
              <SectionHeader eyebrow="Avoid" title="Titles you would rather skip" subtitle="Disliked titles are excluded from picks. Remove one from its detail page if you change your mind." />
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
                {dislikedIds.slice(0, 12).map((id) => {
                  const movie = engineCatalog[id];
                  if (!movie) return failed.includes(id) ? null : <div key={id}><div className="skeleton aspect-[2/3] !rounded-2xl" /></div>;
                  return <MovieCard key={id} movie={movie} badge={<span className="badge !bg-black/65 !p-1.5 !text-red-200 backdrop-blur"><Ban size={11} /></span>} />;
                })}
              </div>
              {dislikedMovies.length === 0 && resolving && <p className="mt-3 flex items-center gap-2 text-[12px] text-faint"><Spinner className="h-3.5 w-3.5 text-brand" /> Loading…</p>}
            </section>
          )}
        </div>

        {/* Side column */}
        <aside className="space-y-4 lg:sticky lg:top-6">
          <InstallCard />

          <section className="panel p-5">
            <p className="eyebrow mb-1.5">Your ratings</p>
            <h2 className="font-display text-[1.45rem] font-medium leading-tight tracking-[-0.02em] text-cream">How you rate</h2>
            {ratedEntries.length === 0 ? (
              <p className="mt-2.5 text-[12.5px] leading-relaxed text-muted">No ratings yet. Rate a few titles you have seen to give the engine something real to learn from.</p>
            ) : (
              <>
                <div className="mt-4 space-y-2">
                  {distribution.map(({ stars, count }) => {
                    const row = (
                      <>
                        <span className="flex w-8 shrink-0 items-center gap-1 font-semibold text-cream/70">{stars} <Star size={10} className="text-amber" fill="currentColor" /></span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-gradient-to-r from-brand to-plum" style={{ width: `${(count / maxDist) * 100}%` }} /></div>
                        <span className="w-4 shrink-0 text-right text-faint">{count}</span>
                      </>
                    );
                    return count > 0 ? (
                      <Link key={stars} to={`/ratings/${stars}`} title={`See all your ${stars}-star ratings`} className="-mx-1 flex items-center gap-2.5 rounded-lg px-1 py-0.5 text-[11px] transition-colors hover:bg-white/[0.05]">
                        {row}
                      </Link>
                    ) : (
                      <div key={stars} className="-mx-1 flex items-center gap-2.5 px-1 py-0.5 text-[11px] opacity-55">{row}</div>
                    );
                  })}
                </div>
                {topRated.length > 0 && (
                  <div className="mt-5 border-t border-white/[0.07] pt-4">
                    <p className="mb-2.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">Your top ratings</p>
                    <div className="space-y-2.5">
                      {topRated.map(({ movie, rating }) => movie && (
                        <Link key={movie.id} to={`/movie/${movie.id}`} className="group flex items-center gap-3">
                          <div className="w-9 shrink-0 overflow-hidden rounded-md border border-white/10"><MoviePoster movie={movie} size="w342" /></div>
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-1 text-[12px] font-semibold text-cream group-hover:text-brand-soft">{movie.title}</p>
                            <RatingStars value={rating} size={11} readOnly className="mt-0.5" />
                          </div>
                          <span className="text-[11px] font-bold text-amber">{rating}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
                <Link to="/history" className="btn btn-secondary btn-sm mt-4 w-full">See full rating history</Link>
              </>
            )}
          </section>

          <section className="panel p-5">
            <p className="eyebrow mb-1.5">Settings</p>
            <h2 className="font-display text-[1.45rem] font-medium leading-tight tracking-[-0.02em] text-cream">Account & region</h2>
            <dl className="mt-3.5 space-y-2.5 text-[12px]">
              <div className="flex justify-between gap-3"><dt className="text-faint">Name</dt><dd className="truncate font-semibold text-cream/85">{profile.displayName}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-faint">Email</dt><dd className="truncate font-semibold text-cream/85">{profile.email}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-faint">Streaming region</dt><dd className="font-semibold text-cream/85">{REGIONS.find((r) => r.code === region)?.label || region}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-faint">Partner</dt><dd className="font-semibold text-cream/85">{partner && couple ? partner.displayName : 'Not connected'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-faint">Member since</dt><dd className="font-semibold text-cream/85">{profile.createdAt ? formatShortDate(profile.createdAt) : '—'}</dd></div>
            </dl>
            <div className="mt-4 space-y-2">
              <button type="button" onClick={openEdit} className="btn btn-secondary btn-sm w-full"><Settings2 size={14} /> Edit profile & preferences</button>
              {couple ? (
                <Link to="/couple" className="btn btn-ghost btn-sm w-full"><Users size={14} /> Open couple profile</Link>
              ) : (
                <Link to="/couple" className="btn btn-ghost btn-sm w-full"><Users size={14} /> Connect your partner</Link>
              )}
            </div>
            <p className="mt-3.5 text-[11px] leading-relaxed text-faint">Streaming region controls which provider availability is shown in Night Setup and on detail pages. Changing it does not change your taste profile.</p>

            <div className="mt-4 space-y-2 border-t border-white/[0.07] pt-4">
              <p className="eyebrow">Notifications</p>
              {notificationPermission === 'unsupported' ? (
                <p className="text-[11px] leading-relaxed text-faint">Browser notifications are not available in this browser.</p>
              ) : (
                <>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notificationsOn}
                    onClick={() => void handleToggleNotifications()}
                    disabled={notificationBusy}
                    className="btn btn-secondary btn-sm w-full justify-between"
                  >
                    <span className="flex items-center gap-2">{notificationBusy ? <Spinner className="h-3.5 w-3.5" /> : <Bell size={14} />} Browser notifications</span>
                    <span className={notificationsOn ? 'text-mint' : 'text-faint'}>{notificationsOn ? 'On' : 'Off'}</span>
                  </button>
                  <p className="text-[11px] leading-relaxed text-faint">Get a notification when your partner connects, starts a night, or confirms a pick. Browser notifications work while SceneMate is open. With cloud accounts, Web Push also delivers them when SceneMate is closed.</p>
                  {backendMode === 'cloud' && notificationsOn && (
                    <p className={`text-[11px] leading-relaxed ${pushActive ? 'text-mint' : 'text-amber'}`}>
                      {pushActive ? 'Background delivery is on for this device.' : 'Background delivery is not active on this device. Turn notifications off and on again to retry.'}
                    </p>
                  )}
                  {notificationPermission === 'denied' && <p className="text-[11px] leading-relaxed text-amber">Notifications are blocked in your browser settings.</p>}
                  {notificationError && <p className="text-[11px] leading-relaxed text-red-300">{notificationError}</p>}
                </>
              )}
            </div>

            <div className="mt-4 space-y-2 border-t border-white/[0.07] pt-4">
              <p className="eyebrow">Evaluation</p>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(profile.evaluationConsent)}
                onClick={() => void handleToggleEvaluationConsent()}
                disabled={evaluationConsentBusy}
                className="btn btn-secondary btn-sm w-full justify-between"
              >
                <span className="flex items-center gap-2">{evaluationConsentBusy ? <Spinner className="h-3.5 w-3.5" /> : <Sparkles size={14} />} Share anonymous session logs</span>
                <span className={profile.evaluationConsent ? 'text-mint' : 'text-faint'}>{profile.evaluationConsent ? 'On' : 'Off'}</span>
              </button>
              <p className="text-[11px] leading-relaxed text-faint">
                When you and your partner both turn this on, SceneMate saves an anonymous summary of finished nights: title choices, swipe decisions, confidence, timing and undo counts. We use it to measure top-pick and mutual-match rates and to tune weights. It has no names, emails or partner names. Turn it off to stop logging and remove logs from your sessions.
              </p>
              {evaluationConsentError && <p className="text-[11px] leading-relaxed text-red-300">{evaluationConsentError}</p>}
            </div>

            <div className="mt-4 space-y-2 border-t border-white/[0.07] pt-4">
              <p className="eyebrow">Your data</p>
              {exportError && <ErrorBanner message={exportError} />}
              <button type="button" onClick={() => void handleExportData()} disabled={exportBusy} className="btn btn-ghost btn-sm w-full">
                {exportBusy ? <Spinner className="h-3.5 w-3.5" /> : <Download size={14} />} {exportBusy ? 'Preparing export…' : 'Export my data'}
              </button>
              <p className="text-[11px] leading-relaxed text-faint">Downloads a JSON file with your profile, taste, couple data, nights, push notification devices and pending offline swipes.</p>
              <button
                type="button"
                onClick={() => { setClearConfirmOpen(false); setClearError(''); setPrivacyOpen(true); }}
                className="btn btn-ghost btn-sm w-full"
              >
                <ShieldAlert size={14} /> Privacy & data
              </button>
              <p className="text-[11px] leading-relaxed text-faint">See what is stored in this browser and in the cloud, or clear local data on this device.</p>
            </div>

            {backendMode === 'cloud' && (
              <div className="mt-4 space-y-2 border-t border-white/[0.07] pt-4">
                <p className="eyebrow">Account & security</p>
                <button type="button" onClick={() => { setSecurityError(''); setSecurityOpen(true); }} className="btn btn-ghost btn-sm w-full"><KeyRound size={14} /> Change password</button>
                <button type="button" onClick={() => { setSecurityError(''); setEmailOpen(true); }} className="btn btn-ghost btn-sm w-full"><Mail size={14} /> Change email</button>
                <button type="button" onClick={() => void handleSignOutAll()} disabled={securityBusy !== ''} className="btn btn-ghost btn-sm w-full">
                  {securityBusy === 'signoutall' ? <Spinner className="h-3.5 w-3.5" /> : <LogOut size={14} />} Sign out of all devices
                </button>
                <button type="button" onClick={() => { setDeleteConfirm(''); setSecurityError(''); setDeleteOpen(true); }} className="btn btn-ghost btn-sm w-full text-red-300 hover:bg-danger/10 hover:text-red-200"><Trash2 size={14} /> Delete account</button>
              </div>
            )}
            {backendMode === 'demo' && (
              <p className="mt-3.5 text-[11px] leading-relaxed text-faint">Password reset, email change, sign out of all devices and account deletion turn on when Supabase cloud accounts are connected.</p>
            )}
          </section>
        </aside>
      </div>

      {/* Edit modal */}
      <Modal open={editOpen} onClose={() => { if (!saving) setEditOpen(false); }} eyebrow="Edit profile" title="Tune your taste" wide>
        {form && (
          <form onSubmit={handleSave} className="space-y-6">
            {formError && <ErrorBanner message={formError} />}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="field-label">Display name</span>
                <input className="field mt-1.5" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} maxLength={40} autoComplete="name" />
              </label>
              <label className="block">
                <span className="field-label">Streaming region</span>
                <select className="field mt-1.5" value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })}>
                  {REGIONS.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
                </select>
              </label>
            </div>

            <div>
              <p className="field-label mb-2">Favorite genres</p>
              <div className="flex flex-wrap gap-1.5">
                {GENRES.map((g) => {
                  const on = form.favoriteGenres.includes(g);
                  return (
                    <button key={g} type="button" onClick={() => setForm({ ...form, favoriteGenres: toggle(form.favoriteGenres, g) })} className={`chip chip-sm ${on ? 'chip-active' : ''}`} aria-pressed={on}>
                      {on && <Check size={11} />} {g === 'Science Fiction' ? 'Sci-Fi' : g}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="field-label mb-2">Storytelling styles</p>
              <div className="flex flex-wrap gap-1.5">
                {THEMES.map((t) => {
                  const on = form.favoriteThemes.includes(t.id);
                  return (
                    <button key={t.id} type="button" title={t.description} onClick={() => setForm({ ...form, favoriteThemes: toggle(form.favoriteThemes, t.id) })} className={`chip chip-sm ${on ? 'chip-active' : ''}`} aria-pressed={on}>
                      {on && <Check size={11} />} {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <PersonSearch
              id="favorite-directors-search"
              label="Favorite directors"
              hint="Search by name, then press Enter or click a match to add. You can also favorite directors from any title page."
              people={peopleSuggestions.directors}
              selected={form.favoriteDirectors}
              onChange={(favoriteDirectors) => setForm({ ...form, favoriteDirectors })}
            />

            <PersonSearch
              id="favorite-actors-search"
              label="Favorite actors"
              hint="Search by name, then press Enter or click a match to add. Favorites boost titles with people you follow and count toward couple compatibility."
              people={peopleSuggestions.actors}
              selected={form.favoriteActors}
              onChange={(favoriteActors) => setForm({ ...form, favoriteActors })}
            />

            <div>
              <p className="field-label mb-2">Moods you seek</p>
              <div className="flex flex-wrap gap-1.5">
                {EMOTIONS.map((e) => {
                  const on = form.emotions.includes(e.id);
                  return (
                    <button key={e.id} type="button" onClick={() => setForm({ ...form, emotions: toggle(form.emotions, e.id) })} className={`chip chip-sm ${on ? 'chip-active' : ''}`} aria-pressed={on}>
                      {on && <Check size={11} />} {e.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="field-label">Preferred pacing</span>
                <select className="field mt-1.5" value={form.pacing} onChange={(e) => setForm({ ...form, pacing: e.target.value as Pacing })}>
                  {PACING_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label} — {p.hint}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="field-label">Preferred runtime</span>
                <select className="field mt-1.5" value={form.lengthPref} onChange={(e) => setForm({ ...form, lengthPref: e.target.value as LengthPref })}>
                  {LENGTH_OPTIONS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="field-label">Animation</span>
                <select className="field mt-1.5" value={form.animation} onChange={(e) => setForm({ ...form, animation: e.target.value as AffinityLevel })}>
                  {(['love', 'ok', 'avoid'] as AffinityLevel[]).map((v) => <option key={v} value={v}>{AFFINITY_LABELS[v]}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="field-label">Anime</span>
                <select className="field mt-1.5" value={form.anime} onChange={(e) => setForm({ ...form, anime: e.target.value as AffinityLevel })}>
                  {(['love', 'ok', 'avoid'] as AffinityLevel[]).map((v) => <option key={v} value={v}>{AFFINITY_LABELS[v]}</option>)}
                </select>
              </label>
            </div>

            <div>
              <p className="field-label mb-2">Favorite decades</p>
              <div className="flex flex-wrap gap-1.5">
                {DECADES.map((d) => {
                  const on = form.decades.includes(d.value);
                  return (
                    <button key={d.value} type="button" onClick={() => setForm({ ...form, decades: toggle(form.decades, d.value) })} className={`chip chip-sm ${on ? 'chip-active' : ''}`} aria-pressed={on}>
                      {on && <Check size={11} />} {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="field-label mb-2">Languages you are open to</p>
              <div className="flex flex-wrap gap-1.5">
                {LANGUAGES.map((l) => {
                  const on = form.languages.includes(l.code);
                  return (
                    <button key={l.code} type="button" onClick={() => setForm({ ...form, languages: toggle(form.languages, l.code) })} className={`chip chip-sm ${on ? 'chip-active' : ''}`} aria-pressed={on}>
                      {on && <Check size={11} />} {l.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-faint">Leave all unselected to stay open to every language.</p>
            </div>

            <div className="grid gap-5 sm:grid-cols-3">
              <label className="block">
                <span className="field-label flex items-center justify-between">Horror tolerance <span className="text-faint">{form.horrorTolerance}/4</span></span>
                <input type="range" min={0} max={4} step={1} value={form.horrorTolerance} onChange={(e) => setForm({ ...form, horrorTolerance: Number(e.target.value) })} className="mt-3 w-full accent-[#ff8aa8]" aria-valuetext={`${form.horrorTolerance} of 4`} />
                <span className="mt-1 block text-[10.5px] text-faint">0 = avoid entirely · 4 = love a scare</span>
              </label>
              <label className="block">
                <span className="field-label flex items-center justify-between">Experimental appetite <span className="text-faint">{form.experimental}/4</span></span>
                <input type="range" min={0} max={4} step={1} value={form.experimental} onChange={(e) => setForm({ ...form, experimental: Number(e.target.value) })} className="mt-3 w-full accent-[#ff8aa8]" aria-valuetext={`${form.experimental} of 4`} />
                <span className="mt-1 block text-[10.5px] text-faint">0 = conventional · 4 = bring on the weird</span>
              </label>
              <label className="block">
                <span className="field-label flex items-center justify-between">Indie affinity <span className="text-faint">{form.indieAffinity}%</span></span>
                <input type="range" min={0} max={100} step={5} value={form.indieAffinity} onChange={(e) => setForm({ ...form, indieAffinity: Number(e.target.value) })} className="mt-3 w-full accent-[#ff8aa8]" aria-valuetext={`${form.indieAffinity} percent`} />
                <span className="mt-1 block text-[10.5px] text-faint">0 = blockbusters · 100 = indie all the way</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-white/[0.07] pt-5">
              <button type="button" onClick={() => setEditOpen(false)} disabled={saving} className="btn btn-ghost">Cancel</button>
              <button type="submit" disabled={saving} className="btn btn-primary">{saving ? <Spinner className="h-4 w-4" /> : <Check size={15} />} {saving ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Change password */}
      <Modal open={securityOpen} onClose={() => { if (!securityBusy) { setSecurityOpen(false); setSecurityError(''); setNewPassword(''); setConfirmPassword(''); } }} eyebrow="Account & security" title="Change password">
        <form onSubmit={handlePasswordChange} className="space-y-4">
          {securityError && <ErrorBanner message={securityError} />}
          <label className="block">
            <span className="field-label">New password</span>
            <input type="password" className="field mt-1.5" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" minLength={6} placeholder="At least 6 characters" required />
          </label>
          <label className="block">
            <span className="field-label">Confirm new password</span>
            <input type="password" className="field mt-1.5" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" minLength={6} required />
          </label>
          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => { setSecurityOpen(false); setSecurityError(''); setNewPassword(''); setConfirmPassword(''); }} disabled={securityBusy !== ''} className="btn btn-ghost">Cancel</button>
            <button type="submit" disabled={securityBusy !== ''} className="btn btn-primary">{securityBusy === 'password' ? <Spinner className="h-4 w-4" /> : <Check size={15} />} Save password</button>
          </div>
        </form>
      </Modal>

      {/* Change email */}
      <Modal open={emailOpen} onClose={() => { if (!securityBusy) { setEmailOpen(false); setSecurityError(''); setNewEmail(''); } }} eyebrow="Account & security" title="Change email">
        <form onSubmit={handleEmailChange} className="space-y-4">
          {securityError && <ErrorBanner message={securityError} />}
          <p className="text-[12.5px] leading-relaxed text-muted">Current email: <span className="font-semibold text-cream">{profile.email}</span>. Supabase may send a confirmation link to the new address before the change takes effect.</p>
          <label className="block">
            <span className="field-label">New email</span>
            <input type="email" className="field mt-1.5" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} autoComplete="email" placeholder="new@example.com" required />
          </label>
          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => { setEmailOpen(false); setSecurityError(''); setNewEmail(''); }} disabled={securityBusy !== ''} className="btn btn-ghost">Cancel</button>
            <button type="submit" disabled={securityBusy !== ''} className="btn btn-primary">{securityBusy === 'email' ? <Spinner className="h-4 w-4" /> : <Mail size={15} />} Update email</button>
          </div>
        </form>
      </Modal>

      {/* Delete account */}
      <Modal open={deleteOpen} onClose={() => { if (!securityBusy) { setDeleteOpen(false); setDeleteConfirm(''); setSecurityError(''); } }} eyebrow="Account & security" title="Delete account">
        <form onSubmit={handleDeleteAccount} className="space-y-4">
          {securityError && <ErrorBanner message={securityError} />}
          <div className="flex items-start gap-3 rounded-2xl border border-danger/25 bg-danger/10 p-3.5 text-[12.5px] leading-relaxed text-red-100">
            <ShieldAlert size={18} className="mt-0.5 shrink-0" />
            <p>This permanently deletes your profile, taste data, sessions, invite codes, shared couple row and push notification subscriptions. Your partner keeps their own account, but shared list and history data will be gone. This browser's cached copy is cleared too. This cannot be undone.</p>
          </div>
          <label className="block">
            <span className="field-label">Type DELETE to confirm</span>
            <input className="field mt-1.5" value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} autoComplete="off" placeholder="DELETE" required />
          </label>
          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => { setDeleteOpen(false); setDeleteConfirm(''); setSecurityError(''); }} disabled={securityBusy !== ''} className="btn btn-ghost">Keep my account</button>
            <button type="submit" disabled={securityBusy !== ''} className="btn btn-primary !bg-[#b83246] !text-white">{securityBusy === 'delete' ? <Spinner className="h-4 w-4" /> : <Trash2 size={15} />} Delete account</button>
          </div>
        </form>
      </Modal>

      {/* Privacy and data */}
      <Modal open={privacyOpen} onClose={() => { if (!clearBusy) { setPrivacyOpen(false); setClearConfirmOpen(false); setClearError(''); } }} eyebrow="Privacy & data" title="What SceneMate stores" wide>
        <div className="space-y-4">
          {clearError && <ErrorBanner message={clearError} />}
          <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
            <h3 className="font-display text-[1.25rem] font-medium tracking-[-0.02em] text-cream">In this browser</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[12px] leading-relaxed text-muted">
              <li>Sign-in session and account ID for cloud accounts. Supabase keeps this in browser storage.</li>
              <li>Offline copy of your profile, partner name, couple and recent nights, plus any swipes waiting to sync.</li>
              <li>Notification choice, this browser&apos;s push subscription ID, and a short-lived cache of title details and images.</li>
              <li>Streaming-service choices, your choice to hide the install banner, and a Letterboxd import undo snapshot that expires after 24 hours.</li>
              <li>Local error reports (newest 20) with emails, tokens, passwords, query strings and route IDs removed.</li>
              <li>App and title artwork assets cached by the service worker so SceneMate can open offline.</li>
            </ul>
          </section>

          {backendMode === 'cloud' ? (
            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
              <h3 className="font-display text-[1.25rem] font-medium tracking-[-0.02em] text-cream">In your cloud account</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[12px] leading-relaxed text-muted">
                <li>Account email and sign-in data in Supabase Auth. Supabase handles your password; SceneMate never stores it.</li>
                <li>Your profile: display name, email, region, time zone, taste profile, ratings, favorites, dislikes, watchlist and watched titles.</li>
                <li>Couple data: shared watchlist, joint watched history, successful picks and member IDs.</li>
                <li>Nights: filters, mood notes, swipes, results, confirmations and schedule times. If you and your partner both opt in, a session also keeps an anonymous evaluation log with title choices, swipe decisions, confidence, timing and undo counts.</li>
                <li>Your evaluation consent choice in Profile.</li>
                <li>Short-lived invite codes and push subscriptions for devices where notifications are on (device endpoint, browser encryption keys and timestamps).</li>
              </ul>
              <p className="mt-3 text-[11px] leading-relaxed text-faint">Your connected partner can read your profile and taste data and shared couple data. Other users cannot. The push sender uses the service role only on the server to deliver notifications. In cloud mode, sanitized error reports without emails, tokens or passwords may be sent to the Cloudflare Worker log.</p>
            </section>
          ) : (
            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
              <h3 className="font-display text-[1.25rem] font-medium tracking-[-0.02em] text-cream">In local demo mode</h3>
              <p className="mt-2 text-[12px] leading-relaxed text-muted">There is no cloud account. Demo accounts (with password hashes), tastes, couple data, movie nights and error reports stay in this browser only. Anonymous evaluation logs, when both partners opt in, stay in this browser too. Nothing is sent to Supabase or the error-report endpoint.</p>
            </section>
          )}

          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
            {!clearConfirmOpen ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-[420px] text-[11.5px] leading-relaxed text-muted">
                  {backendMode === 'cloud'
                    ? 'Clear cached and offline data on this device without deleting your cloud account.'
                    : 'Erase all local demo accounts and data on this device.'}
                </p>
                <button type="button" onClick={() => setClearConfirmOpen(true)} className="btn btn-ghost btn-sm">
                  <Trash2 size={14} /> Clear browser data
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[12px] leading-relaxed text-amber">
                  {backendMode === 'cloud'
                    ? 'This removes offline copies, pending offline swipes, local caches, local error reports, notification setup and streaming-service choices on this device. Your cloud account stays. This cannot be undone.'
                    : 'This removes all demo accounts, tastes, nights, caches and preferences on this device. You will be signed out. This cannot be undone.'}
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={() => { setClearConfirmOpen(false); setClearError(''); }} disabled={clearBusy} className="btn btn-ghost btn-sm">Cancel</button>
                  <button type="button" onClick={() => void handleClearBrowserData()} disabled={clearBusy} className="btn btn-sm !bg-[#b83246] !text-white">
                    {clearBusy ? <Spinner className="h-3.5 w-3.5" /> : <Trash2 size={14} />} Clear data
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
            <h3 className="font-display text-[1.25rem] font-medium tracking-[-0.02em] text-cream">Legal and trust</h3>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">Read the rules, privacy policy, storage notice, movie-data attribution and contact details.</p>
            <TrustLinks className="mt-2.5 text-[12px]" ariaLabel="Legal and trust in dialog" />
          </div>

          <div className="flex justify-end">
            <button type="button" onClick={() => { if (!clearBusy) { setPrivacyOpen(false); setClearConfirmOpen(false); setClearError(''); } }} disabled={clearBusy} className="btn btn-secondary btn-sm">Close</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

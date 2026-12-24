import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, Check, Copy, Heart, HeartHandshake, Link2, Play, Share2, Sparkles, Star, UserPlus, UserRound, Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MovieCard, MovieRow, RowItem } from '../components/MovieCard';
import { MoviePoster } from '../components/MoviePoster';
import { Avatar, ErrorBanner, SectionHeader, Spinner } from '../components/Ui';
import { defaultFilters, featureLabel, THEMES } from '../lib/constants';
import { rankMovies } from '../lib/recommendation';
import { appUrl, formatShortDate, percentage } from '../lib/format';
import type { MovieSession } from '../types';
import { priorityFirst } from '../lib/watchlist';

function overlapRatio(a: string[], b: string[]): { ratio: number; shared: string[] } {
  const setA = new Set(a);
  const setB = new Set(b);
  const shared = [...setA].filter((x) => setB.has(x));
  const union = new Set([...setA, ...setB]);
  return { ratio: union.size ? shared.length / union.size : 0, shared };
}

function MeterRow({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="text-[12.5px] font-bold text-cream">{label}</span>
        <span className="text-[12px] font-bold text-brand">{percentage(value)}</span>
      </div>
      <div className="meter"><span style={{ width: `${Math.max(3, value * 100)}%` }} /></div>
      <p className="mt-1.5 text-[11px] leading-snug text-faint">{hint}</p>
    </div>
  );
}

export function CouplePage() {
  const { profile, partner, couple, user, createInviteCode, joinCouple, engineCatalog, sessions, notify } = useApp();
  const [searchParams] = useSearchParams();
  const [code, setCode] = useState(searchParams.get('code') || '');
  const [inviteCode, setInviteCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    const c = searchParams.get('code');
    if (c) setCode(c.toUpperCase());
  }, [searchParams]);

  async function handleCreateInvite() {
    setError('');
    setCreating(true);
    try {
      const next = await createInviteCode();
      setInviteCode(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create an invite code.');
    } finally {
      setCreating(false);
    }
  }

  async function handleJoin() {
    setError('');
    setJoining(true);
    try {
      const joined = await joinCouple(code);
      notify(`You are now connected with ${joined.memberIds.length === 2 ? 'your partner' : 'them'}.`, 'success');
      setCode('');
      setInviteCode('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join with that code.');
    } finally {
      setJoining(false);
    }
  }

  async function copyText(text: string, which: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setError('Clipboard is blocked in this browser. Select and copy the code manually.');
    }
  }

  const bridgePicks = useMemo(() => {
    if (!profile || !partner || !user) return [];
    const virtual: MovieSession = {
      id: 'couple-bridge', code: 'BRIDGE', hostId: user.id, memberIds: [profile.id, partner.id], coupleId: couple?.id || null,
      mode: 'couple', status: 'swiping', filters: { ...defaultFilters(), allowRewatches: false, exploration: 0.28 },
      participants: {}, swipes: [], confirmations: [], createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(),
    };
    const movies = Object.values(engineCatalog).filter((m) => m.posterPath && m.runtime > 0 && m.genres.length > 0 && m.overview);
    try {
      return rankMovies({ movies, session: virtual, profileA: profile, profileB: partner, couple, catalog: engineCatalog }).ranked.slice(0, 6);
    } catch { return []; }
  }, [profile, partner, couple, user, engineCatalog]);

  if (!partner) {
    const shareLink = inviteCode ? appUrl(`couple?code=${inviteCode}`) : '';
    return (
      <div className="page-wrap pb-8 pt-6 md:pt-10">
        <div className="mx-auto max-w-[920px]">
          <div className="mb-8 max-w-[620px]">
            <p className="eyebrow mb-2.5">Couple profile</p>
            <h1 className="font-display text-balance text-[2.3rem] font-medium leading-[1.03] tracking-[-0.03em] text-cream sm:text-[3rem]">Two people. One great pick.</h1>
            <p className="mt-3 text-[0.95rem] leading-relaxed text-muted">Connect your accounts to build a shared taste profile. You keep your own preferences, and SceneMate learns what you enjoy together.</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <section className="panel p-5 sm:p-6">
              <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-brand/15 text-brand"><Share2 size={20} /></span>
              <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-cream">Invite your partner</h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">Create a private code and send it to the person you watch with. It stays valid for seven days.</p>
              {!inviteCode ? (
                <button type="button" onClick={handleCreateInvite} disabled={creating} className="btn btn-primary mt-5 w-full">
                  {creating ? <Spinner className="h-4 w-4" /> : <Link2 size={16} />} Create invite code
                </button>
              ) : (
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => void copyText(inviteCode, 'code')}
                    className="group flex w-full items-center justify-between rounded-2xl border border-brand/35 bg-brand/[0.08] px-4 py-4 text-left"
                    aria-label="Copy invite code"
                  >
                    <span>
                      <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-brand">Your invite code</span>
                      <span className="font-display mt-1 block text-[2.1rem] font-semibold leading-none tracking-[0.16em] text-cream">{inviteCode}</span>
                    </span>
                    <span className="text-muted group-hover:text-cream">{copied === 'code' ? <Check size={20} className="text-mint" /> : <Copy size={20} />}</span>
                  </button>
                  <div className="mt-2.5 flex gap-2">
                    <button type="button" onClick={() => void copyText(shareLink, 'link')} className="btn btn-secondary btn-sm flex-1">
                      {copied === 'link' ? <Check size={14} className="text-mint" /> : <Copy size={14} />} {copied === 'link' ? 'Link copied' : 'Copy invite link'}
                    </button>
                    <button type="button" onClick={handleCreateInvite} disabled={creating} className="btn btn-ghost btn-sm">New code</button>
                  </div>
                  <p className="mt-3 flex items-center gap-1.5 text-[11px] text-faint"><span className="h-1.5 w-1.5 rounded-full bg-amber" /> Waiting for your partner to enter the code</p>
                </div>
              )}
            </section>

            <section className="panel p-5 sm:p-6">
              <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-plum/15 text-plum"><UserPlus size={20} /></span>
              <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-cream">Have a code?</h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">Enter the code your partner sent. Your individual profiles stay separate and private.</p>
              <label htmlFor="partner-code" className="field-label mt-5">Partner’s invite code</label>
              <input
                id="partner-code"
                className="field text-center font-display !text-xl font-semibold uppercase tracking-[0.2em]"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                placeholder="ABC123"
                maxLength={6}
                autoComplete="off"
                onKeyDown={(e) => { if (e.key === 'Enter' && code.length >= 4) void handleJoin(); }}
              />
              <button type="button" onClick={handleJoin} disabled={joining || code.trim().length < 4} className="btn btn-cream mt-3 w-full">
                {joining ? <Spinner className="h-4 w-4" /> : <HeartHandshake size={16} />} Connect with partner
              </button>
            </section>
          </div>

          {error && <div className="mt-4"><ErrorBanner message={error} /></div>}

        </div>
      </div>
    );
  }

  const tasteA = profile!.taste;
  const tasteB = partner.taste;
  const genreOverlap = overlapRatio(tasteA.favoriteGenres, tasteB.favoriteGenres);
  const themeOverlap = overlapRatio(tasteA.favoriteThemes, tasteB.favoriteThemes);
  const peopleA = [...tasteA.favoriteDirectors, ...tasteA.favoriteActors];
  const peopleB = [...tasteB.favoriteDirectors, ...tasteB.favoriteActors];
  const peopleOverlap = overlapRatio(peopleA, peopleB);
  const eraOverlap = overlapRatio([...tasteA.languages, ...tasteA.decades.map(String)], [...tasteB.languages, ...tasteB.decades.map(String)]);

  const sharedRatedIds = Object.keys(tasteA.rated).filter((id) => tasteB.rated[id] !== undefined);
  const ratingAgreement = sharedRatedIds.length
    ? sharedRatedIds.reduce((sum, id) => sum + (1 - Math.abs(tasteA.rated[id] - tasteB.rated[id]) / 4), 0) / sharedRatedIds.length
    : null;
  const ratingMetric = ratingAgreement ?? 0.5;
  const bothReady = profile!.onboardingComplete && partner.onboardingComplete;
  const availableMetrics = [
    genreOverlap.ratio > 0 ? 0.3 : 0,
    themeOverlap.ratio > 0 ? 0.25 : 0,
    peopleOverlap.ratio > 0 ? 0.12 : 0,
    ratingAgreement !== null ? 0.2 : 0,
    eraOverlap.ratio > 0 ? 0.13 : 0,
  ];
  const totalWeight = availableMetrics.reduce((a, b) => a + b, 0) || 1;
  const overall = bothReady
    ? (genreOverlap.ratio * (genreOverlap.ratio > 0 ? 0.3 : 0) + themeOverlap.ratio * (themeOverlap.ratio > 0 ? 0.25 : 0) + peopleOverlap.ratio * (peopleOverlap.ratio > 0 ? 0.12 : 0) + ratingMetric * (ratingAgreement !== null ? 0.2 : 0) + eraOverlap.ratio * (eraOverlap.ratio > 0 ? 0.13 : 0)) / totalWeight
    : 0;

  const bothLoved = (couple?.jointWatched || []).filter((j) => (j.ratingA || 0) >= 4 && (j.ratingB || 0) >= 4);
  const oneLoved = (couple?.jointWatched || []).filter((j) => j.ratingA !== undefined && j.ratingB !== undefined && ((j.ratingA >= 4 && j.ratingB < 3.5) || (j.ratingB >= 4 && j.ratingA < 3.5)));
  const sharedThemeLabels = themeOverlap.shared.map((id) => THEMES.find((t) => t.id === id)?.label || id);
  const confirmedSessions = sessions.filter((s) => s.status === 'confirmed');
  const bridgeMovies = bridgePicks.map((p) => ({ pick: p, movie: engineCatalog[p.movieId] })).filter((x) => x.movie);
  const prioritySet = new Set(couple?.priorityWatchlist ?? []);
  const sharedWatch = priorityFirst(couple?.sharedWatchlist || [], couple?.priorityWatchlist).map((id) => engineCatalog[id]).filter(Boolean);
  const topGenresA = profile!.taste.favoriteGenres.slice(0, 3);
  const topGenresB = partner.taste.favoriteGenres.slice(0, 3);
  const themesA = profile!.taste.favoriteThemes.slice(0, 3).map((id) => THEMES.find((t) => t.id === id)?.label || featureLabel(`theme:${id}`));
  const themesB = partner.taste.favoriteThemes.slice(0, 3).map((id) => THEMES.find((t) => t.id === id)?.label || featureLabel(`theme:${id}`));

  return (
    <div className="page-wrap pb-8 pt-6 md:pt-10">
      <section className="relative mb-8 overflow-hidden rounded-[1.75rem] border border-white/[0.08] bg-surface p-5 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand/10 blur-[90px]" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4 sm:gap-5">
            <div className="flex -space-x-4">
              <Avatar name={profile!.displayName} size="xl" className="ring-4 ring-[#121218]" />
              <Avatar name={partner.displayName} size="xl" className="ring-4 ring-[#121218]" />
            </div>
            <div>
              <p className="eyebrow mb-1.5">Couple profile</p>
              <h1 className="font-display text-balance text-[2rem] font-medium leading-[1.02] tracking-[-0.03em] text-cream sm:text-[2.6rem]">{profile!.displayName.split(' ')[0]} <span className="text-brand">&</span> {partner.displayName.split(' ')[0]}</h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
                <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-mint" /> Connected {formatShortDate(couple?.createdAt)}</span>
                <span className="text-faint">·</span>
                <span>{confirmedSessions.length} night{confirmedSessions.length === 1 ? '' : 's'} completed</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link to="/couple/partner" className="btn btn-secondary"><UserRound size={16} /> View partner profile</Link>
            <Link to="/watchlist?tab=shared" className="btn btn-secondary"><Heart size={16} /> Shared watchlist</Link>
            <Link to="/night/new" className="btn btn-primary"><Play size={16} /> Start a night</Link>
          </div>
        </div>
      </section>

      {!bothReady && (
        <div className="mb-6 rounded-2xl border border-amber/25 bg-amber/[0.07] p-4 text-[13px] leading-relaxed text-amber/90">
          One of you has not finished the taste profile yet. Compatibility numbers will be more meaningful when both profiles are complete.
        </div>
      )}

      <div className="mb-10 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <section className="panel p-5 sm:p-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="eyebrow mb-1.5">Taste compatibility</p>
              <h2 className="font-display text-[1.8rem] font-medium leading-none tracking-[-0.025em] text-cream">{bothReady ? percentage(overall) : '—'}</h2>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">Built from what overlaps and how closely your ratings agree. It is not a chance of success.</p>
            </div>
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-4 border-brand/25 bg-brand/[0.07] text-brand">
              <HeartHandshake size={26} />
            </div>
          </div>
          <div className="mt-6 space-y-5">
            <MeterRow label="Genres" value={genreOverlap.ratio} hint={genreOverlap.shared.length ? `Shared: ${genreOverlap.shared.slice(0, 4).join(', ')}` : 'No shared favorite genres yet.'} />
            <MeterRow label="Storytelling" value={themeOverlap.ratio} hint={sharedThemeLabels.length ? `Shared: ${sharedThemeLabels.slice(0, 3).join(', ')}` : 'No shared storytelling styles picked yet.'} />
            <MeterRow label="Ratings on titles you both rated" value={ratingMetric} hint={ratingAgreement !== null ? `${sharedRatedIds.length} title${sharedRatedIds.length === 1 ? '' : 's'} in common. Closer ratings score higher.` : 'Rate more titles to measure this.'} />
            <MeterRow label="Directors & actors" value={peopleOverlap.ratio} hint={peopleOverlap.shared.length ? `Both follow ${peopleOverlap.shared.slice(0, 3).join(', ')}.` : 'No shared favorites in people yet.'} />
            <MeterRow label="Eras & languages" value={eraOverlap.ratio} hint={eraOverlap.shared.length ? 'You welcome many of the same eras and languages.' : 'Your era and language picks differ.'} />
          </div>
        </section>

        <div className="space-y-4">
          <section className="panel p-5 sm:p-6">
            <p className="eyebrow mb-1.5">Shared interests</p>
            <h2 className="font-display text-[1.7rem] font-medium leading-tight tracking-[-0.02em] text-cream">Where you meet</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {genreOverlap.shared.map((g) => <span key={g} className="badge badge-brand !px-3 !py-1.5 !text-[11px]">{g}</span>)}
              {sharedThemeLabels.map((t) => <span key={t} className="badge badge-plum !px-3 !py-1.5 !text-[11px]">{t}</span>)}
              {peopleOverlap.shared.map((p) => <span key={p} className="badge badge-mint !px-3 !py-1.5 !text-[11px]">{p}</span>)}
              {(couple?.jointWatched || []).filter((j) => (j.ratingA || 0) >= 4 && (j.ratingB || 0) >= 4).slice(0, 3).map((j) => engineCatalog[j.movieId]).filter(Boolean).map((m) => <span key={m.id} className="badge badge-amber !px-3 !py-1.5 !text-[11px]">Both loved {m.title}</span>)}
              {!genreOverlap.shared.length && !sharedThemeLabels.length && !peopleOverlap.shared.length && <span className="text-[12px] text-faint">Your tastes do not overlap much on paper yet. That is exactly what the bridging engine is for.</span>}
            </div>
          </section>

          <section className="panel p-5 sm:p-6">
            <p className="eyebrow mb-1.5">Where you differ</p>
            <h2 className="font-display text-[1.7rem] font-medium leading-tight tracking-[-0.02em] text-cream">Different lanes, same screen</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3.5">
                <div className="mb-2.5 flex items-center gap-2"><Avatar name={profile!.displayName} size="sm" /><span className="truncate text-[12px] font-bold text-cream">{profile!.displayName}</span></div>
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-faint">Genres</p>
                <p className="mt-1 text-[12px] leading-relaxed text-cream/85">{topGenresA.join(' · ') || 'Not set yet'}</p>
                <p className="mt-2.5 text-[10px] font-bold uppercase tracking-[0.12em] text-faint">Stories</p>
                <p className="mt-1 text-[12px] leading-relaxed text-cream/85">{themesA.join(' · ') || 'Not set yet'}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3.5">
                <div className="mb-2.5 flex items-center gap-2"><Avatar name={partner.displayName} size="sm" /><span className="truncate text-[12px] font-bold text-cream">{partner.displayName}</span></div>
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-faint">Genres</p>
                <p className="mt-1 text-[12px] leading-relaxed text-cream/85">{topGenresB.join(' · ') || 'Not set yet'}</p>
                <p className="mt-2.5 text-[10px] font-bold uppercase tracking-[0.12em] text-faint">Stories</p>
                <p className="mt-1 text-[12px] leading-relaxed text-cream/85">{themesB.join(' · ') || 'Not set yet'}</p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {bridgeMovies.length > 0 && (
        <div className="mb-10">
          <MovieRow
            title="Bridges your tastes"
            subtitle="Titles that combine what each of you loves, instead of alternating between your lanes."
            action={<Link to="/discover" className="inline-flex min-h-9 items-center gap-1 px-1 text-[12px] font-bold text-muted hover:text-cream">Discover more <ArrowRight size={14} /></Link>}
          >
            {bridgeMovies.map(({ movie }) => <RowItem key={movie.id}><MovieCard movie={movie} /></RowItem>)}
          </MovieRow>
        </div>
      )}

      <div className="mb-10 grid gap-4 lg:grid-cols-2">
        <section className="panel p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="eyebrow mb-1">Both loved</p>
              <h2 className="font-display text-[1.65rem] font-medium leading-tight tracking-[-0.02em] text-cream">Your greatest hits</h2>
            </div>
            <span className="badge badge-mint">{bothLoved.length} title{bothLoved.length === 1 ? '' : 's'}</span>
          </div>
          {bothLoved.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/10 p-5 text-center text-[12.5px] leading-relaxed text-faint">No joint favorites yet. Finish a night and rate the title together — both ratings of 4 or more land here.</p>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {bothLoved.slice(0, 8).map((j) => {
                const m = engineCatalog[j.movieId];
                if (!m) return null;
                return (
                  <div key={j.movieId} className="min-w-0">
                    <MovieCard movie={m} compact />
                    <p className="mt-1.5 px-0.5 text-[10.5px] font-semibold text-amber">★ {j.ratingA} &amp; {j.ratingB}</p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="panel p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="eyebrow mb-1">One of you loved it</p>
              <h2 className="font-display text-[1.65rem] font-medium leading-tight tracking-[-0.02em] text-cream">Beautiful disagreements</h2>
            </div>
            <span className="badge badge-plum">{oneLoved.length}</span>
          </div>
          {oneLoved.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/10 p-5 text-center text-[12.5px] leading-relaxed text-faint">Nothing here yet. When one of you rates a title you watched together 4+ and the other rates it under 3.5, it appears here.</p>
          ) : (
            <div className="space-y-2.5">
              {oneLoved.slice(0, 5).map((j) => {
                const m = engineCatalog[j.movieId];
                if (!m) return null;
                return (
                  <Link key={j.movieId} to={`/movie/${m.id}`} className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-2.5 transition-colors hover:border-white/15">
                    <div className="w-11 shrink-0 overflow-hidden rounded-lg border border-white/10"><MoviePoster movie={m} size="w342" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold text-cream">{m.title}</p>
                      <p className="mt-0.5 text-[11px] text-faint">{profile!.displayName.split(' ')[0]} {j.ratingA} ★ · {partner.displayName.split(' ')[0]} {j.ratingB} ★</p>
                    </div>
                    <span className="text-[11px] font-semibold text-muted">{j.ratingA! > j.ratingB! ? profile!.displayName.split(' ')[0] : partner.displayName.split(' ')[0]} loved it</span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <section className="panel mb-10 p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow mb-1">Shared watchlist</p>
            <h2 className="font-display text-[1.65rem] font-medium leading-tight tracking-[-0.02em] text-cream">Saved for both of you</h2>
          </div>
          <Link to="/watchlist?tab=shared" className="btn btn-secondary btn-sm">Open shared list <ArrowRight size={14} /></Link>
        </div>
        {sharedWatch.length === 0 ? (
          <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-dashed border-white/10 p-5 sm:flex-row sm:items-center">
            <p className="text-[13px] leading-relaxed text-muted">Nothing saved yet. Tap the bookmark on any movie or show and choose “Shared” to keep it here for a future night.</p>
            <Link to="/discover" className="btn btn-primary btn-sm shrink-0"><Sparkles size={14} /> Find titles</Link>
          </div>
        ) : (
          <div className="no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
            {sharedWatch.map((m) => {
              const addedById = couple?.sharedAddedBy?.[m.id];
              const addedLabel = addedById
                ? (addedById === profile?.id ? 'Added by you' : `Added by ${partner?.displayName.split(' ')[0] || 'your partner'}`)
                : 'Added by one of you';
              return (
                <div key={m.id} className="w-[128px] shrink-0">
                  <MovieCard
                    movie={m}
                    compact
                    priority={prioritySet.has(m.id)}
                    badge={prioritySet.has(m.id) ? <span className="badge !bg-amber/20 !px-2 !py-1 !text-[10px] text-amber"><Star size={10} fill="currentColor" /> Priority</span> : undefined}
                  />
                  {addedLabel && <p className="mt-1.5 truncate px-0.5 text-[10.5px] font-semibold text-plum">{addedLabel}</p>}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="mb-8">
        <SectionHeader
          eyebrow="Night history"
          title="Your nights so far"
          subtitle="Completed sessions and the movie or show you chose."
          action={<Link to="/history" className="inline-flex min-h-9 items-center gap-1 px-1 text-[12px] font-bold text-muted hover:text-cream">Full history <ArrowRight size={14} /></Link>}
        />
        {confirmedSessions.length === 0 ? (
          <div className="panel flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] text-muted">No completed nights yet. Your first pick is waiting.</p>
            <Link to="/night/new" className="btn btn-primary btn-sm"><Play size={14} /> Start a night</Link>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {confirmedSessions.slice(0, 6).map((s) => {
              const movie = s.selectedMovieId ? (s.catalog?.find((m) => m.id === s.selectedMovieId) || engineCatalog[s.selectedMovieId]) : null;
              return (
                <div key={s.id} className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
                  <div className="w-12 shrink-0">{movie ? <MovieCard movie={movie} compact showRating={false} /> : <div className="skeleton aspect-[2/3] w-full" />}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold text-cream">{movie?.title || 'Night'}</p>
                    <p className="mt-0.5 text-[11px] text-faint">{formatShortDate(s.updatedAt)} · {s.mode === 'solo' ? 'Solo' : s.mode === 'same_device' ? 'Same device' : 'Two devices'}</p>
                  </div>
                  <Users size={15} className="shrink-0 text-faint" />
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, Check, Film, Heart, Search, Sparkles, Tv, X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Logo } from '../components/Logo';
import { MoviePoster } from '../components/MoviePoster';
import { RatingStars } from '../components/RatingStars';
import { LetterboxdImport } from '../components/LetterboxdImport';
import { EmptyState, ErrorBanner, Spinner } from '../components/Ui';
import {
  DECADES, EMOTIONS, GENRES, LANGUAGES, LENGTH_OPTIONS, MEDIA_KIND_OPTIONS, PACING_OPTIONS, THEMES, emptyTaste, normalizeTaste,
} from '../lib/constants';
import type { AffinityLevel, LengthPref, MediaKind, Movie, Pacing, TasteProfile } from '../types';
import { clearRedirect, takeRedirect } from '../lib/authRedirect';
import { getMovieById, getQuickPickMovies, getQuickPickShows, searchMoviesPage } from '../lib/movieService';

const STEPS = [
  { id: 'titles', label: 'Titles' },
  { id: 'genres', label: 'Genres' },
  { id: 'story', label: 'Story' },
  { id: 'refine', label: 'Refine' },
];

const STEP_COPY = [
  { title: 'Which movies and shows stay with you?', text: 'Search for movies and shows you love, then rate them. A few ratings teach us more than a long questionnaire.' },
  { title: 'What are you drawn to?', text: 'Pick the genres you reach for first. Choose three to five for the best start.' },
  { title: 'How should a story feel?', text: 'Choose storytelling styles, pacing and the emotions you want from a great night in.' },
  { title: 'The details that matter.', text: 'Fine-tune eras, language, animation, scares and the kind of title you usually pick.' },
];

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function OnboardingPage() {
  const navigate = useNavigate();
  const { profile, saveTaste, movieSource, region, rememberMovie, engineCatalog, notify, user } = useApp();
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [taste, setTaste] = useState<TasteProfile>(() => normalizeTaste(profile?.taste || emptyTaste()));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const [kind, setKind] = useState<MediaKind>('movie');
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Movie[]>([]);
  const [quickPicks, setQuickPicks] = useState<Movie[]>([]);
  const [searching, setSearching] = useState(false);
  const [picksLoading, setPicksLoading] = useState(true);
  const [searchError, setSearchError] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stepMounted = useRef(false);

  const patch = useCallback((changes: Partial<TasteProfile>) => setTaste((prev) => ({ ...prev, ...changes })), []);

  useEffect(() => {
    if (!stepMounted.current) { stepMounted.current = true; return; }
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    let alive = true;
    setPicksLoading(true);
    const loadPicks = kind === 'show' ? getQuickPickShows : getQuickPickMovies;
    loadPicks(movieSource, region)
      .then((list) => { if (alive) setQuickPicks(list.slice(0, 12)); })
      .catch(() => { if (alive) setQuickPicks([]); })
      .finally(() => { if (alive) setPicksLoading(false); });
    return () => { alive = false; };
  }, [movieSource, region, kind]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 1) { setSearchResults([]); setSearching(false); setSearchError(''); return; }
    let alive = true;
    setSearching(true);
    setSearchError('');
    const timer = window.setTimeout(async () => {
      try {
        const page = await searchMoviesPage(q, movieSource, region, 1, kind);
        if (alive) setSearchResults(page.results.slice(0, 12));
      } catch (error) {
        if (alive) { setSearchResults([]); setSearchError(error instanceof Error ? error.message : 'Search failed. Try again.'); }
      } finally {
        if (alive) setSearching(false);
      }
    }, 260);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [query, movieSource, region, kind]);

  const peopleSuggestions = useMemo(() => {
    const movies = Object.values(engineCatalog);
    const directors: Record<string, number> = {};
    const actors: Record<string, number> = {};
    for (const m of movies) {
      for (const d of m.directors?.length ? m.directors : m.director ? [m.director] : []) directors[d] = (directors[d] || 0) + 1 + m.popularity / 100;
      for (const a of (m.cast || []).slice(0, 4)) actors[a] = (actors[a] || 0) + 1 + m.popularity / 150;
    }
    const top = (record: Record<string, number>, n: number) => Object.entries(record).sort((a, b) => b[1] - a[1]).slice(0, n).map(([name]) => name);
    return { directors: top(directors, 12), actors: top(actors, 14) };
  }, [engineCatalog]);

  function hydrateIfNeeded(movie: Movie) {
    if (movieSource === 'live') {
      void getMovieById(movie.id, movieSource, region).then((full) => rememberMovie(full)).catch(() => rememberMovie(movie));
    } else {
      rememberMovie(movie);
    }
  }

  function rateMovie(movie: Movie, rating: number) {
    const id = movie.id;
    hydrateIfNeeded(movie);
    setTaste((prev) => {
      const rated = { ...prev.rated };
      let favoriteMovies = [...prev.favoriteMovies];
      let dislikedMovies = [...prev.dislikedMovies];
      if (rating <= 0) {
        delete rated[id];
        favoriteMovies = favoriteMovies.filter((x) => x !== id);
        dislikedMovies = dislikedMovies.filter((x) => x !== id);
      } else {
        rated[id] = rating;
        if (rating >= 4 && !favoriteMovies.includes(id)) favoriteMovies.push(id);
        if (rating <= 3) favoriteMovies = favoriteMovies.filter((x) => x !== id);
        if (rating <= 2 && !dislikedMovies.includes(id)) dislikedMovies.push(id);
        if (rating >= 3) dislikedMovies = dislikedMovies.filter((x) => x !== id);
      }
      return { ...prev, rated, favoriteMovies, dislikedMovies };
    });
  }

  function toggleFavorite(movie: Movie) {
    hydrateIfNeeded(movie);
    setTaste((prev) => {
      const isFav = prev.favoriteMovies.includes(movie.id);
      const currentlyRated = prev.rated[movie.id];
      return {
        ...prev,
        favoriteMovies: isFav ? prev.favoriteMovies.filter((x) => x !== movie.id) : [...prev.favoriteMovies, movie.id],
        rated: isFav ? prev.rated : { ...prev.rated, [movie.id]: currentlyRated || 5 },
        dislikedMovies: isFav ? prev.dislikedMovies : prev.dislikedMovies.filter((x) => x !== movie.id),
      };
    });
  }

  const ratedIds = Object.keys(taste.rated);
  const selectedMovies = ratedIds.map((id) => engineCatalog[id]).filter(Boolean).slice(0, 18);

  async function persist(complete: boolean) {
    setSaving(true);
    setSaveError('');
    try {
      if (complete) {
        const cleaned: TasteProfile = {
          ...taste,
          favoritePeople: taste.favoritePeople.filter((p) => !taste.favoriteDirectors.includes(p) && !taste.favoriteActors.includes(p)),
          watchlist: taste.watchlist,
        };
        await saveTaste(cleaned, true);
        notify('Your taste profile is ready.', 'success');
      } else {
        await saveTaste(taste, false);
        notify('Draft saved. You can finish your taste profile any time.', 'info');
      }
      // Continue to the invite link or page that sent the user here, if any.
      navigate(takeRedirect() || '/', { replace: true });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save your taste profile.');
    } finally {
      setSaving(false);
    }
  }

  function goNext() {
    if (step < STEPS.length - 1) {
      setDirection(1);
      setStep((s) => s + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      void persist(true);
    }
  }

  function goBack() {
    if (step > 0) {
      setDirection(-1);
      setStep((s) => s - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      clearRedirect();
      navigate('/');
    }
  }

  const isSelected = (id: string) => taste.rated[id] !== undefined;

  const setAffinity = (key: 'animation' | 'anime', value: AffinityLevel) => patch({ [key]: value } as Partial<TasteProfile>);

  return (
    <div className="app-shell min-h-[100dvh]">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <header className="glass safe-top sticky top-0 z-40">
        <div className="mx-auto flex h-[58px] w-full max-w-[1080px] items-center justify-between px-4 sm:px-6">
          <Logo />
          <div className="hidden items-center gap-1 sm:flex">
            {STEPS.map((s, i) => (
              <div key={s.id} className="flex items-center">
                <button
                  type="button"
                  onClick={() => { if (i < step) { setDirection(-1); setStep(i); } }}
                  disabled={i > step}
                  aria-current={i === step ? 'step' : undefined}
                  className={`flex items-center gap-2 rounded-full px-2.5 py-1.5 text-[11px] font-bold transition-colors ${i === step ? 'bg-brand/15 text-brand' : i < step ? 'text-cream/80 hover:bg-white/5' : 'text-faint'}`}
                >
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${i === step ? 'bg-brand text-[#19090f]' : i < step ? 'bg-mint/20 text-mint' : 'bg-white/[0.06] text-faint'}`}>
                    {i < step ? <Check size={11} strokeWidth={3} /> : i + 1}
                  </span>
                  {s.label}
                </button>
                {i < STEPS.length - 1 && <span className="h-px w-4 bg-white/10" />}
              </div>
            ))}
          </div>
          <button type="button" onClick={() => void persist(false)} disabled={saving} className="text-[12px] font-semibold text-faint transition-colors hover:text-cream">
            Finish later
          </button>
        </div>
        <div className="h-[2px] w-full bg-white/[0.05]" role="progressbar" aria-label="Onboarding progress" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
          <motion.div className="h-full bg-gradient-to-r from-plum to-brand" animate={{ width: `${((step + 1) / STEPS.length) * 100}%` }} transition={{ duration: 0.35 }} />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1080px] px-4 pb-36 pt-8 sm:px-6 sm:pt-12">
        <div className="mb-8 max-w-[680px]">
          <p className="eyebrow mb-2.5">Step {step + 1} of {STEPS.length} · {profile?.displayName || 'Your taste'}</p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={step} initial={{ opacity: 0, x: direction * 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: direction * -12 }} transition={{ duration: 0.25 }}>
              <h1 ref={headingRef} tabIndex={-1} className="font-display rounded-lg text-balance text-[2.1rem] font-medium leading-[1.04] tracking-[-0.03em] text-cream focus:outline-none sm:text-[2.7rem]">{STEP_COPY[step].title}</h1>
              <p className="mt-3 max-w-[560px] text-[0.93rem] leading-relaxed text-muted">{STEP_COPY[step].text}</p>
            </motion.div>
          </AnimatePresence>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} initial={{ opacity: 0, x: direction * 22 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: direction * -16 }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}>
            {step === 0 && (
              <div>
                <LetterboxdImport
                  className="mb-6"
                  taste={taste}
                  onApply={(next) => setTaste(next)}
                  onRestore={(previous) => setTaste(previous)}
                />
                <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Movies or shows">
                  {MEDIA_KIND_OPTIONS.map((info) => {
                    const active = kind === info.id;
                    const Icon = info.id === 'show' ? Tv : Film;
                    return (
                      <button
                        key={info.id}
                        type="button"
                        onClick={() => { setKind(info.id); setQuery(''); setSearchResults([]); }}
                        className={`chip ${active ? 'chip-active' : ''}`}
                        aria-pressed={active}
                      >
                        <Icon size={14} /> {info.label}
                      </button>
                    );
                  })}
                </div>
                <div className="relative">
                  <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
                  <input
                    ref={searchInputRef}
                    className="field !rounded-full !py-4 !pl-11 !pr-11 text-[0.95rem]"
                    placeholder={kind === 'show' ? 'Search shows and anime: Breaking Bad, One Piece…' : 'Search movies: Inception, La La Land, Parasite…'}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label={kind === 'show' ? 'Search shows to rate' : 'Search movies to rate'}
                  />
                  {query && (
                    <button type="button" onClick={() => { setQuery(''); searchInputRef.current?.focus(); }} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-faint hover:text-cream" aria-label="Clear search">
                      <X size={16} />
                    </button>
                  )}
                </div>

                {query.trim().length > 0 ? (
                  <div className="mt-5">
                    {searchError && <ErrorBanner message={searchError} />}
                    {searching ? (
                      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted"><Spinner className="h-5 w-5 text-brand" /> Searching {kind === 'show' ? 'shows' : 'movies'}…</div>
                    ) : !searchError && searchResults.length === 0 ? (
                      <EmptyState icon={kind === 'show' ? Tv : Film} title={`No ${kind === 'show' ? 'shows' : 'movies'} found`} text={`We could not find “${query.trim()}”. Try a shorter title or another spelling.`} />
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {searchResults.map((movie) => {
                          const rating = taste.rated[movie.id];
                          return (
                            <div key={movie.id} className={`flex items-center gap-3 rounded-2xl border p-2.5 transition-colors ${isSelected(movie.id) ? 'border-brand/40 bg-brand/[0.07]' : 'border-white/[0.06] bg-white/[0.025] hover:border-white/15'}`}>
                              <button type="button" className="w-12 shrink-0" onClick={() => rateMovie(movie, rating || 5)} aria-label={`${isSelected(movie.id) ? 'Update' : 'Add'} ${movie.title}`}>
                                <MoviePoster movie={movie} size="w342" className="!rounded-lg" />
                              </button>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-cream">{movie.title}</p>
                                <p className="mt-0.5 truncate text-[11px] text-faint">{movie.year}{movie.kind === 'show' ? ' · TV show' : ''} · {movie.genres.slice(0, 2).join(' · ') || (movie.kind === 'show' ? 'Show' : 'Movie')}</p>
                                <div className="mt-1.5">
                                  <RatingStars value={rating || 0} size={16} allowClear onChange={(value) => rateMovie(movie, value)} />
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleFavorite(movie)}
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${taste.favoriteMovies.includes(movie.id) ? 'border-brand/50 bg-brand/15 text-brand' : 'border-white/10 text-faint hover:text-cream'}`}
                                aria-label={taste.favoriteMovies.includes(movie.id) ? `Remove ${movie.title} from favorites` : `Make ${movie.title} a favorite`}
                              >
                                <Heart size={15} fill={taste.favoriteMovies.includes(movie.id) ? 'currentColor' : 'none'} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-faint">{kind === 'show' ? 'Popular shows' : 'Popular movies'} right now · tap to add at 5 stars</p>
                    </div>
                    {picksLoading ? (
                      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                        {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton aspect-[2/3] !rounded-2xl" />)}
                      </div>
                    ) : quickPicks.length === 0 ? (
                      <div className="notice">Quick picks are not available right now. Use the search box above to find a movie or show you love.</div>
                    ) : (
                      <div className="grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-6">
                        {quickPicks.slice(0, 12).map((movie) => {
                          const active = isSelected(movie.id);
                          return (
                            <button key={movie.id} type="button" onClick={() => rateMovie(movie, taste.rated[movie.id] || 5)} className="group text-left">
                              <div className="relative">
                                <MoviePoster movie={movie} size="w342" className={`!rounded-2xl transition-transform duration-300 group-hover:-translate-y-1 ${active ? 'ring-2 ring-brand' : ''}`} />
                                <span className={`absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full backdrop-blur transition-colors ${active ? 'bg-brand text-[#19090f]' : 'bg-black/55 text-cream'}`}>
                                  {active ? <Check size={14} strokeWidth={3} /> : <span className="text-lg leading-none">+</span>}
                                </span>
                              </div>
                              <p className="mt-2 truncate text-[12px] font-semibold text-cream">{movie.title}</p>
                              <p className="text-[10px] text-faint">{movie.year}{movie.kind === 'show' ? ' · TV show' : ''}</p>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-9">
                  <div className="mb-3 flex items-end justify-between">
                    <div>
                      <h2 className="font-display text-xl font-medium text-cream">Your ratings</h2>
                      <p className="mt-0.5 text-[12px] text-faint">{ratedIds.length === 0 ? 'No titles yet. Add at least one you love.' : `${ratedIds.length} rated · ${taste.favoriteMovies.length} favorite${taste.favoriteMovies.length === 1 ? '' : 's'}`}</p>
                    </div>
                    {taste.favoriteMovies.length > 0 && <span className="badge badge-brand"><Heart size={11} fill="currentColor" /> Favorites shape your profile</span>}
                  </div>
                  {selectedMovies.length === 0 ? (
                    <div className="panel-soft flex flex-col items-center gap-2 border-dashed px-4 py-9 text-center">
                      <Sparkles size={20} className="text-plum" />
                      <p className="text-sm font-semibold text-cream">Your taste starts here</p>
                      <p className="max-w-sm text-[12px] leading-relaxed text-faint">Pick a few movies and shows you love, and a couple you do not. The engine compares their themes, tone, pacing and people.</p>
                    </div>
                  ) : (
                    <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
                      {selectedMovies.map((movie) => {
                        const rating = taste.rated[movie.id] || 0;
                        return (
                          <div key={movie.id} className="w-[128px] shrink-0 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-2.5">
                            <div className="relative">
                              <MoviePoster movie={movie} size="w342" className="!rounded-xl" />
                              <button
                                type="button"
                                onClick={() => toggleFavorite(movie)}
                                className={`absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full backdrop-blur ${taste.favoriteMovies.includes(movie.id) ? 'bg-brand text-white' : 'bg-black/55 text-cream/75'}`}
                                aria-label={taste.favoriteMovies.includes(movie.id) ? `Remove ${movie.title} from favorites` : `Favorite ${movie.title}`}
                              >
                                <Heart size={13} fill={taste.favoriteMovies.includes(movie.id) ? 'currentColor' : 'none'} />
                              </button>
                            </div>
                            <p className="mt-2 truncate text-[12px] font-semibold text-cream">{movie.title}</p>
                            <p className="text-[10px] text-faint">{movie.year}{movie.kind === 'show' ? ' · TV show' : ''}</p>
                            <div className="mt-1.5 flex items-center justify-between">
                              <RatingStars value={rating} size={13} allowClear onChange={(v) => rateMovie(movie, v)} />
                              <button type="button" onClick={() => rateMovie(movie, 0)} className="rounded-full p-1 text-faint hover:text-cream" aria-label={`Remove ${movie.title}`}><X size={12} /></button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {step === 1 && (
              <div>
                <div className="flex flex-wrap gap-2.5">
                  {GENRES.map((genre) => {
                    const active = taste.favoriteGenres.includes(genre);
                    return (
                      <button key={genre} type="button" onClick={() => patch({ favoriteGenres: toggle(taste.favoriteGenres, genre) })} className={`chip !px-4 !py-3 !text-[0.86rem] ${active ? 'chip-active' : ''}`} aria-pressed={active}>
                        {active && <Check size={14} />} {genre}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-2 text-[12px] text-faint">
                  <span className="font-semibold text-muted">Selected:</span>
                  {taste.favoriteGenres.length === 0 ? <span>none yet</span> : taste.favoriteGenres.map((g) => <span key={g} className="badge badge-brand">{g}</span>)}
                </div>
                <div className="notice mt-7 max-w-2xl">
                  Not sure? Pick a few. Your swipes and ratings will keep refining this list, and one-night moods are handled separately in each night.
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-9">
                <section>
                  <div className="mb-3 flex items-baseline justify-between gap-3">
                    <h2 className="font-display text-xl font-medium text-cream">Storytelling styles</h2>
                    <span className="text-[11px] font-semibold text-faint">{taste.favoriteThemes.length} selected</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {THEMES.map((theme) => {
                      const active = taste.favoriteThemes.includes(theme.id);
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => patch({ favoriteThemes: toggle(taste.favoriteThemes, theme.id) })}
                          className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors ${active ? 'border-brand/50 bg-brand/[0.09]' : 'border-white/[0.07] bg-white/[0.025] hover:border-white/15'}`}
                          aria-pressed={active}
                        >
                          <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${active ? 'border-brand bg-brand text-[#19090f]' : 'border-white/15 text-transparent'}`}>
                            <Check size={12} strokeWidth={3} />
                          </span>
                          <span>
                            <span className="block text-[13px] font-bold text-cream">{theme.label}</span>
                            <span className="mt-0.5 block text-[11.5px] leading-snug text-faint">{theme.description}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="grid gap-8 md:grid-cols-2">
                  <div>
                    <h2 className="font-display mb-3 text-xl font-medium text-cream">Preferred pacing</h2>
                    <div className="grid grid-cols-2 gap-2">
                      {PACING_OPTIONS.map((option) => {
                        const active = taste.pacing === option.value;
                        return (
                          <button key={option.value} type="button" onClick={() => patch({ pacing: option.value as Pacing })} className={`rounded-2xl border p-3 text-left transition-colors ${active ? 'border-plum/60 bg-plum/[0.12]' : 'border-white/[0.07] bg-white/[0.025] hover:border-white/15'}`} aria-pressed={active}>
                            <span className="block text-[13px] font-bold text-cream">{option.label}</span>
                            <span className="mt-0.5 block text-[11px] text-faint">{option.hint}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <h2 className="font-display mb-3 text-xl font-medium text-cream">Watch length</h2>
                    <div className="grid grid-cols-2 gap-2">
                      {LENGTH_OPTIONS.map((option) => {
                        const active = taste.lengthPref === option.value;
                        return (
                          <button key={option.value} type="button" onClick={() => patch({ lengthPref: option.value as LengthPref })} className={`rounded-2xl border p-3 text-left transition-colors ${active ? 'border-plum/60 bg-plum/[0.12]' : 'border-white/[0.07] bg-white/[0.025] hover:border-white/15'}`} aria-pressed={active}>
                            <span className="block text-[13px] font-bold text-cream">{option.label}</span>
                            <span className="mt-0.5 block text-[11px] text-faint">{option.hint}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                <section>
                  <h2 className="font-display mb-3 text-xl font-medium text-cream">Emotional pull</h2>
                  <div className="flex flex-wrap gap-2">
                    {EMOTIONS.map((emotion) => {
                      const active = taste.emotions.includes(emotion.id);
                      return (
                        <button key={emotion.id} type="button" onClick={() => patch({ emotions: toggle(taste.emotions, emotion.id) })} className={`chip !px-4 !py-2.5 ${active ? 'chip-plum chip-active' : ''}`} aria-pressed={active}>
                          {active && <Check size={13} />} {emotion.label}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-9">
                <section className="grid gap-7 md:grid-cols-2">
                  <div>
                    <h2 className="font-display mb-3 text-xl font-medium text-cream">Favorite decades</h2>
                    <div className="flex flex-wrap gap-2">
                      {DECADES.map((decade) => {
                        const active = taste.decades.includes(decade.value);
                        return (
                          <button key={decade.value} type="button" onClick={() => patch({ decades: toggle(taste.decades, decade.value) })} className={`chip ${active ? 'chip-active' : ''}`} aria-pressed={active}>{decade.label}</button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <h2 className="font-display mb-3 text-xl font-medium text-cream">Languages you welcome</h2>
                    <div className="flex flex-wrap gap-2">
                      {LANGUAGES.map((language) => {
                        const active = taste.languages.includes(language.code);
                        return (
                          <button key={language.code} type="button" onClick={() => patch({ languages: toggle(taste.languages, language.code) })} className={`chip ${active ? 'chip-active' : ''}`} aria-pressed={active}>{language.label}</button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                <section className="grid gap-4 sm:grid-cols-2">
                  {(['animation', 'anime'] as const).map((key) => (
                    <div key={key} className="panel-soft p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-cream">{key === 'animation' ? 'Animation' : 'Anime'}</h3>
                        <span className="text-[11px] text-faint">{key === 'animation' ? 'Any style of animation' : 'Japanese animation'}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 rounded-full border border-white/[0.07] bg-black/20 p-1">
                        {([['love', 'Love it'], ['ok', 'Open to it'], ['avoid', 'Avoid']] as [AffinityLevel, string][]).map(([value, label]) => (
                          <button key={value} type="button" onClick={() => setAffinity(key, value)} className={`rounded-full py-2 text-[11.5px] font-bold transition-colors ${taste[key] === value ? 'bg-cream text-[#15151a]' : 'text-muted hover:text-cream'}`} aria-pressed={taste[key] === value}>{label}</button>
                        ))}
                      </div>
                    </div>
                  ))}
                </section>

                <section className="grid gap-6 md:grid-cols-3">
                  <SliderBlock
                    label="Horror tolerance"
                    value={taste.horrorTolerance}
                    min={0}
                    max={4}
                    step={1}
                    display={['No scares', 'Very little', 'Some scares', 'I like scares', 'Love horror'][taste.horrorTolerance]}
                    onChange={(v) => patch({ horrorTolerance: v })}
                  />
                  <SliderBlock
                    label="Experimental appetite"
                    value={taste.experimental}
                    min={0}
                    max={4}
                    step={1}
                    display={['Keep it grounded', 'Mostly familiar', 'Balanced', 'Adventurous', 'Give me the weird'][taste.experimental]}
                    onChange={(v) => patch({ experimental: v })}
                  />
                  <SliderBlock
                    label="Mainstream or indie?"
                    value={taste.indieAffinity}
                    min={0}
                    max={100}
                    step={5}
                    display={taste.indieAffinity < 30 ? 'Big mainstream titles' : taste.indieAffinity > 70 ? 'Indie and arthouse' : 'A healthy mix'}
                    onChange={(v) => patch({ indieAffinity: v })}
                  />
                </section>

                <section>
                  <h2 className="font-display mb-1 text-xl font-medium text-cream">Favorite directors</h2>
                  <p className="mb-3 text-[12px] text-faint">Optional. Pick people whose work you trust.</p>
                  <div className="flex flex-wrap gap-2">
                    {[...peopleSuggestions.directors, ...taste.favoriteDirectors.filter((d) => !peopleSuggestions.directors.includes(d))].map((name) => {
                      const active = taste.favoriteDirectors.includes(name);
                      return (
                        <button key={name} type="button" onClick={() => patch({ favoriteDirectors: toggle(taste.favoriteDirectors, name) })} className={`chip chip-sm ${active ? 'chip-active' : ''}`} aria-pressed={active}>{name}</button>
                      );
                    })}
                  </div>
                  <h2 className="font-display mb-1 mt-7 text-xl font-medium text-cream">Favorite actors</h2>
                  <p className="mb-3 text-[12px] text-faint">Optional. We will boost titles with people you follow.</p>
                  <div className="flex flex-wrap gap-2">
                    {[...peopleSuggestions.actors, ...taste.favoriteActors.filter((a) => !peopleSuggestions.actors.includes(a))].map((name) => {
                      const active = taste.favoriteActors.includes(name);
                      return (
                        <button key={name} type="button" onClick={() => patch({ favoriteActors: toggle(taste.favoriteActors, name) })} className={`chip chip-sm ${active ? 'chip-active' : ''}`} aria-pressed={active}>{name}</button>
                      );
                    })}
                  </div>
                </section>

                <div className="panel p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-cream">Ready to meet your movie and show nights?</p>
                      <p className="mt-1 text-[12px] leading-relaxed text-muted">You rated {ratedIds.length} title{ratedIds.length === 1 ? '' : 's'}, chose {taste.favoriteGenres.length} genre{taste.favoriteGenres.length === 1 ? '' : 's'} and {taste.favoriteThemes.length} storytelling style{taste.favoriteThemes.length === 1 ? '' : 's'}. Everything stays editable.</p>
                    </div>
                    <span className="badge badge-mint"><Sparkles size={11} /> Profile {Math.round(Math.min(100, 20 + ratedIds.length * 9 + taste.favoriteGenres.length * 6 + taste.favoriteThemes.length * 5 + (taste.pacing !== 'any' ? 8 : 0)))}% complete</span>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {saveError && <div className="mt-5"><ErrorBanner message={saveError} /></div>}
      </main>

      <footer aria-label="Onboarding actions" className="glass safe-bottom fixed inset-x-0 bottom-0 z-40">
        <div className="mx-auto flex w-full max-w-[1080px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button type="button" onClick={goBack} className="btn btn-ghost" disabled={saving}>
            <ArrowLeft size={16} /> {step === 0 ? 'Home' : 'Back'}
          </button>
          <div className="flex items-center gap-2">
            {step === 0 && <span className="hidden text-[11px] text-faint sm:block">{ratedIds.length === 0 ? 'Add a movie or show to sharpen your picks' : 'Looking good'}</span>}
            <button type="button" onClick={goNext} className="btn btn-primary btn-lg" disabled={saving}>
              {saving ? <Spinner className="h-4 w-4" /> : step === STEPS.length - 1 ? <Sparkles size={17} /> : null}
              {step === STEPS.length - 1 ? 'Finish my profile' : 'Continue'} {step < STEPS.length - 1 && <ArrowRight size={17} />}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

function SliderBlock({ label, value, min, max, step, display, onChange }: { label: string; value: number; min: number; max: number; step: number; display: string; onChange: (value: number) => void }) {
  return (
    <div className="panel-soft p-4">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-sm font-bold text-cream">{label}</label>
        <span className="text-[11px] font-semibold text-brand">{display}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-4 w-full" aria-label={label} aria-valuetext={display} />
      <div className="mt-1.5 flex justify-between text-[10px] text-faint"><span>Low</span><span>High</span></div>
    </div>
  );
}

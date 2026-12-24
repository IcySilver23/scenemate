import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bookmark, Film, Heart, Sparkles, Tv, UserRound } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MovieCard } from '../components/MovieCard';
import { EmptyState, ErrorBanner, LoadingBlock, Spinner } from '../components/Ui';
import type { MediaKind } from '../types';
import { getPersonDetails, imageUrl, type PersonDetails } from '../lib/movieService';
import { avatarGradient, formatLongDate, initials } from '../lib/format';
import { mediaKindOf } from '../lib/constants';

type CreditFilter = 'all' | MediaKind;

function PersonPortrait({ name, path }: { name: string; path: string }) {
  const [failed, setFailed] = useState(false);
  const src = imageUrl(path, 'w500');
  return (
    <div className="relative h-[190px] w-[150px] shrink-0 overflow-hidden rounded-[1.4rem] border border-white/15 bg-white/[0.03] shadow-[0_28px_60px_-24px_rgba(0,0,0,.9)] sm:h-[230px] sm:w-[180px]">
      {src && !failed ? (
        <img
          src={src}
          alt={`${name} portrait`}
          className="h-full w-full object-cover"
          loading="eager"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-3 px-4 text-center text-white"
          style={{ background: avatarGradient(name) }}
          aria-hidden="true"
        >
          <UserRound size={34} />
          <span className="font-display text-2xl font-semibold leading-tight">{initials(name)}</span>
        </div>
      )}
    </div>
  );
}

export function PersonPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { profile, movieSource, region, rememberMovie, toggleWatchlist, toggleFavoritePerson, notify } = useApp();
  const numericId = Number(id);
  const personId = Number.isFinite(numericId) && numericId > 0 ? Math.floor(numericId) : 0;
  const [person, setPerson] = useState<PersonDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [filter, setFilter] = useState<CreditFilter>('all');
  const [busyWatchlistId, setBusyWatchlistId] = useState<string | null>(null);
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setPerson(null);
    setError('');
    setFilter('all');
    if (!personId) {
      setLoading(false);
      setError('That person could not be found.');
      return;
    }
    if (movieSource !== 'live') {
      setLoading(false);
      setError('Cast and crew pages use live TMDB data. This local demo catalog does not include person details.');
      return;
    }
    setLoading(true);
    getPersonDetails(personId, region)
      .then((loaded) => {
        if (!alive) return;
        loaded.credits.forEach((credit) => rememberMovie(credit.movie));
        setPerson(loaded);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : 'Could not load this person.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId, movieSource, region, tick]);

  const credits = person?.credits ?? [];
  const movies = useMemo(() => credits.filter((credit) => mediaKindOf(credit.movie) === 'movie'), [credits]);
  const shows = useMemo(() => credits.filter((credit) => mediaKindOf(credit.movie) === 'show'), [credits]);
  const visible = filter === 'all' ? credits : filter === 'movie' ? movies : shows;
  const followRole: 'director' | 'actor' = person?.knownForDepartment === 'Directing' ? 'director' : 'actor';
  const followList = followRole === 'director' ? profile?.taste.favoriteDirectors : profile?.taste.favoriteActors;
  const following = Boolean(person && followList?.includes(person.name));

  async function toggleCreditWatchlist(movieId: string, title: string) {
    if (busyWatchlistId) return;
    setBusyWatchlistId(movieId);
    try {
      const saved = Boolean(profile?.taste.watchlist.includes(movieId));
      await toggleWatchlist(movieId, false);
      notify(saved ? `Removed ${title} from your watchlist.` : `${title} added to your watchlist.`, 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update the watchlist.', 'error');
    } finally {
      setBusyWatchlistId(null);
    }
  }

  async function toggleFollow() {
    if (!person || followBusy) return;
    setFollowBusy(true);
    try {
      await toggleFavoritePerson(person.name, followRole);
      notify(following
        ? `Removed ${person.name} from favorite ${followRole === 'director' ? 'directors' : 'actors'}.`
        : `Added ${person.name} to favorite ${followRole === 'director' ? 'directors' : 'actors'}.`, 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update favorites.', 'error');
    } finally {
      setFollowBusy(false);
    }
  }

  return (
    <div className="page-wrap pb-10 pt-6 md:pt-10">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mb-6 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-2 text-[12px] font-semibold text-cream/85 transition-colors hover:bg-white/[0.07]"
      >
        <ArrowLeft size={15} /> Back
      </button>

      {error && !person ? (
        <div className="panel py-4">
          <EmptyState
            icon={UserRound}
            title="We could not load this person"
            text={error}
            action={personId ? <button type="button" onClick={() => setTick((t) => t + 1)} className="btn btn-primary">Try again</button> : undefined}
          />
        </div>
      ) : loading ? (
        <LoadingBlock label="Loading person…" />
      ) : person ? (
        <>
          <section className="flex flex-col gap-6 sm:flex-row sm:items-end sm:gap-8">
            <PersonPortrait name={person.name} path={person.profilePath} />
            <div className="min-w-0 flex-1">
              <p className="eyebrow mb-2">Cast &amp; crew</p>
              <h1 className="font-display text-balance text-[2.4rem] font-medium leading-[0.98] tracking-[-0.035em] text-cream sm:text-[3.2rem]">{person.name}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] font-semibold text-cream/75">
                {person.knownForDepartment && <span>{person.knownForDepartment}</span>}
                {person.birthday && <span>Born {formatLongDate(person.birthday)}</span>}
                {person.placeOfBirth && <span>{person.placeOfBirth}</span>}
              </div>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void toggleFollow()}
                  disabled={followBusy}
                  className={`btn btn-sm ${following ? 'border-brand/45 bg-brand/15 text-brand-soft' : 'btn-secondary'}`}
                  aria-pressed={following}
                >
                  {followBusy ? <Spinner className="h-3.5 w-3.5" /> : <Heart size={14} fill={following ? 'currentColor' : 'none'} />}
                  {following ? `Following ${followRole}` : `Follow ${followRole}`}
                </button>
              </div>
              {person.biography && (
                <p className="mt-4 max-w-[720px] whitespace-pre-line text-[0.92rem] leading-relaxed text-cream/80">{person.biography}</p>
              )}
            </div>
          </section>

          <section className="mt-9">
            <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="eyebrow mb-1.5">Credits</p>
                <h2 className="font-display text-[1.7rem] font-medium leading-tight tracking-[-0.02em] text-cream">Films and shows</h2>
                <p className="mt-1.5 max-w-[560px] text-[0.86rem] leading-relaxed text-muted">Save any title to your watchlist for later.</p>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter credits by type">
                {([
                  { id: 'all' as const, label: 'All', count: credits.length, Icon: Sparkles },
                  { id: 'movie' as const, label: 'Movies', count: movies.length, Icon: Film },
                  { id: 'show' as const, label: 'Shows', count: shows.length, Icon: Tv },
                ]).map(({ id: key, label, count, Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`chip ${filter === key ? 'chip-active' : ''}`}
                    aria-pressed={filter === key}
                  >
                    <Icon size={14} /> {label} <span className="ml-0.5">{count}</span>
                  </button>
                ))}
              </div>
            </div>

            {visible.length === 0 ? (
              <div className="panel py-4">
                <EmptyState
                  icon={Film}
                  title={filter === 'movie' ? 'No movies found' : filter === 'show' ? 'No shows found' : 'No credits found'}
                  text={filter === 'all' ? 'TMDB did not list any films or shows for this person.' : 'Try another filter to see every credit.'}
                  action={filter !== 'all' ? <button type="button" onClick={() => setFilter('all')} className="btn btn-secondary btn-sm">Show all credits</button> : undefined}
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-7 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {visible.map(({ movie, roles }) => {
                  const saved = Boolean(profile?.taste.watchlist.includes(movie.id));
                  return (
                    <div key={movie.id} className="min-w-0">
                      <MovieCard movie={movie} />
                      {roles.length > 0 && (
                        <p className="mt-1.5 line-clamp-2 px-0.5 text-[10.5px] font-semibold text-faint">{roles.slice(0, 2).join(' · ')}</p>
                      )}
                      <button
                        type="button"
                        onClick={() => void toggleCreditWatchlist(movie.id, movie.title)}
                        disabled={busyWatchlistId !== null}
                        aria-pressed={saved}
                        aria-label={saved ? `Remove ${movie.title} from your watchlist` : `Save ${movie.title} to your watchlist`}
                        className={`mt-2 inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-full border px-3 text-[11.5px] font-bold transition-colors disabled:opacity-60 ${saved ? 'border-brand/45 bg-brand/15 text-brand-soft' : 'border-white/10 bg-white/[0.04] text-cream hover:border-brand/40 hover:text-brand-soft'}`}
                      >
                        {busyWatchlistId === movie.id ? <Spinner className="h-3.5 w-3.5" /> : <Bookmark size={12} fill={saved ? 'currentColor' : 'none'} />}
                        {busyWatchlistId === movie.id ? 'Saving…' : saved ? 'In your watchlist' : 'Save to watchlist'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <footer className="mt-10 border-t border-white/[0.06] pt-5 text-[11px] leading-relaxed text-faint">
            Person details, credits and artwork from TMDB.
          </footer>
        </>
      ) : null}

      {error && person && <div className="mt-5"><ErrorBanner message={error} /></div>}
    </div>
  );
}

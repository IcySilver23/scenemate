import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bookmark, Heart, Sparkles, Trash2, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MovieCard } from '../components/MovieCard';
import { Avatar, EmptyState, ErrorBanner, PageSkeleton } from '../components/Ui';
import { useResolveMovies } from '../hooks/useResolveMovies';

type Tab = 'mine' | 'shared';

export function WatchlistPage() {
  const { profile, partner, couple, toggleWatchlist, notify } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: Tab = searchParams.get('tab') === 'shared' && couple ? 'shared' : 'mine';
  const setTab = (next: Tab) => setSearchParams(next === 'shared' ? { tab: 'shared' } : {}, { replace: true });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const mineIds = useMemo(() => [...(profile?.taste.watchlist || [])].reverse(), [profile?.taste.watchlist]);
  const sharedIds = useMemo(() => [...(couple?.sharedWatchlist || [])].reverse(), [couple?.sharedWatchlist]);
  const allIds = useMemo(() => [...new Set([...mineIds, ...sharedIds])], [mineIds, sharedIds]);
  const { engineCatalog, busy: resolving, failed, retry } = useResolveMovies(allIds);

  const ids = tab === 'mine' ? mineIds : sharedIds;
  const movies = ids.map((id) => engineCatalog[id]).filter(Boolean);
  // In demo mode every ID resolves immediately from the seed map; only show the skeleton when nothing is ready yet.
  const loading = resolving && movies.length === 0 && ids.length > 0;

  async function remove(movieId: string, shared: boolean) {
    if (busyId) return;
    setBusyId(movieId);
    setError('');
    try {
      await toggleWatchlist(movieId, shared);
      notify(shared ? 'Removed from your shared watchlist.' : 'Removed from your watchlist.', 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the watchlist.');
    } finally {
      setBusyId(null);
    }
  }

  async function moveToShared(movieId: string) {
    if (busyId) return;
    setBusyId(movieId);
    setError('');
    try {
      await toggleWatchlist(movieId, true);
      notify('Saved to your shared watchlist too.', 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the shared watchlist.');
    } finally {
      setBusyId(null);
    }
  }

  async function moveToMine(movieId: string) {
    if (busyId || !profile) return;
    setBusyId(movieId);
    setError('');
    try {
      if (!profile.taste.watchlist.includes(movieId)) await toggleWatchlist(movieId, false);
      await toggleWatchlist(movieId, true);
      notify('Moved to your personal watchlist.', 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the watchlist.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page-wrap pb-10 pt-6 md:pt-10">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="eyebrow mb-2">Watchlist</p>
          <h1 className="font-display text-balance text-[2.3rem] font-medium leading-[1.02] tracking-[-0.03em] text-cream sm:text-[3rem]">Saved for later. <span className="text-cream/45">One day soon.</span></h1>
          <p className="mt-2.5 max-w-[560px] text-[0.93rem] leading-relaxed text-muted">Keep a private shortlist for yourself and a shared one for the two of you. Saving a film for a night never locks it out of your picks.</p>
        </div>
        {partner && couple && (
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="flex -space-x-2"><Avatar name={profile?.displayName || 'You'} size="sm" className="ring-2 ring-[#0b0b10]" /><Avatar name={partner.displayName} size="sm" className="ring-2 ring-[#0b0b10]" /></span>
            <span className="text-[11.5px] font-semibold text-faint">Shared with {partner.displayName.split(' ')[0]}</span>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="mt-7 flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab('mine')} className={`chip ${tab === 'mine' ? 'chip-active' : ''}`} aria-pressed={tab === 'mine'}>
          <Bookmark size={14} /> Your list <span className="ml-0.5 opacity-60">{mineIds.length}</span>
        </button>
        <button type="button" onClick={() => setTab('shared')} className={`chip ${tab === 'shared' ? 'chip-active' : ''}`} aria-pressed={tab === 'shared'}>
          <Users size={14} /> Shared list <span className="ml-0.5 opacity-60">{sharedIds.length}</span>
        </button>
      </div>

      {error && <div className="mt-5"><ErrorBanner message={error} /></div>}
      {failed.length > 0 && (
        <div className="mt-5"><ErrorBanner message={`${failed.length} saved film${failed.length === 1 ? '' : 's'} could not be loaded from the movie service.`} onRetry={retry} /></div>
      )}

      <div className="mt-7">
        {tab === 'shared' && !couple ? (
          <div className="panel py-4">
            <EmptyState
              icon={Heart}
              title="A shared watchlist needs two"
              text="Connect with your partner first. Then either of you can save films for both of you to see here."
              action={<Link to="/couple" className="btn btn-primary">Connect with a partner</Link>}
            />
          </div>
        ) : loading ? (
          <PageSkeleton cards={6} />
        ) : ids.length === 0 ? (
          tab === 'mine' ? (
            <div className="panel py-4">
              <EmptyState
                icon={Bookmark}
                title="Your watchlist is empty"
                text="Tap the bookmark on any film card or movie page. Your partner cannot see this personal list unless you save the film for both of you."
                action={
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <Link to="/discover" className="btn btn-primary"><Sparkles size={15} /> Browse Discover</Link>
                    {partner && couple && <Link to="/night/new" className="btn btn-secondary">Start a movie night</Link>}
                  </div>
                }
              />
            </div>
          ) : (
            <div className="panel py-4">
              <EmptyState
                icon={Heart}
                title="Nothing saved for both of you yet"
                text="Your shared watchlist is a private list for two. Save a film for both of you from Discover, a movie page, or after a movie night reveal."
                action={<Link to="/discover" className="btn btn-primary"><Sparkles size={15} /> Find films to share</Link>}
              />
            </div>
          )
        ) : (
          <>
            {resolving && movies.length > 0 && (
              <p className="mb-4 text-[12px] text-faint">Loading the rest of your saved films…</p>
            )}
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-7 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {ids.map((id) => {
                const movie = engineCatalog[id];
                if (!movie) {
                  return failed.includes(id) ? (
                    <div key={id} className="flex aspect-[2/3] flex-col items-center justify-center rounded-[1.1rem] border border-dashed border-white/10 bg-white/[0.02] p-4 text-center">
                      <p className="text-[12px] font-semibold text-muted">Unavailable offline</p>
                      <p className="mt-1 text-[10.5px] text-faint">This film needs the live movie service.</p>
                    </div>
                  ) : (
                    <div key={id}><div className="skeleton aspect-[2/3] !rounded-[1.1rem]" /><div className="skeleton mt-3 h-4 w-4/5" /></div>
                  );
                }
                const myRating = profile?.taste.rated[movie.id];
                return (
                  <div key={movie.id} className="min-w-0">
                    <MovieCard
                      movie={movie}
                      badge={myRating && myRating >= 4 ? <span className="badge badge-brand !px-2 !py-1 !text-[10px]"><Heart size={10} fill="currentColor" /> Loved</span> : undefined}
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5">
                      <button
                        type="button"
                        onClick={() => void remove(movie.id, tab === 'shared')}
                        disabled={busyId !== null}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-faint transition-colors hover:text-red-300 disabled:opacity-50"
                        aria-label={`Remove ${movie.title} from ${tab === 'shared' ? 'shared' : 'your'} watchlist`}
                      >
                        <Trash2 size={11} /> Remove
                      </button>
                      {tab === 'mine' && couple && partner && !sharedIds.includes(movie.id) && (
                        <button
                          type="button"
                          onClick={() => void moveToShared(movie.id)}
                          disabled={busyId !== null}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-plum transition-colors hover:text-plum/80 disabled:opacity-50"
                        >
                          <Heart size={11} /> Share for both
                        </button>
                      )}
                      {tab === 'shared' && !mineIds.includes(movie.id) && (
                        <button
                          type="button"
                          onClick={() => void moveToMine(movie.id)}
                          disabled={busyId !== null}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-faint transition-colors hover:text-cream disabled:opacity-50"
                        >
                          <Bookmark size={11} /> Keep for me
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-8 text-[11px] leading-relaxed text-faint">
              {tab === 'mine'
                ? 'Only you can see your personal watchlist. Ratings and swipes shape future picks more than saves do.'
                : `Shared list for ${profile?.displayName.split(' ')[0]} and ${partner?.displayName.split(' ')[0]}. Either of you can remove a film or move it to a personal list.`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

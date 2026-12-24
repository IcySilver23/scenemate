import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bell, Bookmark, CalendarDays, Check, Clock, Film, Heart, Sparkles, Star, Trash2, Tv, Users, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MovieCard } from '../components/MovieCard';
import { ServiceFilterBar } from '../components/ServiceFilterBar';
import { Avatar, EmptyState, ErrorBanner, PageSkeleton } from '../components/Ui';
import { useResolveMovies } from '../hooks/useResolveMovies';
import { useMyServices } from '../hooks/useMyServices';
import type { MediaKind } from '../types';
import { mediaKindOf, REGIONS } from '../lib/constants';
import { priorityFirst, sortPriorityFirst } from '../lib/watchlist';
import { movieMatchesServices } from '../lib/services';

type Tab = 'mine' | 'shared' | 'upcoming';
type WatchlistSort = 'added' | 'soonest' | 'latest' | 'popular' | 'runtime' | 'release';

export function WatchlistPage() {
  const { profile, user, partner, couple, region, movieSource, toggleWatchlist, toggleUpcomingWatchlist, requestSharedMovie, respondToSharedRequest, dismissSharedResponse, notify } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: Tab = tabParam === 'upcoming' ? 'upcoming' : tabParam === 'shared' && couple ? 'shared' : 'mine';
  const setTab = (next: Tab) => setSearchParams(next === 'shared' ? { tab: 'shared' } : next === 'upcoming' ? { tab: 'upcoming' } : {}, { replace: true });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [sortByTab, setSortByTab] = useState<Record<Tab, WatchlistSort>>({ mine: 'added', shared: 'added', upcoming: 'soonest' });
  const sort = sortByTab[tab];
  const setSort = (next: WatchlistSort) => setSortByTab((prev) => ({ ...prev, [tab]: next }));
  const [kindFilter, setKindFilter] = useState<'all' | MediaKind>('all');
  const [genreFilter, setGenreFilter] = useState('all');
  const myServices = useMyServices(user?.id, region, movieSource);
  const regionLabel = REGIONS.find((r) => r.code === region)?.label || region;

  const minePriorityIds = profile?.taste.priorityWatchlist ?? [];
  const mineIds = useMemo(() => priorityFirst([...(profile?.taste.watchlist || [])].reverse(), minePriorityIds), [profile?.taste.watchlist, minePriorityIds]);
  const sharedIds = useMemo(() => priorityFirst([...(couple?.sharedWatchlist || [])].reverse(), couple?.priorityWatchlist), [couple?.sharedWatchlist, couple?.priorityWatchlist]);
  const upcomingIds = useMemo(() => profile?.taste.upcomingWatchlist ?? [], [profile?.taste.upcomingWatchlist]);
  const activePriorityIds = tab === 'mine' ? minePriorityIds : tab === 'shared' ? couple?.priorityWatchlist : [];
  const prioritySet = useMemo(() => new Set(activePriorityIds ?? []), [activePriorityIds]);
  const requestEntries = useMemo(
    () => Object.entries(couple?.sharedRequests ?? {}).filter(([id]) => !sharedIds.includes(id)),
    [couple?.sharedRequests, sharedIds],
  );
  const responseEntries = useMemo(
    () => Object.entries(couple?.sharedResponses ?? {}).filter(([, response]) => response.by !== profile?.id),
    [couple?.sharedResponses, profile?.id],
  );
  const requestIds = useMemo(
    () => [...requestEntries.map(([id]) => id), ...responseEntries.map(([id]) => id)],
    [requestEntries, responseEntries],
  );
  const allIds = useMemo(() => [...new Set([...mineIds, ...sharedIds, ...upcomingIds, ...requestIds])], [mineIds, sharedIds, upcomingIds, requestIds]);
  const { engineCatalog, busy: resolving, failed, retry } = useResolveMovies(allIds);

  const ids = tab === 'mine' ? mineIds : tab === 'shared' ? sharedIds : upcomingIds;
  const movies = ids.map((id) => engineCatalog[id]).filter(Boolean);
  // In demo mode every ID resolves immediately from the seed map; only show the skeleton when nothing is ready yet.
  const loading = resolving && movies.length === 0 && ids.length > 0;
  const kindFilterActive = kindFilter !== 'all';
  const genreFilterActive = genreFilter !== 'all';
  const serviceFilterActive = myServices.selected.length > 0;
  const filtersActive = kindFilterActive || genreFilterActive || serviceFilterActive;
  const genreOptions = useMemo(() => {
    const found = new Set<string>();
    for (const movie of movies) for (const genre of movie.genres) found.add(genre);
    if (genreFilter !== 'all') found.add(genreFilter);
    return [...found].sort((a, b) => a.localeCompare(b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, engineCatalog, genreFilter]);
  const clearFilters = () => {
    setKindFilter('all');
    setGenreFilter('all');
    myServices.clear();
  };
  const visibleIds = useMemo(() => {
    let list = [...ids];
    if (kindFilterActive) {
      list = list.filter((id) => {
        const movie = engineCatalog[id];
        return Boolean(movie && mediaKindOf(movie) === kindFilter);
      });
    }
    if (genreFilterActive) {
      list = list.filter((id) => {
        const movie = engineCatalog[id];
        return Boolean(movie && movie.genres.includes(genreFilter));
      });
    }
    if (serviceFilterActive) {
      list = list.filter((id) => {
        const movie = engineCatalog[id];
        return Boolean(movie && movieMatchesServices(movie, region, myServices.selected));
      });
    }
    if (sort === 'soonest' || sort === 'latest') {
      const dateKey = (id: string) => {
        const movie = engineCatalog[id];
        const date = movie?.releaseDate ? new Date(movie.releaseDate).getTime() : NaN;
        return Number.isFinite(date) ? date : null;
      };
      const dir = sort === 'soonest' ? 1 : -1;
      list.sort((a, b) => {
        const da = dateKey(a);
        const db = dateKey(b);
        // Titles without a release date stay at the end in both directions.
        if (da === null && db === null) return 0;
        if (da === null) return 1;
        if (db === null) return -1;
        return (da - db) * dir;
      });
    } else if (sort === 'popular') {
      const key = (id: string) => engineCatalog[id]?.popularity || 0;
      list.sort((a, b) => key(b) - key(a));
    } else if (sort !== 'added') {
      const key = (id: string) => {
        const movie = engineCatalog[id];
        if (!movie) return -Infinity;
        if (sort === 'runtime') return movie.runtime > 0 ? -movie.runtime : -Infinity;
        const date = movie.releaseDate ? new Date(movie.releaseDate).getTime() : NaN;
        return Number.isFinite(date) ? date : movie.year;
      };
      list.sort((a, b) => key(b) - key(a));
    }
    if (prioritySet.size > 0) {
      list = sortPriorityFirst(list, activePriorityIds, (id) => id);
    }
    return list;
  }, [ids, engineCatalog, region, kindFilter, kindFilterActive, genreFilter, genreFilterActive, myServices.selected, serviceFilterActive, sort, prioritySet, activePriorityIds]);

  async function remove(movieId: string, from: Tab) {
    if (busyId) return;
    setBusyId(movieId);
    setError('');
    try {
      if (from === 'upcoming') await toggleUpcomingWatchlist(movieId);
      else await toggleWatchlist(movieId, from === 'shared');
      notify(from === 'upcoming' ? 'Removed from your upcoming watchlist.' : from === 'shared' ? 'Removed from your shared watchlist.' : 'Removed from your watchlist.', 'success');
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
      await requestSharedMovie(movieId);
      notify(`Share request sent to ${partner?.displayName.split(' ')[0] || 'your partner'}.`, 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the share request.');
    } finally {
      setBusyId(null);
    }
  }

  async function shareUpcoming(movieId: string) {
    if (busyId) return;
    setBusyId(movieId);
    setError('');
    try {
      await requestSharedMovie(movieId);
      notify(`Share request sent to ${partner?.displayName.split(' ')[0] || 'your partner'}.`, 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the share request.');
    } finally {
      setBusyId(null);
    }
  }

  async function dismissResponse(movieId: string) {
    if (busyId) return;
    setBusyId(movieId);
    setError('');
    try {
      await dismissSharedResponse(movieId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not dismiss the answer.');
    } finally {
      setBusyId(null);
    }
  }

  async function respond(movieId: string, accept: boolean) {
    if (busyId) return;
    setBusyId(movieId);
    setError('');
    try {
      await respondToSharedRequest(movieId, accept);
      notify(accept ? 'Added to your shared watchlist.' : 'Share request denied.', accept ? 'success' : 'info');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not answer the share request.');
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
          <h1 className="font-display text-balance text-[2.3rem] font-medium leading-[1.02] tracking-[-0.03em] text-cream sm:text-[3rem]">Saved for later. <span className="text-cream/60">One day soon.</span></h1>
          <p className="mt-2.5 max-w-[560px] text-[0.93rem] leading-relaxed text-muted">Keep a private shortlist for yourself and a shared one for the two of you. Saving a title for a night never locks it out of your picks.</p>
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
          <Bookmark size={14} /> Your list <span className="ml-0.5">{mineIds.length}</span>
        </button>
        <button type="button" onClick={() => setTab('shared')} className={`chip ${tab === 'shared' ? 'chip-active' : ''}`} aria-pressed={tab === 'shared'}>
          <Users size={14} /> Shared list <span className="ml-0.5">{sharedIds.length}</span>
        </button>
        <button type="button" onClick={() => setTab('upcoming')} className={`chip ${tab === 'upcoming' ? 'chip-active' : ''}`} aria-pressed={tab === 'upcoming'}>
          <Clock size={14} /> Upcoming <span className="ml-0.5">{upcomingIds.length}</span>
        </button>
      </div>

      {responseEntries.length > 0 && (
        <div className="mt-5 space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted"><Bell size={12} /> Share request answers</p>
          {responseEntries.map(([movieId, response]) => {
            const movie = engineCatalog[movieId];
            const title = movie?.title || 'Upcoming title';
            const name = partner?.displayName.split(' ')[0] || 'Your partner';
            return (
              <div key={movieId} className="flex flex-col gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-cream">{title}</p>
                  <p className="text-[11.5px] text-muted">
                    {response.accepted
                      ? `${name} accepted. It is now on your shared watchlist.`
                      : `${name} denied this title for your shared watchlist.`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void dismissResponse(movieId)}
                  disabled={busyId !== null}
                  className="btn btn-secondary btn-sm shrink-0"
                  aria-label={`Dismiss answer for ${title}`}
                >
                  Dismiss
                </button>
              </div>
            );
          })}
        </div>
      )}

      {requestEntries.length > 0 && (
        <div className="mt-5 space-y-3 rounded-2xl border border-plum/25 bg-plum/[0.06] p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-plum"><Bell size={12} /> Shared watchlist requests</p>
          {requestEntries.map(([movieId, request]) => {
            const movie = engineCatalog[movieId];
            const incoming = request.by !== profile?.id;
            const title = movie?.title || 'Upcoming title';
            const fromName = incoming
              ? (partner?.displayName.split(' ')[0] || 'Your partner')
              : 'you';
            return (
              <div key={movieId} className="flex flex-col gap-2 rounded-xl border border-white/[0.06] bg-white/[0.03] p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-cream">{title}</p>
                  <p className="text-[11.5px] text-muted">
                    {incoming
                      ? `${fromName} wants to add this to your shared watchlist. Accept or deny it.`
                      : `Waiting for ${partner?.displayName.split(' ')[0] || 'your partner'} to accept or deny.`}
                  </p>
                </div>
                {incoming && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void respond(movieId, true)}
                      disabled={busyId !== null}
                      className="btn btn-primary btn-sm"
                      aria-label={`Accept ${title} into your shared watchlist`}
                    >
                      <Check size={13} /> Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => void respond(movieId, false)}
                      disabled={busyId !== null}
                      className="btn btn-secondary btn-sm"
                      aria-label={`Deny ${title} for your shared watchlist`}
                    >
                      <X size={13} /> Deny
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {ids.length > 0 && (
        <div className="mt-5 space-y-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
          <ServiceFilterBar
            options={myServices.options}
            selected={myServices.selected}
            loading={myServices.loading}
            live={movieSource === 'live'}
            onToggle={myServices.toggle}
            onClear={myServices.clear}
            regionLabel={regionLabel}
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by kind">
              <button type="button" onClick={() => setKindFilter('all')} className={`chip chip-sm ${kindFilter === 'all' ? 'chip-active' : ''}`} aria-pressed={kindFilter === 'all'}>All titles</button>
              <button type="button" onClick={() => setKindFilter('movie')} className={`chip chip-sm ${kindFilter === 'movie' ? 'chip-active' : ''}`} aria-pressed={kindFilter === 'movie'}><Film size={12} /> Movies</button>
              <button type="button" onClick={() => setKindFilter('show')} className={`chip chip-sm ${kindFilter === 'show' ? 'chip-active' : ''}`} aria-pressed={kindFilter === 'show'}><Tv size={12} /> Shows</button>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="watchlist-genre" className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Genre</label>
              <select
                id="watchlist-genre"
                value={genreFilter}
                onChange={(e) => setGenreFilter(e.target.value)}
                className="field !w-auto !py-2 !px-3 text-[12px]"
              >
                <option value="all">All genres</option>
                {genreOptions.map((genre) => <option key={genre} value={genre}>{genre}</option>)}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="watchlist-sort" className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Sort</label>
            <select
              id="watchlist-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as WatchlistSort)}
              className="field !w-auto !py-2 !px-3 text-[12px]"
            >
              {tab === 'upcoming' ? (
                <>
                  <option value="popular">Most popular</option>
                  <option value="soonest">Soonest release</option>
                  <option value="latest">Furthest release</option>
                </>
              ) : (
                <>
                  <option value="added">Recently added</option>
                  <option value="runtime">Shortest runtime</option>
                  <option value="release">Newest release</option>
                </>
              )}
            </select>
            {filtersActive && (
              <>
                <span className="text-[11px] font-semibold text-faint">
                  {visibleIds.length} of {ids.length} title{ids.length === 1 ? '' : 's'} match your filters
                </span>
                <button type="button" onClick={clearFilters} className="text-[11px] font-bold text-brand-soft transition-colors hover:text-brand">Clear filters</button>
              </>
            )}
          </div>
        </div>
      )}

      {error && <div className="mt-5"><ErrorBanner message={error} /></div>}
      {failed.length > 0 && (
        <div className="mt-5"><ErrorBanner message={`${failed.length} saved title${failed.length === 1 ? '' : 's'} could not be loaded from the catalog.`} onRetry={retry} /></div>
      )}

      <div className="mt-7">
        <h2 className="sr-only">{tab === 'shared' ? 'Shared saved titles' : tab === 'upcoming' ? 'Upcoming saved titles' : 'Your saved titles'}</h2>
        {tab === 'shared' && !couple ? (
          <div className="panel py-4">
            <EmptyState
              icon={Heart}
              title="A shared watchlist needs two"
              text="Connect with your partner first. Then either of you can save movies and shows for both of you to see here."
              action={<Link to="/couple" className="btn btn-primary">Connect with a partner</Link>}
            />
          </div>
        ) : loading ? (
          <PageSkeleton cards={6} />
        ) : ids.length > 0 && filtersActive && visibleIds.length === 0 && resolving ? (
          <p className="py-6 text-center text-[12px] text-faint">{serviceFilterActive ? 'Checking streaming availability for your saved titles…' : 'Loading your saved titles…'}</p>
        ) : ids.length > 0 && filtersActive && visibleIds.length === 0 ? (
          <div className="panel py-4">
            <EmptyState
              icon={Bookmark}
              title={serviceFilterActive && !kindFilterActive && !genreFilterActive ? 'No saved titles on your services' : 'No saved titles match these filters'}
              text={serviceFilterActive && !kindFilterActive && !genreFilterActive ? `None of the titles in this list are listed on ${myServices.selected.join(' or ')} in ${regionLabel} right now. Try another service, clear the filter, or check the other list.` : 'Try another kind, genre, or service. Clear the filters to see every saved title in this list.'}
              action={<button type="button" onClick={clearFilters} className="btn btn-secondary btn-sm">{serviceFilterActive && !kindFilterActive && !genreFilterActive ? 'Show all saved titles' : 'Clear filters'}</button>}
            />
          </div>
        ) : ids.length === 0 ? (
          tab === 'upcoming' ? (
            <div className="panel py-4">
              <EmptyState
                icon={Clock}
                title="Your upcoming watchlist is empty"
                text="Open Discover and pick the Upcoming tab. Add upcoming movies, shows and anime there to keep track of what comes out next."
                action={<Link to="/discover?view=upcoming" className="btn btn-primary"><CalendarDays size={15} /> Browse upcoming titles</Link>}
              />
            </div>
          ) : tab === 'mine' ? (
            <div className="panel py-4">
              <EmptyState
                icon={Bookmark}
                title="Your watchlist is empty"
                text="Tap the bookmark on any movie or show card or detail page. Your partner cannot see this personal list unless you save the title for both of you."
                action={
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <Link to="/discover" className="btn btn-primary"><Sparkles size={15} /> Browse Discover</Link>
                    {partner && couple && <Link to="/night/new" className="btn btn-secondary">Start a night</Link>}
                  </div>
                }
              />
            </div>
          ) : (
            <div className="panel py-4">
              <EmptyState
                icon={Heart}
                title="Nothing saved for both of you yet"
                text="Your shared watchlist is a private list for two. Save a movie or show for both of you from Discover, a detail page, or after a night reveal."
                action={<Link to="/discover" className="btn btn-primary"><Sparkles size={15} /> Find titles to share</Link>}
              />
            </div>
          )
        ) : (
          <>
            {resolving && movies.length > 0 && (
              <p className="mb-4 text-[12px] text-faint">Loading the rest of your saved titles…</p>
            )}
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-7 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {visibleIds.map((id) => {
                const movie = engineCatalog[id];
                if (!movie) {
                  return failed.includes(id) ? (
                    <div key={id} className="flex aspect-[2/3] flex-col items-center justify-center rounded-[1.1rem] border border-dashed border-white/10 bg-white/[0.02] p-4 text-center">
                      <p className="text-[12px] font-semibold text-muted">Unavailable offline</p>
                      <p className="mt-1 text-[10.5px] text-faint">This title needs the live catalog.</p>
                    </div>
                  ) : (
                    <div key={id}><div className="skeleton aspect-[2/3] !rounded-[1.1rem]" /><div className="skeleton mt-3 h-4 w-4/5" /></div>
                  );
                }
                const myRating = profile?.taste.rated[movie.id];
                const isPriority = prioritySet.has(movie.id);
                const addedById = tab === 'shared' ? couple?.sharedAddedBy?.[movie.id] : undefined;
                const addedLabel = tab === 'shared'
                  ? (addedById ? (addedById === profile?.id ? 'Added by you' : `Added by ${partner?.displayName.split(' ')[0] || 'your partner'}`) : 'Added by one of you')
                  : null;
                return (
                  <div key={movie.id} className="min-w-0">
                    <MovieCard
                      movie={movie}
                      priority={isPriority}
                      badge={isPriority
                        ? <span className="badge !bg-amber/20 !px-2 !py-1 !text-[10px] text-amber"><Star size={10} fill="currentColor" /> Priority</span>
                        : myRating && myRating >= 4 ? <span className="badge badge-brand !px-2 !py-1 !text-[10px]"><Heart size={10} fill="currentColor" /> Loved</span> : undefined}
                    />
                    {addedLabel && <p className="mt-2 truncate px-0.5 text-[11px] font-semibold text-plum">{addedLabel}</p>}
                    <div className={`${addedLabel ? 'mt-1' : 'mt-2'} flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5`}>
                      <button
                        type="button"
                        onClick={() => void remove(movie.id, tab)}
                        disabled={busyId !== null}
                        className="inline-flex min-h-8 items-center gap-1 px-1 text-[11px] font-semibold text-faint transition-colors hover:text-red-300 disabled:opacity-50"
                        aria-label={`Remove ${movie.title} from ${tab === 'shared' ? 'shared' : tab === 'upcoming' ? 'upcoming' : 'your'} watchlist`}
                      >
                        <Trash2 size={11} /> Remove
                      </button>
                      {tab === 'mine' && couple && partner && !sharedIds.includes(movie.id) && (
                        <button
                          type="button"
                          onClick={() => void moveToShared(movie.id)}
                          disabled={busyId !== null}
                          className="inline-flex min-h-8 items-center gap-1 px-1 text-[11px] font-semibold text-plum transition-colors hover:text-plum/80 disabled:opacity-50"
                        >
                          <Heart size={11} /> Share with partner
                        </button>
                      )}
                      {tab === 'upcoming' && couple && partner && !sharedIds.includes(movie.id) && couple.sharedRequests?.[movie.id]?.by === profile?.id && (
                        <span className="inline-flex min-h-8 items-center gap-1 px-1 text-[11px] font-semibold text-plum/80">
                          <Clock size={11} /> Waiting for {partner.displayName.split(' ')[0]}
                        </span>
                      )}
                      {tab === 'upcoming' && couple && partner && !sharedIds.includes(movie.id) && !couple.sharedRequests?.[movie.id] && (
                        <button
                          type="button"
                          onClick={() => void shareUpcoming(movie.id)}
                          disabled={busyId !== null}
                          className="inline-flex min-h-8 items-center gap-1 px-1 text-[11px] font-semibold text-plum transition-colors hover:text-plum/80 disabled:opacity-50"
                          aria-label={`Share ${movie.title} with your partner`}
                        >
                          <Heart size={11} /> Share with partner
                        </button>
                      )}
                      {tab === 'upcoming' && couple && partner && sharedIds.includes(movie.id) && (
                        <span className="inline-flex min-h-8 items-center gap-1 px-1 text-[11px] font-semibold text-plum/80">
                          <Heart size={11} fill="currentColor" /> Shared with {partner.displayName.split(' ')[0]}
                        </span>
                      )}
                      {tab === 'shared' && !mineIds.includes(movie.id) && (
                        <button
                          type="button"
                          onClick={() => void moveToMine(movie.id)}
                          disabled={busyId !== null}
                          className="inline-flex min-h-8 items-center gap-1 px-1 text-[11px] font-semibold text-faint transition-colors hover:text-cream disabled:opacity-50"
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
              {tab === 'upcoming'
                ? 'Upcoming titles you want to catch when they come out. Only you can see this list. Share a title to send your partner a request. They can accept or deny it.'
                : tab === 'mine'
                  ? 'Only you can see your personal watchlist. Ratings and swipes shape future picks more than saves do.'
                  : `Shared list for ${profile?.displayName.split(' ')[0]} and ${partner?.displayName.split(' ')[0]}. Either of you can remove a title or move it to a personal list.`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

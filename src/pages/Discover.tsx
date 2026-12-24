import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Bookmark, CalendarDays, Clock, Film, Search, Shuffle, Sparkles, Star, TrendingUp, Tv, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MovieCard, MovieRow, RowItem } from '../components/MovieCard';
import { MoviePoster, Backdrop } from '../components/MoviePoster';
import { ServiceFilterBar } from '../components/ServiceFilterBar';
import { EmptyState, ErrorBanner, Modal, SectionHeader, Spinner } from '../components/Ui';
import type { MediaKind, Movie, MovieSession } from '../types';
import { defaultFilters, GENRES, MEDIA_KIND_OPTIONS, REGIONS, kindLabel, mediaKindOf } from '../lib/constants';
import { rankMovies } from '../lib/recommendation';
import { getLiveLists, getBrowseCatalog, getBrowsePage, getDiscoverByServices, getTvmazeCatalogLists, getTvmazeCatalogPage, getUpcomingPage, searchMoviesPage, searchUpcomingPage, type BrowseOptions, type UpcomingCategory, type UpcomingSort } from '../lib/movieService';
import { useMyServices } from '../hooks/useMyServices';
import { movieMatchesServices } from '../lib/services';
import { formatRuntime, percentage } from '../lib/format';

const DISCOVER_GENRES = ['All', 'Action', 'Adventure', 'Animation', 'Comedy', 'Documentary', 'Drama', 'Fantasy', 'Horror', 'Mystery', 'Romance', 'Science Fiction', 'Thriller'];

type DiscoverSort = 'match' | 'popular' | 'rating' | 'newest' | 'oldest' | 'shortest' | 'title';
type DiscoverRuntime = 'any' | 'short' | 'medium' | 'long';

const DISCOVER_STATE_KEY = 'scenemate.discover.state.v1';
const DISCOVER_BROWSE_KEY = 'scenemate.discover.browse.v1';
const DISCOVER_SCROLL_KEY = 'scenemate.discover.scroll.v1';

interface DiscoverBrowseSnapshot {
  key: string;
  kind: MediaKind;
  genre: string;
  serviceKey: string;
  catalog: Movie[];
  trending: Movie[];
  topRated: Movie[];
  upcoming: Movie[];
  browsePage: number;
  browseTotalPages: number;
  demoShowTotal: number;
  filteredCatalog: Movie[] | null;
  filteredPage: number;
  filteredTotalPages: number;
}

interface DiscoverSnapshot {
  key: string;
  kind: MediaKind;
  query: string;
  genre: string;
  searchResults: Movie[];
  searchPage: number;
  searchTotalPages: number;
}

function readDiscoverSnapshot(key: string, kind: MediaKind): DiscoverSnapshot | null {
  try {
    const raw = sessionStorage.getItem(DISCOVER_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DiscoverSnapshot>;
    if (!parsed || parsed.key !== key || parsed.kind !== kind) return null;
    if (typeof parsed.query !== 'string' || !parsed.query.trim()) return null;
    const results = Array.isArray(parsed.searchResults) ? parsed.searchResults : [];
    if (!results.length) return null;
    const page = typeof parsed.searchPage === 'number' && parsed.searchPage >= 1 ? parsed.searchPage : 1;
    const totalPages = typeof parsed.searchTotalPages === 'number' && parsed.searchTotalPages >= page ? parsed.searchTotalPages : page;
    return {
      key,
      kind,
      query: parsed.query,
      genre: typeof parsed.genre === 'string' ? parsed.genre : 'All',
      searchResults: results,
      searchPage: page,
      searchTotalPages: totalPages,
    };
  } catch {
    return null;
  }
}

function readDiscoverBrowseSnapshot(key: string, kind: MediaKind): DiscoverBrowseSnapshot | null {
  try {
    const raw = sessionStorage.getItem(DISCOVER_BROWSE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DiscoverBrowseSnapshot>;
    if (!parsed || parsed.key !== key || parsed.kind !== kind) return null;
    const page = typeof parsed.browsePage === 'number' && parsed.browsePage >= 1 ? parsed.browsePage : 1;
    const totalPages = typeof parsed.browseTotalPages === 'number' && parsed.browseTotalPages >= page ? parsed.browseTotalPages : page;
    const filteredPage = typeof parsed.filteredPage === 'number' && parsed.filteredPage >= 1 ? parsed.filteredPage : 1;
    const filteredTotalPages = typeof parsed.filteredTotalPages === 'number' && parsed.filteredTotalPages >= filteredPage ? parsed.filteredTotalPages : filteredPage;
    return {
      key,
      kind,
      genre: typeof parsed.genre === 'string' ? parsed.genre : 'All',
      serviceKey: typeof parsed.serviceKey === 'string' ? parsed.serviceKey : '',
      catalog: Array.isArray(parsed.catalog) ? parsed.catalog : [],
      trending: Array.isArray(parsed.trending) ? parsed.trending : [],
      topRated: Array.isArray(parsed.topRated) ? parsed.topRated : [],
      upcoming: Array.isArray(parsed.upcoming) ? parsed.upcoming : [],
      browsePage: page,
      browseTotalPages: totalPages,
      demoShowTotal: typeof parsed.demoShowTotal === 'number' && parsed.demoShowTotal >= 0 ? parsed.demoShowTotal : 0,
      filteredCatalog: Array.isArray(parsed.filteredCatalog) ? parsed.filteredCatalog : null,
      filteredPage,
      filteredTotalPages,
    };
  } catch {
    return null;
  }
}

function readDiscoverScroll(key: string): number | null {
  try {
    const raw = sessionStorage.getItem(DISCOVER_SCROLL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { key?: unknown; y?: unknown };
    if (parsed?.key !== key || typeof parsed.y !== 'number' || !Number.isFinite(parsed.y) || parsed.y <= 0) return null;
    return parsed.y;
  } catch {
    return null;
  }
}

export function DiscoverPage() {
  const { profile, partner, couple, user, engineCatalog, movieSource, region, rememberMovie, toggleWatchlist, toggleUpcomingWatchlist, notify } = useApp();
  const demoFilmCount = Object.values(engineCatalog).filter((m) => mediaKindOf(m) === 'movie').length;
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const kind: MediaKind = searchParams.get('kind') === 'show' ? 'show' : 'movie';
  const isUpcomingView = searchParams.get('view') === 'upcoming';
  const noun = kindLabel(kind);
  const nounPlural = kindLabel(kind, true);
  const initialRef = useRef<{ snapshot: DiscoverSnapshot | null; browse: DiscoverBrowseSnapshot | null; scrollY: number | null } | null>(null);
  if (!initialRef.current) {
    initialRef.current = {
      snapshot: readDiscoverSnapshot(location.key, kind),
      browse: readDiscoverBrowseSnapshot(location.key, kind),
      scrollY: readDiscoverScroll(location.key),
    };
  }
  const initial = initialRef.current;
  const restoredSnapshot = initial.snapshot;
  const restoredBrowse = initial.browse;
  const hasRestoredBrowse = Boolean(restoredBrowse && (restoredBrowse.catalog.length > 0 || restoredBrowse.filteredCatalog !== null || restoredBrowse.genre !== 'All'));
  const [query, setQuery] = useState(() => restoredSnapshot?.query ?? '');
  const [searchResults, setSearchResults] = useState<Movie[]>(() => restoredSnapshot?.searchResults ?? []);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchPage, setSearchPage] = useState(() => restoredSnapshot?.searchPage ?? 1);
  const [searchTotalPages, setSearchTotalPages] = useState(() => restoredSnapshot?.searchTotalPages ?? 1);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [genre, setGenre] = useState(() => restoredBrowse?.genre ?? restoredSnapshot?.genre ?? 'All');
  const hasQuery = query.trim().length > 0;
  const restoredScrollRef = useRef<number | null>(initial.scrollY);
  const searchKeyRef = useRef(restoredSnapshot ? `${movieSource}|${region}|${kind}|${restoredSnapshot.query.trim()}` : '');
  const skipBrowseLoadRef = useRef(hasRestoredBrowse);
  const skipDemoShowsLoadRef = useRef(Boolean(hasRestoredBrowse && movieSource === 'demo' && kind === 'show'));
  const restoredServiceRef = useRef<string | null>(hasRestoredBrowse ? (restoredBrowse?.serviceKey ?? '') : null);
  const [catalog, setCatalog] = useState<Movie[]>(() => restoredBrowse?.catalog ?? []);
  const [trending, setTrending] = useState<Movie[]>(() => restoredBrowse?.trending ?? []);
  const [topRated, setTopRated] = useState<Movie[]>(() => restoredBrowse?.topRated ?? []);
  const [upcoming, setUpcoming] = useState<Movie[]>(() => restoredBrowse?.upcoming ?? []);
  const [loading, setLoading] = useState(() => !hasRestoredBrowse);
  const [loadError, setLoadError] = useState('');
  const [browsePage, setBrowsePage] = useState(() => restoredBrowse?.browsePage ?? 1);
  const [browseTotalPages, setBrowseTotalPages] = useState(() => restoredBrowse?.browseTotalPages ?? 1);
  const [demoShowTotal, setDemoShowTotal] = useState(() => restoredBrowse?.demoShowTotal ?? 0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filteredCatalog, setFilteredCatalog] = useState<Movie[] | null>(() => restoredBrowse?.filteredCatalog ?? null);
  const [filteredPage, setFilteredPage] = useState(() => restoredBrowse?.filteredPage ?? 1);
  const [filteredTotalPages, setFilteredTotalPages] = useState(() => restoredBrowse?.filteredTotalPages ?? 1);
  const [filteredLoading, setFilteredLoading] = useState(false);
  const [filteredLoadingMore, setFilteredLoadingMore] = useState(false);
  const [filteredError, setFilteredError] = useState('');
  const myServices = useMyServices(user?.id, region, movieSource);
  const serviceKey = myServices.selected.join('|');
  const [browseSort, setBrowseSort] = useState<DiscoverSort>('match');
  const [minRating, setMinRating] = useState('any');
  const [runtimeFilter, setRuntimeFilter] = useState<DiscoverRuntime>('any');
  const [decadeFilter, setDecadeFilter] = useState('any');
  const browseOptions = useMemo<BrowseOptions>(() => ({
    sort: browseSort === 'rating' ? 'rating' : browseSort === 'newest' ? 'newest' : browseSort === 'oldest' ? 'oldest' : 'popular',
    minRating: minRating === 'any' ? undefined : Number(minRating),
    decade: decadeFilter === 'any' ? undefined : decadeFilter,
    runtime: runtimeFilter === 'any' ? undefined : runtimeFilter,
    genre: genre === 'All' ? undefined : genre,
  }), [browseSort, minRating, runtimeFilter, decadeFilter, genre]);
  const browseOptionKey = JSON.stringify(browseOptions);
  const browseFiltersActive = browseSort !== 'match' || minRating !== 'any' || runtimeFilter !== 'any' || decadeFilter !== 'any';
  const regionLabel = REGIONS.find((r) => r.code === region)?.label || region;
  const [surprise, setSurprise] = useState<Movie | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [upcomingCategory, setUpcomingCategory] = useState<UpcomingCategory>('movie');
  const [upcomingSort, setUpcomingSort] = useState<UpcomingSort>('popular');
  const [upcomingQuery, setUpcomingQuery] = useState('');
  const upcomingQueryRef = useRef('');
  upcomingQueryRef.current = upcomingQuery.trim();
  const [upcomingItems, setUpcomingItems] = useState<Movie[]>([]);
  const [upcomingLoading, setUpcomingLoading] = useState(false);
  const [upcomingError, setUpcomingError] = useState('');
  const [upcomingPage, setUpcomingPage] = useState(1);
  const [upcomingTotalPages, setUpcomingTotalPages] = useState(1);
  const [upcomingLoadingMore, setUpcomingLoadingMore] = useState(false);
  const [upcomingBusyId, setUpcomingBusyId] = useState<string | null>(null);
  const [upcomingTick, setUpcomingTick] = useState(0);
  const upcomingList = profile?.taste.upcomingWatchlist ?? [];
  const upcomingSet = useMemo(() => new Set(upcomingList), [upcomingList]);
  const searchRef = useRef<HTMLInputElement>(null);
  const queryRef = useRef('');
  queryRef.current = query.trim();

  function selectView(view: 'browse' | 'upcoming') {
    setSearchParams((prev) => {
      const nextParams = new URLSearchParams(prev);
      if (view === 'upcoming') nextParams.set('view', 'upcoming');
      else nextParams.delete('view');
      return nextParams;
    }, { replace: true });
  }

  async function toggleUpcoming(movie: Movie) {
    if (upcomingBusyId) return;
    setUpcomingBusyId(movie.id);
    try {
      const wasSaved = upcomingSet.has(movie.id);
      rememberMovie(movie);
      await toggleUpcomingWatchlist(movie.id);
      notify(wasSaved ? `${movie.title} removed from your upcoming watchlist.` : `${movie.title} added to your upcoming watchlist.`, 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update the upcoming watchlist.', 'error');
    } finally {
      setUpcomingBusyId(null);
    }
  }

  function sortUpcomingResults(list: Movie[], sort: UpcomingSort): Movie[] {
    const dateKey = (m: Movie) => {
      const date = m.releaseDate ? new Date(m.releaseDate).getTime() : NaN;
      return Number.isFinite(date) ? date : null;
    };
    const out = [...list];
    if (sort === 'popular') out.sort((a, b) => b.popularity - a.popularity);
    else {
      const dir = sort === 'soonest' ? 1 : -1;
      out.sort((a, b) => {
        const da = dateKey(a);
        const db = dateKey(b);
        if (da === null && db === null) return 0;
        if (da === null) return 1;
        if (db === null) return -1;
        return (da - db) * dir;
      });
    }
    return out;
  }

  async function loadMoreUpcoming() {
    if (upcomingLoadingMore || upcomingPage >= upcomingTotalPages) return;
    setUpcomingLoadingMore(true);
    try {
      const q = upcomingQueryRef.current;
      if (q) {
        const next = await searchUpcomingPage(q, upcomingCategory, upcomingPage + 1, region);
        if (upcomingQueryRef.current !== q) return;
        next.results.forEach((m) => rememberMovie(m));
        setUpcomingItems((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...next.results.filter((m) => !seen.has(m.id))];
        });
        setUpcomingPage(next.page);
        setUpcomingTotalPages(next.totalPages);
        return;
      }
      const next = await getUpcomingPage(region, upcomingCategory, upcomingPage + 1, upcomingSort);
      next.movies.forEach((m) => rememberMovie(m));
      setUpcomingItems((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...prev, ...next.movies.filter((m) => !seen.has(m.id))];
      });
      setUpcomingPage(next.page);
      setUpcomingTotalPages(next.totalPages);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load more upcoming titles.', 'error');
    } finally {
      setUpcomingLoadingMore(false);
    }
  }

  useEffect(() => {
    if (!isUpcomingView) return;
    if (movieSource !== 'live') {
      setUpcomingItems([]);
      setUpcomingError('');
      setUpcomingLoading(false);
      return;
    }
    let alive = true;
    const q = upcomingQuery.trim();
    setUpcomingError('');
    setUpcomingPage(1);
    setUpcomingTotalPages(1);
    const timer = window.setTimeout(async () => {
      setUpcomingLoading(true);
      try {
        if (q) {
          const page = await searchUpcomingPage(q, upcomingCategory, 1, region);
          if (!alive) return;
          page.results.forEach((m) => rememberMovie(m));
          setUpcomingItems(sortUpcomingResults(page.results, upcomingSort));
          setUpcomingPage(page.page);
          setUpcomingTotalPages(page.totalPages);
          return;
        }
        const page = await getUpcomingPage(region, upcomingCategory, 1, upcomingSort);
        if (!alive) return;
        page.movies.forEach((m) => rememberMovie(m));
        setUpcomingItems(page.movies);
        setUpcomingPage(page.page);
        setUpcomingTotalPages(page.totalPages);
      } catch (e) {
        if (!alive) return;
        setUpcomingItems([]);
        setUpcomingError(e instanceof Error ? e.message : 'Could not load upcoming titles.');
      } finally {
        if (alive) setUpcomingLoading(false);
      }
    }, q ? 300 : 0);
    return () => { alive = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUpcomingView, movieSource, region, upcomingCategory, upcomingSort, upcomingQuery, upcomingTick]);

  function selectKind(next: MediaKind) {
    setGenre('All');
    setQuery('');
    setSearchResults([]);
    setSearchParams((prev) => {
      const nextParams = new URLSearchParams(prev);
      if (next === 'show') nextParams.set('kind', 'show');
      else nextParams.delete('kind');
      return nextParams;
    }, { replace: true });
  }

  const loadDemoShows = async (selectedGenre: string) => {
    setLoading(true);
    setLoadError('');
    try {
      const [first, lists] = await Promise.all([getTvmazeCatalogPage(1, selectedGenre), getTvmazeCatalogLists()]);
      setCatalog(first.movies);
      setBrowsePage(first.page);
      setBrowseTotalPages(first.totalPages);
      setDemoShowTotal(first.total ?? first.movies.length);
      setTrending(lists.trending);
      setTopRated(lists.topRated);
      setUpcoming([]);
    } catch (e) {
      // Keep the bundled shows usable when the full TVMaze index cannot load.
      const all = await getBrowseCatalog('demo', region, 'show');
      setCatalog(all);
      setBrowsePage(1);
      setBrowseTotalPages(1);
      setDemoShowTotal(all.length);
      setTrending([...all].sort((a, b) => b.popularity - a.popularity || b.voteAverage - a.voteAverage).slice(0, 18));
      setTopRated([...all].sort((a, b) => b.voteAverage - a.voteAverage || b.popularity - a.popularity).slice(0, 18));
      setUpcoming([]);
      setLoadError(e instanceof Error ? e.message : 'Could not load all shows. Showing bundled shows.');
    } finally {
      setLoading(false);
    }
  };

  const loadBrowse = async () => {
    if (movieSource === 'demo' && kind === 'show') return;
    setLoading(true);
    setLoadError('');
    try {
      if (movieSource === 'demo') {
        const all = await getBrowseCatalog('demo', region, kind);
        setCatalog(all);
        setBrowsePage(1);
        setBrowseTotalPages(1);
        const recent = (m: Movie) => (m.year >= 2018 ? 1 : 0);
        setTrending([...all].sort((a, b) => (b.popularity * 0.6 + recent(b) * 22 + b.voteAverage * 3) - (a.popularity * 0.6 + recent(a) * 22 + a.voteAverage * 3)).slice(0, 18));
        setTopRated([...all].filter((m) => m.voteCount > 4000).sort((a, b) => b.voteAverage - a.voteAverage || b.popularity - a.popularity).slice(0, 18));
        setUpcoming([]);
      } else {
        const [first, lists] = await Promise.all([getBrowsePage(region, 1, kind, browseOptions), getLiveLists(region, kind)]);
        setCatalog(first.movies);
        setBrowsePage(first.page);
        setBrowseTotalPages(first.totalPages);
        setTrending(lists.trending.slice(0, 18));
        setTopRated(lists.topRated.slice(0, 18));
        setUpcoming(lists.upcoming.slice(0, 18));
        for (const m of [...first.movies, ...lists.trending, ...lists.topRated, ...lists.upcoming]) rememberMovie(m);
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load titles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (skipBrowseLoadRef.current) {
      skipBrowseLoadRef.current = false;
      return;
    }
    void loadBrowse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movieSource, region, kind, browseOptionKey]);

  useEffect(() => {
    if (movieSource === 'demo' && kind === 'show') {
      if (skipDemoShowsLoadRef.current) {
        skipDemoShowsLoadRef.current = false;
        return;
      }
      void loadDemoShows(genre);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movieSource, region, kind, genre]);

  useEffect(() => {
    if (movieSource !== 'live') return;
    if (!serviceKey) {
      restoredServiceRef.current = null;
      setFilteredCatalog(null);
      setFilteredError('');
      setFilteredLoading(false);
      return;
    }
    if (restoredServiceRef.current !== null && restoredServiceRef.current === serviceKey) {
      restoredServiceRef.current = null;
      setFilteredLoading(false);
      return;
    }
    restoredServiceRef.current = null;
    let alive = true;
    const services = serviceKey.split('|').filter(Boolean);
    setFilteredLoading(true);
    setFilteredError('');
    (async () => {
      try {
        const page = await getDiscoverByServices(region, services, genre, 1, kind, browseOptions);
        if (!alive) return;
        page.movies.forEach((m) => rememberMovie(m));
        setFilteredCatalog(page.movies);
        setFilteredPage(page.page);
        setFilteredTotalPages(page.totalPages);
      } catch (e) {
        if (alive) {
          setFilteredCatalog([]);
          setFilteredError(e instanceof Error ? e.message : `Could not load ${nounPlural} on your services.`);
        }
      } finally {
        if (alive) setFilteredLoading(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movieSource, region, genre, serviceKey, kind, browseOptionKey]);

  useEffect(() => {
    if (movieSource !== 'demo') return;
    if (!serviceKey) {
      restoredServiceRef.current = null;
      setFilteredCatalog(null);
      setFilteredError('');
      setFilteredLoading(false);
      return;
    }
    const services = serviceKey.split('|').filter(Boolean);
    const source = catalog.length ? catalog : Object.values(engineCatalog).filter((m) => mediaKindOf(m) === kind);
    setFilteredCatalog(source.filter((movie) => movieMatchesServices(movie, region, services)));
    setFilteredPage(1);
    setFilteredTotalPages(1);
    setFilteredError('');
    setFilteredLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movieSource, region, kind, serviceKey, catalog]);

  async function loadMoreFiltered() {
    const services = myServices.selected;
    if (filteredLoadingMore || !services.length || filteredPage >= filteredTotalPages) return;
    setFilteredLoadingMore(true);
    try {
      const next = await getDiscoverByServices(region, services, genre, filteredPage + 1, kind, browseOptions);
      next.movies.forEach((m) => rememberMovie(m));
      setFilteredCatalog((prev) => {
        const seen = new Set((prev || []).map((m) => m.id));
        return [...(prev || []), ...next.movies.filter((m) => !seen.has(m.id))];
      });
      setFilteredPage(next.page);
      setFilteredTotalPages(next.totalPages);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load more titles.', 'error');
    } finally {
      setFilteredLoadingMore(false);
    }
  }

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      searchKeyRef.current = '';
      setSearchPage(1);
      setSearchTotalPages(1);
      setSearchLoadingMore(false);
      setSearchResults([]);
      setSearching(false);
      setSearchError('');
      return;
    }
    const searchKey = `${movieSource}|${region}|${kind}|${q}`;
    if (searchKey === searchKeyRef.current) return;
    searchKeyRef.current = searchKey;
    setSearchPage(1);
    setSearchTotalPages(1);
    setSearchLoadingMore(false);
    let alive = true;
    setSearching(true);
    setSearchError('');
    const timer = window.setTimeout(async () => {
      try {
        const page = await searchMoviesPage(q, movieSource, region, 1, kind);
        if (!alive) return;
        setSearchResults(page.results);
        setSearchPage(page.page);
        setSearchTotalPages(page.totalPages);
        if (movieSource === 'live') page.results.forEach((m) => rememberMovie(m));
      } catch (e) {
        if (alive) { setSearchResults([]); setSearchError(e instanceof Error ? e.message : 'Search failed. Try again.'); }
      } finally {
        if (alive) setSearching(false);
      }
    }, 300);
    return () => { alive = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, movieSource, region, kind]);

  useEffect(() => {
    try {
      sessionStorage.setItem(DISCOVER_STATE_KEY, JSON.stringify({
        key: location.key,
        kind,
        query,
        genre,
        searchResults,
        searchPage,
        searchTotalPages,
      } satisfies DiscoverSnapshot));
    } catch {
      // Keep working when browser storage is full or blocked.
    }
  }, [location.key, kind, query, genre, searchResults, searchPage, searchTotalPages]);

  useEffect(() => {
    try {
      sessionStorage.setItem(DISCOVER_BROWSE_KEY, JSON.stringify({
        key: location.key,
        kind,
        genre,
        serviceKey,
        catalog,
        trending,
        topRated,
        upcoming,
        browsePage,
        browseTotalPages,
        demoShowTotal,
        filteredCatalog,
        filteredPage,
        filteredTotalPages,
      } satisfies DiscoverBrowseSnapshot));
    } catch {
      // Ignore blocked storage. Search and genre state still restore without cached rows.
    }
  }, [location.key, kind, genre, serviceKey, catalog, trending, topRated, upcoming, browsePage, browseTotalPages, demoShowTotal, filteredCatalog, filteredPage, filteredTotalPages]);

  useEffect(() => {
    let lastY = -1;
    const discoverPath = `${import.meta.env.BASE_URL.replace(/\/+$/, '')}/discover`.replace(/\/+/g, '/');
    const saveScroll = () => {
      // Ignore scroll changes after a navigation starts, such as the detail page resetting to the top.
      if (window.location.pathname !== discoverPath) return;
      const y = window.scrollY;
      if (Math.abs(y - lastY) < 0.5) return;
      lastY = y;
      try {
        sessionStorage.setItem(DISCOVER_SCROLL_KEY, JSON.stringify({ key: location.key, y }));
      } catch {
        // Ignore blocked storage. Search state still restores without scroll.
      }
    };
    window.addEventListener('scroll', saveScroll, { passive: true });
    window.addEventListener('pointerdown', saveScroll, { passive: true, capture: true });
    window.addEventListener('click', saveScroll, true);
    window.addEventListener('keydown', saveScroll, true);
    return () => {
      window.removeEventListener('scroll', saveScroll);
      window.removeEventListener('pointerdown', saveScroll, true);
      window.removeEventListener('click', saveScroll, true);
      window.removeEventListener('keydown', saveScroll, true);
    };
  }, [location.key]);

  useEffect(() => {
    if (restoredScrollRef.current == null) return;
    if (!hasQuery && (loading || filteredLoading)) return;
    const y = restoredScrollRef.current;
    const frame = requestAnimationFrame(() => {
      restoredScrollRef.current = null;
      window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    });
    return () => cancelAnimationFrame(frame);
  }, [hasQuery, loading, filteredLoading, searchResults.length, catalog.length, filteredCatalog?.length]);

  async function loadMoreBrowse() {
    if (loadingMore || browsePage >= browseTotalPages) return;
    if (movieSource !== 'live' && !(movieSource === 'demo' && kind === 'show')) return;
    setLoadingMore(true);
    try {
      const next = movieSource === 'demo' ? await getTvmazeCatalogPage(browsePage + 1, genre) : await getBrowsePage(region, browsePage + 1, kind, browseOptions);
      if (movieSource === 'live') next.movies.forEach((m) => rememberMovie(m));
      setCatalog((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...prev, ...next.movies.filter((m) => !seen.has(m.id))];
      });
      setBrowsePage(next.page);
      setBrowseTotalPages(next.totalPages);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load more titles.', 'error');
    } finally {
      setLoadingMore(false);
    }
  }

  async function loadMoreSearch() {
    const q = query.trim();
    if (!q || searching || searchLoadingMore || searchPage >= searchTotalPages) return;
    setSearchLoadingMore(true);
    try {
      const next = await searchMoviesPage(q, movieSource, region, searchPage + 1, kind);
      if (queryRef.current !== q) return;
      if (movieSource === 'live') next.results.forEach((m) => rememberMovie(m));
      setSearchResults((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...prev, ...next.results.filter((m) => !seen.has(m.id))];
      });
      setSearchPage(next.page);
      setSearchTotalPages(next.totalPages);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load more titles.', 'error');
    } finally {
      setSearchLoadingMore(false);
    }
  }

  const personalized = useMemo(() => {
    if (!profile || !user) return [];
    const virtual: MovieSession = {
      id: 'discover-for-you', code: 'DISC', hostId: user.id,
      memberIds: partner ? [profile.id, partner.id] : [profile.id], coupleId: partner ? couple?.id || null : null,
      mode: partner ? 'couple' : 'solo', status: 'swiping',
      filters: { ...defaultFilters(kind), allowRewatches: false, exploration: 0.34 },
      participants: {}, swipes: [], confirmations: [], createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(),
    };
    const movies = Object.values(engineCatalog).filter((m) => mediaKindOf(m) === kind && m.posterPath && m.runtime > 0 && m.genres.length > 0 && m.overview);
    if (!movies.length) return [];
    try {
      const out = rankMovies({ movies, session: virtual, profileA: profile, profileB: partner || profile, couple, catalog: engineCatalog });
      return out.ranked.slice(0, 20).map((c) => ({ candidate: c, movie: engineCatalog[c.movieId] })).filter((x) => x.movie);
    } catch { return []; }
  }, [profile, partner, couple, user, engineCatalog, kind]);

  const genreMovies = useMemo(() => {
    const source = filteredCatalog !== null ? filteredCatalog : (catalog.length ? catalog : Object.values(engineCatalog).filter((m) => mediaKindOf(m) === kind));
    let filtered = genre === 'All' ? source : source.filter((m) => m.genres.includes(genre));
    if (minRating !== 'any') {
      const min = Number(minRating);
      filtered = filtered.filter((m) => m.voteAverage >= min);
    }
    if (kind === 'movie' && runtimeFilter !== 'any') {
      filtered = filtered.filter((m) => {
        if (!m.runtime) return false;
        if (runtimeFilter === 'short') return m.runtime <= 95;
        if (runtimeFilter === 'medium') return m.runtime > 95 && m.runtime <= 130;
        return m.runtime > 130;
      });
    }
    if (decadeFilter !== 'any') {
      filtered = filtered.filter((m) => {
        const year = m.year || 0;
        if (decadeFilter === 'older') return year > 0 && year < 2000;
        const start = Number(decadeFilter.slice(0, 4));
        return year >= start && year <= start + 9;
      });
    }
    const dateValue = (m: Movie) => {
      const date = m.releaseDate ? new Date(m.releaseDate).getTime() : NaN;
      return Number.isFinite(date) ? date : null;
    };
    const list = [...filtered];
    if (browseSort === 'popular') list.sort((a, b) => b.popularity - a.popularity);
    else if (browseSort === 'rating') list.sort((a, b) => b.voteAverage - a.voteAverage || b.voteCount - a.voteCount);
    else if (browseSort === 'newest' || browseSort === 'oldest') {
      const dir = browseSort === 'newest' ? -1 : 1;
      list.sort((a, b) => {
        const da = dateValue(a);
        const db = dateValue(b);
        if (da === null && db === null) return 0;
        if (da === null) return 1;
        if (db === null) return -1;
        return (da - db) * dir;
      });
    } else if (browseSort === 'shortest') {
      list.sort((a, b) => {
        const ra = a.runtime > 0 ? a.runtime : Infinity;
        const rb = b.runtime > 0 ? b.runtime : Infinity;
        return ra - rb || b.popularity - a.popularity;
      });
    } else if (browseSort === 'title') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      list.sort((a, b) => (b.popularity + b.voteAverage * 4) - (a.popularity + a.voteAverage * 4));
    }
    return list;
  }, [catalog, filteredCatalog, genre, engineCatalog, kind, minRating, runtimeFilter, decadeFilter, browseSort]);

  const clearBrowseFilters = () => {
    setBrowseSort('match');
    setMinRating('any');
    setRuntimeFilter('any');
    setDecadeFilter('any');
  };

  function handleSurprise() {
    if (spinning) return;
    setSpinning(true);
    window.setTimeout(() => {
      const pool = personalized.slice(0, Math.min(14, personalized.length)).map((x) => x.movie);
      const fallback = (catalog.length ? catalog : Object.values(engineCatalog).filter((m) => mediaKindOf(m) === kind));
      const candidates = pool.length ? pool : fallback;
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      if (pick) setSurprise(pick);
      setSpinning(false);
    }, 650);
  }

  async function saveSurprise() {
    if (!surprise || saving) return;
    setSaving(true);
    try {
      await toggleWatchlist(surprise.id, false);
      notify(`${surprise.title} added to your watchlist.`, 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save this title.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const surpriseFit = surprise ? personalized.find((x) => x.movie.id === surprise.id)?.candidate : null;

  return (
    <div className="page-wrap pb-8 pt-6 md:pt-10">
      <div className="mb-7 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="max-w-[620px]">
          <p className="eyebrow mb-2">Discover</p>
          <h1 className="font-display text-balance text-[2.3rem] font-medium leading-[1.02] tracking-[-0.03em] text-cream sm:text-[3rem]">Find something worth staying up for.</h1>
          <p className="mt-2.5 text-[0.93rem] leading-relaxed text-muted">Search {movieSource === 'live' ? 'TMDB’s full catalog' : kind === 'show' ? (demoShowTotal ? `all ${demoShowTotal.toLocaleString()} shows and anime` : 'all shows and anime') : `${demoFilmCount} real films`}, browse by mood or genre, or let the engine surprise you.</p>
        </div>
        <button type="button" onClick={handleSurprise} disabled={spinning || loading} className="btn btn-secondary shrink-0">
          {spinning ? <Spinner className="h-4 w-4 text-brand" /> : <Shuffle size={16} className="text-brand" />} {spinning ? 'Shuffling…' : 'Surprise me'}
        </button>
      </div>

      {/* Discover view tabs */}
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Discover view">
        <button type="button" onClick={() => selectView('browse')} className={`chip ${!isUpcomingView ? 'chip-active' : ''}`} aria-pressed={!isUpcomingView}>
          <Sparkles size={14} /> Browse
        </button>
        <button type="button" onClick={() => selectView('upcoming')} className={`chip ${isUpcomingView ? 'chip-active' : ''}`} aria-pressed={isUpcomingView}>
          <CalendarDays size={14} /> Upcoming
        </button>
      </div>

      {!isUpcomingView && (<>
      {/* Kind toggle */}
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Movies or shows">
        {MEDIA_KIND_OPTIONS.map((info) => {
          const active = kind === info.id;
          const Icon = info.id === 'show' ? Tv : Film;
          return (
            <button
              key={info.id}
              type="button"
              onClick={() => selectKind(info.id)}
              className={`chip ${active ? 'chip-active' : ''}`}
              aria-pressed={active}
            >
              <Icon size={14} /> {info.label}
            </button>
          );
        })}
      </div>

      {/* Search */}
      <div className="relative mb-5">
        <Search size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
        <input
          ref={searchRef}
          className="field !rounded-full !py-4 !pl-12 !pr-12 text-[0.95rem]"
          placeholder={movieSource === 'live' ? `Search TMDB ${kind === 'show' ? 'shows' : 'films'}: title, year, genre…` : kind === 'show' ? 'Search every show and anime: title, genre, people…' : `Search ${nounPlural}, genres, people…`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={`Search ${nounPlural}`}
        />
        {query && (
          <button type="button" onClick={() => { setQuery(''); searchRef.current?.focus(); }} className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-faint hover:text-cream" aria-label="Clear search">
            <X size={17} />
          </button>
        )}
      </div>

      {loadError && <div className="mb-5"><ErrorBanner message={loadError} onRetry={() => void loadBrowse()} /></div>}

      {hasQuery ? (
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-[1.6rem] font-medium tracking-[-0.02em] text-cream">Results for “{query.trim()}”</h2>
            {!searching && !searchError && <span className="text-[12px] text-faint">{searchResults.length} {searchResults.length === 1 ? noun : nounPlural}</span>}
          </div>
          {searchError && <ErrorBanner message={searchError} />}
          {searching ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted"><Spinner className="h-5 w-5 text-brand" /> Searching…</div>
          ) : !searchError && searchResults.length === 0 ? (
            <EmptyState icon={kind === 'show' ? Tv : Film} title={`No ${nounPlural} found`} text={`Nothing matched “${query.trim()}”. Try a shorter title, a genre like “romance”, or switch to ${kind === 'show' ? 'movies' : 'shows'}.`} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-6">
                {searchResults.map((movie) => <MovieCard key={movie.id} movie={movie} />)}
              </div>
              {searchPage < searchTotalPages && (
                <div className="mt-7 flex justify-center">
                  <button type="button" onClick={() => void loadMoreSearch()} disabled={searchLoadingMore} className="btn btn-secondary">
                    {searchLoadingMore ? <Spinner className="h-4 w-4 text-brand" /> : null}
                    {searchLoadingMore ? 'Loading…' : 'Load more results'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        <div className="space-y-10">
          {/* For you */}
          {personalized.length > 0 && (
            <MovieRow
              title={partner ? `For ${profile?.displayName.split(' ')[0]} & ${partner.displayName.split(' ')[0]}` : 'Picked for you'}
              subtitle={`Fresh fits from both taste profiles. They skip ${nounPlural} you have already rated or watched.`}
            >
              {personalized.slice(0, 12).map(({ movie, candidate }, idx) => (
                <RowItem key={movie.id}>
                  <MovieCard movie={movie} badge={idx === 0 ? <span className="badge badge-brand !px-2 !py-1 !text-[10px]"><Sparkles size={10} /> Top fit</span> : undefined} />
                </RowItem>
              ))}
            </MovieRow>
          )}

          {/* On my services */}
          <section className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
            <ServiceFilterBar
              options={myServices.options}
              selected={myServices.selected}
              loading={myServices.loading}
              live={movieSource === 'live'}
              onToggle={myServices.toggle}
              onClear={myServices.clear}
              regionLabel={regionLabel}
            />
          </section>

          {/* Genre chips */}
          <section>
            <SectionHeader eyebrow="Browse" title={genre === 'All' ? 'Explore by genre' : genre} subtitle={genre === 'All' ? 'Pick a lane, or stay open and scroll what is popular.' : `${genreMovies.length} ${genreMovies.length === 1 ? noun : nounPlural} to explore.`} />
            <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {DISCOVER_GENRES.map((g) => (
                <button key={g} type="button" onClick={() => setGenre(g)} className={`chip chip-sm shrink-0 ${genre === g ? 'chip-active' : ''}`} aria-pressed={genre === g}>{g === 'Science Fiction' ? 'Sci-Fi' : g}</button>
              ))}
            </div>
            <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3.5">
              <div className="flex items-center gap-2">
                <label htmlFor="discover-sort" className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Sort</label>
                <select id="discover-sort" value={browseSort} onChange={(e) => setBrowseSort(e.target.value as DiscoverSort)} className="field !w-auto !py-2 !px-3 text-[12px]">
                  <option value="match">Best match</option>
                  <option value="popular">Most popular</option>
                  <option value="rating">Top rated</option>
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="shortest">Shortest runtime</option>
                  <option value="title">Title A–Z</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="discover-rating" className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Rating</label>
                <select id="discover-rating" value={minRating} onChange={(e) => setMinRating(e.target.value)} className="field !w-auto !py-2 !px-3 text-[12px]">
                  <option value="any">Any rating</option>
                  <option value="6">6.0 or higher</option>
                  <option value="7">7.0 or higher</option>
                  <option value="8">8.0 or higher</option>
                  <option value="9">9.0 or higher</option>
                </select>
              </div>
              {kind === 'movie' && (
                <div className="flex items-center gap-2">
                  <label htmlFor="discover-runtime" className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Length</label>
                  <select id="discover-runtime" value={runtimeFilter} onChange={(e) => setRuntimeFilter(e.target.value as DiscoverRuntime)} className="field !w-auto !py-2 !px-3 text-[12px]">
                    <option value="any">Any length</option>
                    <option value="short">Under 1h 36m</option>
                    <option value="medium">1h 36m to 2h 10m</option>
                    <option value="long">Over 2h 10m</option>
                  </select>
                </div>
              )}
              <div className="flex items-center gap-2">
                <label htmlFor="discover-decade" className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Year</label>
                <select id="discover-decade" value={decadeFilter} onChange={(e) => setDecadeFilter(e.target.value)} className="field !w-auto !py-2 !px-3 text-[12px]">
                  <option value="any">Any year</option>
                  <option value="2020s">2020s</option>
                  <option value="2010s">2010s</option>
                  <option value="2000s">2000s</option>
                  <option value="older">Before 2000</option>
                </select>
              </div>
              {browseFiltersActive && (
                <button type="button" onClick={clearBrowseFilters} className="text-[11px] font-bold text-brand-soft transition-colors hover:text-brand">Clear filters</button>
              )}
            </div>
                        {loading || filteredLoading ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
                {Array.from({ length: 12 }).map((_, i) => <div key={i}><div className="skeleton aspect-[2/3] !rounded-2xl" /><div className="skeleton mt-3 h-4 w-4/5" /></div>)} 
              </div>
            ) : genreMovies.length === 0 ? (
              filteredCatalog !== null ? (
                <EmptyState
                  icon={Film}
                  title={`No ${nounPlural} on your services`}
                  text={filteredError || `No ${genre === 'All' ? '' : `${genre} `}${nounPlural} are listed on ${myServices.selected.join(' or ')} in ${regionLabel} right now. Try another genre, clear a service, or show every ${noun}.`}
                  action={<button type="button" onClick={myServices.clear} className="btn btn-secondary btn-sm">Show all {nounPlural}</button>}
                />
              ) : (
                <EmptyState icon={Film} title="Nothing in this lane yet" text="Try another genre or clear the filter." action={<button type="button" onClick={() => setGenre('All')} className="btn btn-secondary btn-sm">Show all genres</button>} />
              )
            ) : (
              <>
                {filteredCatalog !== null && (
                  <p className="mb-4 text-[12px] font-semibold text-muted">
                    Showing {genre === 'All' ? nounPlural : genre} on {myServices.selected.join(' or ')} in {regionLabel}.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-6">
                  {genreMovies.map((movie) => <MovieCard key={movie.id} movie={movie} />)}
                </div>
                {filteredCatalog !== null ? (
                  filteredPage < filteredTotalPages && (
                    <div className="mt-7 flex justify-center">
                      <button type="button" onClick={() => void loadMoreFiltered()} disabled={filteredLoadingMore} className="btn btn-secondary">
                        {filteredLoadingMore ? <Spinner className="h-4 w-4 text-brand" /> : null}
                        {filteredLoadingMore ? 'Loading…' : `Load more ${nounPlural}`}
                      </button>
                    </div>
                  )
                ) : (movieSource === 'live' || kind === 'show') && browsePage < browseTotalPages && (
                  <div className="mt-7 flex justify-center">
                    <button type="button" onClick={() => void loadMoreBrowse()} disabled={loadingMore} className="btn btn-secondary">
                      {loadingMore ? <Spinner className="h-4 w-4 text-brand" /> : null}
                      {loadingMore ? 'Loading…' : `Load more ${nounPlural}`}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Trending */}
          {trending.length > 0 && (
            <MovieRow title="Trending this week" subtitle={movieSource === 'live' ? 'What TMDB users are watching right now.' : kind === 'show' ? 'Popular shows people are reaching for right now.' : 'Popular films people are reaching for right now.'}>
              {trending.slice(0, 14).map((movie) => <RowItem key={movie.id}><MovieCard movie={movie} badge={<span className="badge !bg-black/65 !px-2 !py-1 !text-[10px] backdrop-blur"><TrendingUp size={10} className="text-brand" /> Hot</span>} /></RowItem>)}
            </MovieRow>
          )}

          {/* Top rated */}
          {topRated.length > 0 && (
            <MovieRow title="Audiences love these" subtitle="High ratings from a large audience. A safe place to start when you cannot decide.">
              {topRated.slice(0, 14).map((movie) => <RowItem key={movie.id}><MovieCard movie={movie} badge={<span className="badge badge-amber !px-2 !py-1 !text-[10px]"><Star size={10} fill="currentColor" /> {movie.voteAverage.toFixed(1)}</span>} /></RowItem>)}
            </MovieRow>
          )}

          {/* Upcoming */}
          <section>
            <SectionHeader
              eyebrow={kind === 'show' ? 'Now airing' : 'Coming soon'}
              title={kind === 'show' ? 'On the air now' : 'Upcoming releases'}
              subtitle={kind === 'show'
                ? (movieSource === 'live' ? 'Shows with new episodes right now. Save one for a future binge night.' : 'Live show listings come from TMDB. Demo mode lists every show from TVMaze instead.')
                : (movieSource === 'live' ? 'Films heading to cinemas soon. Save one for a future date night.' : 'Live release dates come from TMDB. This local demo catalog only bundles films that are already out.')}
            />
            {movieSource === 'live' && upcoming.length > 0 ? (
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-6">
                {upcoming.map((movie) => <MovieCard key={movie.id} movie={movie} badge={<span className="badge badge-plum !px-2 !py-1 !text-[10px]"><Clock size={10} /> {movie.releaseDate || movie.year}</span>} />)}
              </div>
            ) : (
              <div className="panel flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-plum/15 text-plum"><Clock size={18} /></span>
                  <div>
                    <p className="text-[13px] font-bold text-cream">{movieSource === 'live' ? `No ${nounPlural} came back right now.` : kind === 'show' ? 'Want live show listings here?' : 'Want upcoming releases here?'}</p>
                    <p className="mt-0.5 max-w-[560px] text-[12px] leading-relaxed text-muted">Add a TMDB read access token to <code className="text-brand">.env.local</code> (or your Vercel project) and SceneMate will show {kind === 'show' ? 'shows on the air now' : 'upcoming films with real release dates'}.</p>
                  </div>
                </div>
                <Link to="/watchlist" className="btn btn-secondary btn-sm shrink-0">Open watchlist</Link>
              </div>
            )}
          </section>
        </div>
      )}
      </>)}

      {isUpcomingView && (
        <section>
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow mb-1.5">Upcoming</p>
              <h2 className="font-display text-[1.7rem] font-medium leading-tight tracking-[-0.025em] text-cream">Coming soon</h2>
              <p className="mt-1.5 max-w-[560px] text-[0.86rem] leading-relaxed text-muted">New movies, shows and anime on the way, most popular first. Documentaries are left out. Add any title to your upcoming watchlist.</p>
            </div>
            <Link to="/watchlist?tab=upcoming" className="btn btn-secondary btn-sm shrink-0">
              <Bookmark size={14} /> Upcoming watchlist{upcomingList.length > 0 ? ` (${upcomingList.length})` : ''}
            </Link>
          </div>
          <div className="relative mb-5">
            <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
            <input
              className="field !rounded-full !py-3.5 !pl-11 !pr-11 text-[0.92rem]"
              placeholder={`Search upcoming ${upcomingCategory === 'movie' ? 'movies' : upcomingCategory === 'show' ? 'shows' : 'anime'}: title…`}
              value={upcomingQuery}
              onChange={(e) => setUpcomingQuery(e.target.value)}
              aria-label="Search upcoming titles"
            />
            {upcomingQuery && (
              <button type="button" onClick={() => setUpcomingQuery('')} className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-faint hover:text-cream" aria-label="Clear upcoming search">
                <X size={16} />
              </button>
            )}
          </div>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Upcoming category">
              {([
                { id: 'movie' as const, label: 'Movies', Icon: Film },
                { id: 'show' as const, label: 'Shows', Icon: Tv },
                { id: 'anime' as const, label: 'Anime', Icon: Sparkles },
              ]).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setUpcomingCategory(id)}
                  className={`chip ${upcomingCategory === id ? 'chip-active' : ''}`}
                  aria-pressed={upcomingCategory === id}
                >
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="upcoming-sort" className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Sort</label>
              <select
                id="upcoming-sort"
                value={upcomingSort}
                onChange={(e) => setUpcomingSort(e.target.value as UpcomingSort)}
                className="field !w-auto !py-2 !px-3 text-[12px]"
              >
                <option value="popular">Most popular</option>
                <option value="soonest">Soonest release</option>
                <option value="latest">Furthest release</option>
              </select>
            </div>
          </div>
          {movieSource !== 'live' ? (
            <div className="panel flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-plum/15 text-plum"><CalendarDays size={18} /></span>
                <div>
                  <p className="text-[13px] font-bold text-cream">Upcoming lists need live TMDB data.</p>
                  <p className="mt-0.5 max-w-[560px] text-[12px] leading-relaxed text-muted">Add a TMDB read access token to <code className="text-brand">.env.local</code> (or your deployment) to see upcoming movies, shows and anime with real release dates.</p>
                </div>
              </div>
            </div>
          ) : upcomingLoading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
              {Array.from({ length: 12 }).map((_, i) => <div key={i}><div className="skeleton aspect-[2/3] !rounded-2xl" /><div className="skeleton mt-3 h-4 w-4/5" /></div>)}
            </div>
          ) : upcomingError ? (
            <ErrorBanner message={upcomingError} onRetry={() => setUpcomingTick((t) => t + 1)} />
          ) : upcomingItems.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title={upcomingQuery.trim()
                ? `No upcoming ${upcomingCategory === 'movie' ? 'movies' : upcomingCategory === 'show' ? 'shows' : 'anime'} match “${upcomingQuery.trim()}”`
                : `No upcoming ${upcomingCategory === 'movie' ? 'movies' : upcomingCategory === 'show' ? 'shows' : 'anime'} found`}
              text={upcomingQuery.trim()
                ? 'Try a shorter title or another category. Documentary titles are left out.'
                : 'Nothing came back for this category right now. Try another category.'}
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-6">
                {upcomingItems.map((movie) => {
                  const saved = upcomingSet.has(movie.id);
                  return (
                    <div key={movie.id} className="min-w-0">
                      <MovieCard movie={movie} badge={<span className="badge badge-plum !px-2 !py-1 !text-[10px]"><Clock size={10} /> {movie.releaseDate || movie.year}</span>} />
                      <button
                        type="button"
                        onClick={() => void toggleUpcoming(movie)}
                        disabled={upcomingBusyId !== null}
                        aria-pressed={saved}
                        className={`mt-2 inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-full border px-3 text-[11.5px] font-bold transition-colors disabled:opacity-60 ${saved ? 'border-plum/50 bg-plum/15 text-plum' : 'border-white/10 bg-white/[0.04] text-cream hover:border-plum/40 hover:text-plum'}`}
                      >
                        <Bookmark size={12} fill={saved ? 'currentColor' : 'none'} /> {upcomingBusyId === movie.id ? 'Saving…' : saved ? 'In upcoming watchlist' : 'Add to upcoming'}
                      </button>
                    </div>
                  );
                })}
              </div>
              {upcomingPage < upcomingTotalPages && (
                <div className="mt-7 flex justify-center">
                  <button type="button" onClick={() => void loadMoreUpcoming()} disabled={upcomingLoadingMore} className="btn btn-secondary">
                    {upcomingLoadingMore ? <Spinner className="h-4 w-4 text-brand" /> : null}
                    {upcomingLoadingMore ? 'Loading…' : 'Load more upcoming'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Surprise modal */}
      <Modal open={Boolean(surprise)} onClose={() => setSurprise(null)} eyebrow="Surprise me" title="Here is tonight’s wildcard." wide>
        {surprise && (
          <div>
            <div className="relative mb-5 overflow-hidden rounded-2xl border border-white/10">
              <div className="aspect-[16/8]">
                <Backdrop movie={surprise} className="h-full w-full object-cover" />
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-[#121218] via-[#121218]/25 to-transparent" />
              <div className="absolute inset-x-4 bottom-4 flex items-end gap-4">
                <div className="w-[86px] shrink-0 overflow-hidden rounded-xl border border-white/15 shadow-2xl sm:w-[108px]"><MoviePoster movie={surprise} /></div>
                <div className="min-w-0 pb-1">
                  <h3 className="font-display text-balance text-[1.8rem] font-medium leading-none tracking-[-0.025em] text-cream sm:text-[2.2rem]">{surprise.title}</h3>
                  <p className="mt-2 text-[12px] font-semibold text-cream/75">{surprise.year} · {formatRuntime(surprise.runtime) || 'Feature'} · {surprise.genres.slice(0, 3).join(' / ')}</p>
                </div>
              </div>
            </div>
            <p className="text-[13.5px] leading-relaxed text-cream/80">{surprise.overview}</p>
            {surpriseFit && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="badge badge-brand"><Sparkles size={11} /> Predicted fit {percentage(surpriseFit.tasteA)}{partner ? ` · ${profile?.displayName.split(' ')[0]} ${percentage(surpriseFit.tasteA)} / ${partner.displayName.split(' ')[0]} ${percentage(surpriseFit.tasteB)}` : ''}</span>
                {surpriseFit.topSharedFeatures.slice(0, 2).map((f) => <span key={f} className="badge badge-plum">{f}</span>)}
              </div>
            )}
            <div className="mt-5 flex flex-wrap gap-2.5">
              <button type="button" onClick={() => { const m = surprise; setSurprise(null); navigate(`/movie/${m.id}`); }} className="btn btn-primary">View details</button>
              <button type="button" onClick={() => void saveSurprise()} disabled={saving} className="btn btn-secondary">{saving ? <Spinner className="h-4 w-4" /> : null} Save to my watchlist</button>
              <button type="button" onClick={handleSurprise} disabled={spinning} className="btn btn-ghost"><Shuffle size={15} /> Another one</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

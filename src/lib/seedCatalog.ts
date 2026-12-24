import type { Movie } from '../types';
import { addDemoFreeProvider } from './services';

interface CatalogFile {
  generatedAt: string;
  attribution: string;
  movies: Movie[];
}

interface ShowCatalogFile {
  generatedAt: string;
  attribution: string;
  shows: Movie[];
}

let catalog: CatalogFile | null = null;
let shows: Movie[] = [];
let catalogPromise: Promise<CatalogFile> | null = null;
let movieMap: Record<string, Movie> | null = null;

export const seedCatalogAttribution = 'Movie metadata and images from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.';
export const seedShowAttribution = 'Show metadata and images from TVMaze.';

/** Loads the bundled demo fallback catalog (movies and shows) in its own chunk. Call before using the synchronous getters. */
export async function loadSeedCatalog(): Promise<CatalogFile> {
  if (catalog) return catalog;
  if (!catalogPromise) {
    catalogPromise = Promise.all([
      import('../data/catalog.json'),
      import('../data/shows.json'),
    ])
      .then(([movieMod, showMod]) => {
        const movieFile = (movieMod.default ?? movieMod) as unknown as CatalogFile;
        const showFile = (showMod.default ?? showMod) as unknown as ShowCatalogFile;
        catalog = { ...movieFile, movies: (movieFile.movies || []).map((movie) => addDemoFreeProvider(movie, movie.id)) };
        shows = (showFile.shows || []).map((movie) => addDemoFreeProvider(movie, movie.id));
        movieMap = null;
        return catalog;
      })
      .catch((error) => {
        catalogPromise = null;
        throw error;
      });
  }
  return catalogPromise;
}

export function isSeedCatalogLoaded(): boolean {
  return Boolean(catalog);
}

/** Bundled films only. */
export function getSeedMovies(): Movie[] {
  return catalog?.movies ?? [];
}

/** Bundled shows and anime only. */
export function getSeedShows(): Movie[] {
  return shows;
}

/** Bundled films and shows together. */
export function getSeedItems(): Movie[] {
  return [...getSeedMovies(), ...shows];
}

/** Lookup map for every bundled title, films and shows. */
export function getSeedMovieMap(): Record<string, Movie> {
  if (!catalog) return {};
  if (!movieMap) movieMap = Object.fromEntries(getSeedItems().map((movie) => [movie.id, movie]));
  return movieMap;
}

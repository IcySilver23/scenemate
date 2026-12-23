import type { Movie } from '../types';

interface CatalogFile {
  generatedAt: string;
  attribution: string;
  movies: Movie[];
}

let catalog: CatalogFile | null = null;
let catalogPromise: Promise<CatalogFile> | null = null;
let movieMap: Record<string, Movie> | null = null;

export const seedCatalogAttribution = 'Movie metadata and images from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.';

/** Loads the bundled demo fallback catalog in its own chunk. Call before using the synchronous getters. */
export async function loadSeedCatalog(): Promise<CatalogFile> {
  if (catalog) return catalog;
  if (!catalogPromise) {
    catalogPromise = import('../data/catalog.json')
      .then((mod) => {
        catalog = (mod.default ?? mod) as unknown as CatalogFile;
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

export function getSeedMovies(): Movie[] {
  return catalog?.movies ?? [];
}

export function getSeedMovieMap(): Record<string, Movie> {
  if (!catalog) return {};
  if (!movieMap) movieMap = Object.fromEntries(catalog.movies.map((movie) => [movie.id, movie]));
  return movieMap;
}

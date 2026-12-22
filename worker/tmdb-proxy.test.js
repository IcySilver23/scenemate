import { describe, expect, it } from 'vitest';
import { isAllowedTmdbPath } from './tmdb-proxy.js';

describe('TMDB proxy allowlist', () => {
  it('allows the new collection, person, similar/recommended and external-ID routes', () => {
    const paths = [
      'collection/603',
      'person/6384',
      'person/6384/movie_credits',
      'person/6384/combined_credits',
      'person/6384/external_ids',
      'movie/603/similar',
      'movie/603/recommendations',
      'movie/603/external_ids',
      'find/tt0133093',
    ];
    for (const path of paths) expect(isAllowedTmdbPath(path)).toBe(true);
  });

  it('still allows existing routes and rejects unrelated or malformed paths', () => {
    for (const path of ['configuration', 'movie/603', 'movie/603/watch/providers', 'search/movie']) {
      expect(isAllowedTmdbPath(path)).toBe(true);
    }
    for (const path of ['movie/603/credits', 'person/6384/tv_credits', 'collection/abc', 'find/', 'movie/603/images', 'account']) {
      expect(isAllowedTmdbPath(path)).toBe(false);
    }
  });
});

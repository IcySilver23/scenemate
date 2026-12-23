import { describe, expect, it, vi } from 'vitest';
import { createImportSearcher } from './importSearch';
import { MovieServiceError } from './movieService';
import type { Movie } from '../types';

const movie = { id: 'tmdb-1', title: 'Interstellar', year: 2014 } as Movie;

describe('Letterboxd import search pacing and retries', () => {
  it('retries a rate-limited search after Retry-After and then succeeds', async () => {
    const waits: number[] = [];
    const onRetry = vi.fn();
    const search = vi.fn()
      .mockRejectedValueOnce(new MovieServiceError('The movie service is busy right now.', 'busy', { status: 429, retryAfterSeconds: 2 }))
      .mockResolvedValueOnce([movie]);
    const searcher = createImportSearcher({
      search,
      spacingMs: 0,
      sleep: async (ms) => { waits.push(ms); },
      onRetry,
    });

    await expect(searcher('Interstellar', 2014)).resolves.toEqual([movie]);
    expect(search).toHaveBeenCalledTimes(2);
    expect(waits).toEqual([2200]);
    expect(onRetry).toHaveBeenCalledWith(expect.objectContaining({ attempt: 1, waitMs: 2200 }));
  });

  it('does not retry a non-transient error', async () => {
    const search = vi.fn().mockRejectedValue(new MovieServiceError('Not configured.', 'invalid', { status: 401 }));
    const searcher = createImportSearcher({ search, spacingMs: 0, sleep: async () => {} });
    await expect(searcher('Interstellar')).rejects.toThrow('Not configured.');
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('stops after the last attempt and throws the error', async () => {
    const search = vi.fn().mockRejectedValue(new MovieServiceError('Busy.', 'busy', { status: 429, retryAfterSeconds: 1 }));
    const searcher = createImportSearcher({ search, spacingMs: 0, maxAttempts: 3, sleep: async () => {} });
    await expect(searcher('Interstellar')).rejects.toThrow('Busy.');
    expect(search).toHaveBeenCalledTimes(3);
  });

  it('spaces concurrent requests on one shared schedule', async () => {
    let clock = 1000;
    const sleeps: number[] = [];
    const search = vi.fn(async (query: string) => { void query; return [movie]; });
    const searcher = createImportSearcher({
      search,
      spacingMs: 100,
      now: () => clock,
      sleep: async (ms) => { sleeps.push(ms); clock += ms; },
    });
    await Promise.all([searcher('One'), searcher('Two'), searcher('Three')]);
    expect(search.mock.calls.map((call) => call[0])).toEqual(['One', 'Two', 'Three']);
    expect(sleeps).toEqual([100, 100]);
  });
});

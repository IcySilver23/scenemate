import type { Movie } from '../types';
import { MovieServiceError } from './movieService';

/** Spacing between search requests during an import. Keeps a large import under the Worker limit. */
export const IMPORT_SEARCH_SPACING_MS = 115;
export const IMPORT_SEARCH_MAX_ATTEMPTS = 4;

export interface ImportSearcherOptions {
  search: (query: string, year?: number) => Promise<Movie[]>;
  spacingMs?: number;
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  onRetry?: (info: { attempt: number; waitMs: number; message: string }) => void;
}

/** True for movie service errors that can succeed after a short wait. */
export function isImportRetryable(error: unknown): boolean {
  return error instanceof MovieServiceError && ['busy', 'unavailable', 'timeout', 'offline'].includes(error.kind);
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Wraps a film search with request pacing and retries for rate limits or short outages.
 * Calls share one schedule, so concurrent import workers stay in order.
 */
export function createImportSearcher(options: ImportSearcherOptions) {
  const spacingMs = options.spacingMs ?? IMPORT_SEARCH_SPACING_MS;
  const maxAttempts = options.maxAttempts ?? IMPORT_SEARCH_MAX_ATTEMPTS;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  let nextSlot = 0;

  async function pace(): Promise<void> {
    const current = now();
    const start = Math.max(current, nextSlot);
    nextSlot = start + spacingMs;
    const wait = start - current;
    if (wait > 0) await sleep(wait);
  }

  async function searchWithRetry(query: string, year?: number): Promise<Movie[]> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      await pace();
      try {
        return await options.search(query, year);
      } catch (error) {
        lastError = error;
        if (!isImportRetryable(error) || attempt >= maxAttempts) throw error;
        const retryAfter = error instanceof MovieServiceError ? error.retryAfterSeconds : undefined;
        const waitMs = Math.min(125_000, Math.max(1_200, (retryAfter ?? 5) * 1000 + 200));
        const message = error instanceof Error ? error.message : 'The movie service is busy.';
        options.onRetry?.({ attempt, waitMs, message });
        await sleep(waitMs);
      }
    }
    throw lastError;
  }

  return searchWithRetry;
}

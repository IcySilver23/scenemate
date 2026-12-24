import { describe, expect, it } from 'vitest';
import { emptyTaste } from './constants';
import {
  applySwipeToTaste, deleteReviewInTaste, rateMovieInTaste, revertSwipeFromTaste, saveReviewInTaste, setInProgressInTaste, toggleDislikeInTaste, toggleFavoriteInTaste, toggleUpcomingWatchlistInTaste, toggleWatchlistInTaste,
} from './preferences';
import type { SwipeRecord } from '../types';

const at = 1700000000000;
const base = emptyTaste();

describe('preference updates from swipes', () => {
  it('saves to the watchlist and logs swipe history without mutating the input', () => {
    const swipe: SwipeRecord = { movieId: 'm1', userId: 'u1', decision: 'save', at, sessionId: 's1' };
    const next = applySwipeToTaste(base, swipe);
    expect(next.watchlist).toEqual(['m1']);
    expect(next.swipeHistory).toHaveLength(1);
    expect(base.watchlist).toEqual([]);
    expect(base.swipeHistory).toEqual([]);
  });

  it('records permanent dislikes and removes them from the watchlist', () => {
    const saved = applySwipeToTaste(base, { movieId: 'm1', userId: 'u1', decision: 'save', at });
    const nevered = applySwipeToTaste(saved, { movieId: 'm1', userId: 'u1', decision: 'never', at: at + 1 });
    expect(nevered.dislikedMovies).toContain('m1');
    expect(nevered.watchlist).not.toContain('m1');
  });

  it('marks watched films, moves them out of the watchlist and treats "pass: seen" as watched', () => {
    const saved = applySwipeToTaste(base, { movieId: 'm1', userId: 'u1', decision: 'save', at });
    const watched = applySwipeToTaste(saved, { movieId: 'm1', userId: 'u1', decision: 'watched', at: at + 1 });
    expect(watched.watched).toContain('m1');
    expect(watched.watchlist).not.toContain('m1');

    const seenPass = applySwipeToTaste(base, { movieId: 'm2', userId: 'u1', decision: 'pass', reason: 'seen', at });
    expect(seenPass.watched).toContain('m2');
    const moodPass = applySwipeToTaste(base, { movieId: 'm3', userId: 'u1', decision: 'pass', reason: 'wrong_mood', scope: 'session', at });
    expect(moodPass.watched).not.toContain('m3');
    expect(moodPass.dislikedMovies).not.toContain('m3');
  });

  it('undoes a swipe decision and its side effects', () => {
    const neverSwipe: SwipeRecord = { movieId: 'm1', userId: 'u1', decision: 'never', at, sessionId: 's1' };
    const afterNever = applySwipeToTaste(base, neverSwipe);
    const undone = revertSwipeFromTaste(afterNever, neverSwipe);
    expect(undone.dislikedMovies).not.toContain('m1');
    expect(undone.swipeHistory).toHaveLength(0);

    const saveSwipe: SwipeRecord = { movieId: 'm2', userId: 'u1', decision: 'save', at: at + 1, sessionId: 's1' };
    const afterSave = applySwipeToTaste(base, saveSwipe);
    const withPriority = { ...afterSave, priorityWatchlist: ['m2', 'm9'] };
    const undoneSave = revertSwipeFromTaste(withPriority, saveSwipe);
    expect(undoneSave.watchlist).not.toContain('m2');
    expect(undoneSave.priorityWatchlist).toEqual(['m9']);

    const watchedSwipe: SwipeRecord = { movieId: 'm3', userId: 'u1', decision: 'watched', at: at + 2, sessionId: 's1' };
    const afterWatched = applySwipeToTaste(base, watchedSwipe);
    expect(revertSwipeFromTaste(afterWatched, watchedSwipe).watched).not.toContain('m3');
  });

  it('keeps a dislike when another swipe for the same film still stands', () => {
    const neverSwipe: SwipeRecord = { movieId: 'm1', userId: 'u1', decision: 'never', at };
    const passSwipe: SwipeRecord = { movieId: 'm1', userId: 'u1', decision: 'pass', at: at + 1 };
    let taste = applySwipeToTaste(base, neverSwipe);
    taste = applySwipeToTaste(taste, passSwipe);
    // Undoing an unrelated earlier pass must not remove the still-active permanent dislike.
    const undonePass = revertSwipeFromTaste(taste, passSwipe);
    expect(undonePass.dislikedMovies).toContain('m1');
  });
});

describe('ratings and explicit list actions', () => {
  it('adds ratings to watched, removes from watchlist and maps low scores to dislikes', () => {
    const saved = toggleWatchlistInTaste(base, 'm1');
    const liked = rateMovieInTaste(saved, 'm1', 5);
    expect(liked.rated.m1).toBe(5);
    expect(liked.watched).toContain('m1');
    expect(liked.watchlist).not.toContain('m1');
    expect(liked.dislikedMovies).not.toContain('m1');

    const disliked = rateMovieInTaste(liked, 'm1', 1);
    expect(disliked.rated.m1).toBe(1);
    expect(disliked.dislikedMovies).toContain('m1');

    const changedMind = rateMovieInTaste(disliked, 'm1', 3);
    expect(changedMind.dislikedMovies).not.toContain('m1');
    expect(saved.watchlist).toEqual(['m1']);
    expect(saved.rated).toEqual({});
  });

  it('clamps ratings to the 0.5–5 range', () => {
    expect(rateMovieInTaste(base, 'm1', 9).rated.m1).toBe(5);
    expect(rateMovieInTaste(base, 'm1', 0).rated.m1).toBe(0.5);
    expect(rateMovieInTaste(base, 'm1', 3.5).rated.m1).toBe(3.5);
    expect(rateMovieInTaste(base, 'm1', 3.7).rated.m1).toBe(3.5);
  });

  it('saves, updates and deletes reviews and marks reviewed titles watched', () => {
    const first = saveReviewInTaste(base, 'm1', '  A clever, moving film.  ', '2026-01-01T00:00:00.000Z');
    expect(first.reviews?.m1).toEqual({
      text: 'A clever, moving film.',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(first.watched).toContain('m1');
    expect(base.reviews).toEqual({});

    const watched = rateMovieInTaste(first, 'm1', 4.5);
    const edited = saveReviewInTaste(watched, 'm1', 'Even better on a second watch.', '2026-02-02T00:00:00.000Z');
    expect(edited.reviews?.m1).toEqual({
      text: 'Even better on a second watch.',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-02T00:00:00.000Z',
    });
    expect(edited.rated.m1).toBe(4.5);

    const deleted = deleteReviewInTaste(edited, 'm1');
    expect(deleted.reviews).toEqual({});
    expect(deleted.watched).toContain('m1');
    expect(deleted.rated.m1).toBe(4.5);
  });

  it('toggles favorites, watchlist and dislikes consistently', () => {
    const faved = toggleFavoriteInTaste(base, 'm1');
    expect(faved.favoriteMovies).toContain('m1');
    expect(toggleFavoriteInTaste(faved, 'm1').favoriteMovies).not.toContain('m1');

    const listed = toggleWatchlistInTaste(base, 'm1');
    expect(listed.watchlist).toContain('m1');
    const withPriority = { ...listed, priorityWatchlist: ['m1', 'm2'] };
    const removed = toggleWatchlistInTaste(withPriority, 'm1');
    expect(removed.watchlist).not.toContain('m1');
    expect(removed.priorityWatchlist).toEqual(['m2']);

    const disliked = toggleDislikeInTaste(faved, 'm1');
    expect(disliked.dislikedMovies).toContain('m1');
    expect(disliked.favoriteMovies).not.toContain('m1');
    const restored = toggleDislikeInTaste(disliked, 'm1');
    expect(restored.dislikedMovies).not.toContain('m1');
  });

  it('adds and removes titles in the upcoming watchlist newest first', () => {
    const one = toggleUpcomingWatchlistInTaste(base, 'm1');
    expect(one.upcomingWatchlist).toEqual(['m1']);
    const two = toggleUpcomingWatchlistInTaste(one, 'm2');
    expect(two.upcomingWatchlist).toEqual(['m2', 'm1']);
    expect(toggleUpcomingWatchlistInTaste(two, 'm1').upcomingWatchlist).toEqual(['m2']);
    expect(base.upcomingWatchlist).toEqual([]);
  });

  it('marks shows as in progress and clears watched or watchlist state', () => {
    const saved = toggleWatchlistInTaste(base, 'show-1');
    const watching = setInProgressInTaste(saved, 'show-1', true);
    expect(watching.inProgress).toContain('show-1');
    expect(watching.watchlist).not.toContain('show-1');
    expect(watching.watched).not.toContain('show-1');

    const removed = setInProgressInTaste(watching, 'show-1', false);
    expect(removed.inProgress).not.toContain('show-1');

    const rated = rateMovieInTaste(watching, 'show-1', 4);
    expect(rated.watched).toContain('show-1');
    expect(rated.inProgress).not.toContain('show-1');
  });

  it('records in-progress as a deck swipe and removes it on undo', () => {
    const swipe: SwipeRecord = { movieId: 'show-2', userId: 'u1', decision: 'in_progress', at, sessionId: 's1' };
    const saved = applySwipeToTaste(toggleWatchlistInTaste(base, 'show-2'), swipe);
    expect(saved.inProgress).toContain('show-2');
    expect(saved.watchlist).not.toContain('show-2');
    expect(saved.swipeHistory).toHaveLength(1);

    const undone = revertSwipeFromTaste(saved, swipe);
    expect(undone.inProgress).not.toContain('show-2');
    expect(undone.swipeHistory).toHaveLength(0);

    const watched = applySwipeToTaste(saved, { movieId: 'show-2', userId: 'u1', decision: 'watched', at: at + 1, sessionId: 's2' });
    expect(watched.watched).toContain('show-2');
    expect(watched.inProgress).not.toContain('show-2');
  });
});

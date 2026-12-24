import type { SwipeRecord, TasteProfile } from '../types';

const MAX_HISTORY = 500;

/** Applies one swipe decision to the long-term taste profile without mutating the input. */
export function applySwipeToTaste(taste: TasteProfile, swipe: SwipeRecord): TasteProfile {
  const next: TasteProfile = {
    ...taste,
    watchlist: [...taste.watchlist],
    watched: [...taste.watched],
    inProgress: [...(taste.inProgress ?? [])],
    dislikedMovies: [...taste.dislikedMovies],
    favoriteMovies: [...taste.favoriteMovies],
    swipeHistory: [...taste.swipeHistory, { ...swipe }].slice(-MAX_HISTORY),
  };
  switch (swipe.decision) {
    case 'save':
      if (!next.watchlist.includes(swipe.movieId)) next.watchlist.push(swipe.movieId);
      break;
    case 'watched':
      if (!next.watched.includes(swipe.movieId)) next.watched.push(swipe.movieId);
      next.watchlist = next.watchlist.filter((id) => id !== swipe.movieId);
      next.priorityWatchlist = (next.priorityWatchlist ?? []).filter((id) => id !== swipe.movieId);
      next.inProgress = next.inProgress.filter((id) => id !== swipe.movieId);
      break;
    case 'in_progress':
      if (!next.inProgress.includes(swipe.movieId)) next.inProgress.push(swipe.movieId);
      next.watchlist = next.watchlist.filter((id) => id !== swipe.movieId);
      next.priorityWatchlist = (next.priorityWatchlist ?? []).filter((id) => id !== swipe.movieId);
      next.watched = next.watched.filter((id) => id !== swipe.movieId);
      break;
    case 'never':
      if (!next.dislikedMovies.includes(swipe.movieId)) next.dislikedMovies.push(swipe.movieId);
      next.watchlist = next.watchlist.filter((id) => id !== swipe.movieId);
      next.priorityWatchlist = (next.priorityWatchlist ?? []).filter((id) => id !== swipe.movieId);
      break;
    case 'pass':
      if (swipe.reason === 'seen') {
        if (!next.watched.includes(swipe.movieId)) next.watched.push(swipe.movieId);
        next.inProgress = next.inProgress.filter((id) => id !== swipe.movieId);
      }
      break;
    case 'super':
      // A super like is a strong interest signal. Keep the watchlist tidy without marking it watched.
      break;
    default:
      break;
  }
  return next;
}

/** Reverts the most recent matching swipe from the taste profile when the user taps Undo. */
export function revertSwipeFromTaste(taste: TasteProfile, swipe: SwipeRecord): TasteProfile {
  const history = [...taste.swipeHistory];
  let index = -1;
  for (let i = history.length - 1; i >= 0; i--) {
    const h = history[i];
    if (h.movieId !== swipe.movieId) continue;
    if (swipe.sessionId && h.sessionId === swipe.sessionId && (!swipe.userId || h.userId === swipe.userId)) { index = i; break; }
    if (!swipe.sessionId && h.decision === swipe.decision && h.at === swipe.at) { index = i; break; }
  }
  if (index >= 0) history.splice(index, 1);
  const next: TasteProfile = {
    ...taste,
    swipeHistory: history,
    watchlist: [...taste.watchlist],
    watched: [...taste.watched],
    inProgress: [...(taste.inProgress ?? [])],
    dislikedMovies: [...taste.dislikedMovies],
    priorityWatchlist: [...(taste.priorityWatchlist ?? [])],
  };
  const stillHas = (decision: SwipeRecord['decision']) => history.some((h) => h.movieId === swipe.movieId && h.decision === decision);
  if (swipe.decision === 'in_progress' && !stillHas('in_progress')) next.inProgress = next.inProgress.filter((id) => id !== swipe.movieId);
  if (swipe.decision === 'never' && !stillHas('never')) next.dislikedMovies = next.dislikedMovies.filter((id) => id !== swipe.movieId);
  if (swipe.decision === 'watched' && !stillHas('watched')) next.watched = next.watched.filter((id) => id !== swipe.movieId);
  if (swipe.decision === 'pass' && swipe.reason === 'seen' && !history.some((h) => h.movieId === swipe.movieId && h.decision === 'pass' && h.reason === 'seen')) {
    next.watched = next.watched.filter((id) => id !== swipe.movieId);
  }
  if (swipe.decision === 'save' && !stillHas('save')) {
    next.watchlist = next.watchlist.filter((id) => id !== swipe.movieId);
    next.priorityWatchlist = (next.priorityWatchlist ?? []).filter((id) => id !== swipe.movieId);
  }
  return next;
}

export function rateMovieInTaste(taste: TasteProfile, movieId: string, rating: number): TasteProfile {
  const next: TasteProfile = {
    ...taste,
    rated: { ...taste.rated, [movieId]: Math.round(Math.max(0.5, Math.min(5, rating)) * 2) / 2 },
    inProgress: (taste.inProgress ?? []).filter((id) => id !== movieId),
  };
  if (!next.watched.includes(movieId)) next.watched = [...next.watched, movieId];
  if (rating >= 4.5 && taste.favoriteMovies.includes(movieId)) {
    // Keep favorites as they are; favorites are an explicit choice.
  }
  if (rating <= 2 && !next.dislikedMovies.includes(movieId)) next.dislikedMovies = [...next.dislikedMovies, movieId];
  if (rating >= 3) next.dislikedMovies = next.dislikedMovies.filter((id) => id !== movieId);
  next.watchlist = next.watchlist.filter((id) => id !== movieId);
  next.priorityWatchlist = (next.priorityWatchlist ?? []).filter((id) => id !== movieId);
  return next;
}

export const MAX_REVIEW_LENGTH = 5000;

/** Adds or updates a review. Posting a review also marks the title as watched. */
export function saveReviewInTaste(taste: TasteProfile, movieId: string, text: string, now = new Date().toISOString()): TasteProfile {
  const clean = text.trim().slice(0, MAX_REVIEW_LENGTH);
  if (!clean) return deleteReviewInTaste(taste, movieId);
  const reviews = { ...(taste.reviews ?? {}) };
  const existing = reviews[movieId];
  reviews[movieId] = {
    text: clean,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  return {
    ...taste,
    reviews,
    watched: taste.watched.includes(movieId) ? taste.watched : [...taste.watched, movieId],
    inProgress: (taste.inProgress ?? []).filter((id) => id !== movieId),
    watchlist: taste.watchlist.filter((id) => id !== movieId),
    priorityWatchlist: (taste.priorityWatchlist ?? []).filter((id) => id !== movieId),
  };
}

/** Removes a review without changing the rating or watched status. */
export function deleteReviewInTaste(taste: TasteProfile, movieId: string): TasteProfile {
  if (!taste.reviews?.[movieId]) return taste;
  const reviews = { ...taste.reviews };
  delete reviews[movieId];
  return { ...taste, reviews };
}

export function toggleFavoriteInTaste(taste: TasteProfile, movieId: string): TasteProfile {
  const isFavorite = taste.favoriteMovies.includes(movieId);
  return {
    ...taste,
    favoriteMovies: isFavorite ? taste.favoriteMovies.filter((id) => id !== movieId) : [...taste.favoriteMovies, movieId],
    dislikedMovies: isFavorite ? taste.dislikedMovies : taste.dislikedMovies.filter((id) => id !== movieId),
  };
}

export function toggleWatchlistInTaste(taste: TasteProfile, movieId: string): TasteProfile {
  const inList = taste.watchlist.includes(movieId);
  return {
    ...taste,
    watchlist: inList ? taste.watchlist.filter((id) => id !== movieId) : [...taste.watchlist, movieId],
    priorityWatchlist: inList ? (taste.priorityWatchlist ?? []).filter((id) => id !== movieId) : (taste.priorityWatchlist ?? []),
  };
}

export function toggleUpcomingWatchlistInTaste(taste: TasteProfile, movieId: string): TasteProfile {
  const current = taste.upcomingWatchlist ?? [];
  return {
    ...taste,
    upcomingWatchlist: current.includes(movieId) ? current.filter((id) => id !== movieId) : [movieId, ...current],
  };
}

export function toggleDislikeInTaste(taste: TasteProfile, movieId: string): TasteProfile {
  const disliked = taste.dislikedMovies.includes(movieId);
  return {
    ...taste,
    dislikedMovies: disliked ? taste.dislikedMovies.filter((id) => id !== movieId) : [...taste.dislikedMovies, movieId],
    favoriteMovies: disliked ? taste.favoriteMovies : taste.favoriteMovies.filter((id) => id !== movieId),
    watchlist: disliked ? taste.watchlist : taste.watchlist.filter((id) => id !== movieId),
    priorityWatchlist: disliked ? taste.priorityWatchlist : (taste.priorityWatchlist ?? []).filter((id) => id !== movieId),
  };
}

export function setInProgressInTaste(taste: TasteProfile, movieId: string, inProgress = true): TasteProfile {
  const current = taste.inProgress ?? [];
  if (!inProgress) return { ...taste, inProgress: current.filter((id) => id !== movieId) };
  return {
    ...taste,
    inProgress: current.includes(movieId) ? current : [...current, movieId],
    watchlist: taste.watchlist.filter((id) => id !== movieId),
    priorityWatchlist: (taste.priorityWatchlist ?? []).filter((id) => id !== movieId),
    watched: taste.watched.filter((id) => id !== movieId),
  };
}

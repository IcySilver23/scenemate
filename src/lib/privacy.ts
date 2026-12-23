const APP_PREFIX = 'scenemate.';
const MOVIE_CACHE_PREFIX = 'scenemate.moviecache.v3.';

function defaultLocalStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function defaultSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

function removeMatchingKeys(storage: Storage | null, predicate: (key: string) => boolean): void {
  if (!storage) return;
  const keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && predicate(key)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Storage may be blocked. Nothing else can be removed.
  }
}

/** Removes personal data kept on this device for one signed-in user. */
export function clearLocalUserData(
  userId: string,
  local: Storage | null = defaultLocalStorage(),
  session: Storage | null = defaultSessionStorage(),
): void {
  if (!userId) return;
  const exactKeys = new Set([
    `scenemate.offline.v1.${userId}`,
    `scenemate.offline.swipes.v1.${userId}`,
    `scenemate.notify.v1.${userId}`,
    `scenemate.letterboxd.undo.v1.${userId}`,
    'scenemate.errors.v1',
  ]);
  const servicesPrefix = `scenemate.myservices.v1.${userId}.`;
  removeMatchingKeys(local, (key) => exactKeys.has(key) || key.startsWith(servicesPrefix));
  // Tab-only state such as same-device turn, reveal intro, redirect and offline wipe markers.
  removeMatchingKeys(session, (key) => key.startsWith(APP_PREFIX));
}

/** Removes every SceneMate key from this browser, including local demo accounts and data. */
export function clearAllLocalAppData(
  local: Storage | null = defaultLocalStorage(),
  session: Storage | null = defaultSessionStorage(),
): void {
  removeMatchingKeys(local, (key) => key.startsWith(APP_PREFIX));
  removeMatchingKeys(session, (key) => key.startsWith(APP_PREFIX));
}

/** Removes cached movie details from browser storage. The cache only holds public movie metadata. */
export function clearMovieCache(local: Storage | null = defaultLocalStorage()): void {
  removeMatchingKeys(local, (key) => key.startsWith(MOVIE_CACHE_PREFIX));
}

/** Removes cached movie details and cached TMDB posters/backdrops. App shell precache stays for offline use. */
export async function clearCachedMovieData(): Promise<void> {
  clearMovieCache();
  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name === 'tmdb-images-v1').map((name) => caches.delete(name)));
    }
  } catch {
    // Cache Storage may be blocked or unavailable.
  }
}

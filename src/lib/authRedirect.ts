export const REDIRECT_KEY = 'scenemate.redirect';

/** Only allow in-app paths, never full URLs or protocol-relative links. */
export function safeRedirectPath(value: string | null | undefined): string | null {
  if (!value) return null;
  const path = value.trim();
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  if (path.includes('\\') || /[\r\n\t]/.test(path)) return null;
  return path;
}

export function inviteDestinationLabel(path: string | null | undefined): string | null {
  const safe = safeRedirectPath(path);
  if (!safe) return null;
  if (safe.startsWith('/night/')) return 'Continue to your movie night room';
  if (safe.startsWith('/couple')) return 'Continue to your partner invite';
  return 'Continue where you left off';
}

export function rememberRedirect(path: string | null | undefined): void {
  const safe = safeRedirectPath(path);
  if (!safe) return;
  try { sessionStorage.setItem(REDIRECT_KEY, safe); } catch { /* private mode */ }
}

export function peekRedirect(): string | null {
  try {
    return safeRedirectPath(sessionStorage.getItem(REDIRECT_KEY));
  } catch {
    return null;
  }
}

export function takeRedirect(): string | null {
  const target = peekRedirect();
  try { sessionStorage.removeItem(REDIRECT_KEY); } catch { /* private mode */ }
  return target;
}

export function clearRedirect(): void {
  try { sessionStorage.removeItem(REDIRECT_KEY); } catch { /* private mode */ }
}

export function captureNextParam(search: string): string | null {
  const next = safeRedirectPath(new URLSearchParams(search).get('next'));
  if (next) rememberRedirect(next);
  return next;
}

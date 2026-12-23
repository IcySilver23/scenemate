const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const supabaseUrl = url;
export const supabaseAnonKey = anonKey;
export const isCloudConfigured = Boolean(url && anonKey && /^https?:\/\//.test(url));

/** True when the browser may hold a cloud session or an auth callback is in the URL. */
export function hasCloudSessionHint(): boolean {
  if (typeof window === 'undefined') return false;
  if (/[?&#](access_token|refresh_token|code|error_description)=/.test(window.location.href)) return true;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('sb-') && key.includes('-auth-token')) return true;
    }
  } catch {
    // Storage can be blocked in private or embedded contexts.
  }
  return false;
}

import { afterEach } from 'vitest';

afterEach(() => {
  try { localStorage.clear(); } catch { /* jsdom may not expose storage */ }
  try { sessionStorage.clear(); } catch { /* ignore */ }
});

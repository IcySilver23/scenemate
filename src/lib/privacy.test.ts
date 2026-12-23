import { describe, expect, it } from 'vitest';
import { clearAllLocalAppData, clearLocalUserData, clearMovieCache } from './privacy';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.has(key) ? (this.data.get(key) as string) : null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, value); }
}

describe('privacy storage helpers', () => {
  it('clears only the signed-in user data from this browser', () => {
    const local = new MemoryStorage();
    const session = new MemoryStorage();
    local.setItem('scenemate.offline.v1.user-1', 'snapshot');
    local.setItem('scenemate.offline.swipes.v1.user-1', 'swipes');
    local.setItem('scenemate.notify.v1.user-1', '1');
    local.setItem('scenemate.letterboxd.undo.v1.user-1', 'undo');
    local.setItem('scenemate.myservices.v1.user-1.US', '["Netflix"]');
    local.setItem('scenemate.myservices.v1.user-1.GB', '["BBC"]');
    local.setItem('scenemate.errors.v1', '[{"message":"old"}]');
    local.setItem('scenemate.offline.v1.user-2', 'other snapshot');
    local.setItem('scenemate.demo.db.v1', 'demo db');
    local.setItem('sb-project-auth-token', 'auth session');
    local.setItem('unrelated', 'keep');
    session.setItem('scenemate.intro.session-1.user-1', '1');
    session.setItem('scenemate.redirect', '/couple');
    session.setItem('other', 'keep');

    clearLocalUserData('user-1', local, session);

    expect(local.getItem('scenemate.offline.v1.user-1')).toBeNull();
    expect(local.getItem('scenemate.offline.swipes.v1.user-1')).toBeNull();
    expect(local.getItem('scenemate.notify.v1.user-1')).toBeNull();
    expect(local.getItem('scenemate.letterboxd.undo.v1.user-1')).toBeNull();
    expect(local.getItem('scenemate.myservices.v1.user-1.US')).toBeNull();
    expect(local.getItem('scenemate.myservices.v1.user-1.GB')).toBeNull();
    expect(local.getItem('scenemate.errors.v1')).toBeNull();
    expect(local.getItem('scenemate.offline.v1.user-2')).toBe('other snapshot');
    expect(local.getItem('scenemate.demo.db.v1')).toBe('demo db');
    expect(local.getItem('sb-project-auth-token')).toBe('auth session');
    expect(local.getItem('unrelated')).toBe('keep');
    expect(session.getItem('scenemate.intro.session-1.user-1')).toBeNull();
    expect(session.getItem('scenemate.redirect')).toBeNull();
    expect(session.getItem('other')).toBe('keep');
  });

  it('clears all SceneMate data while leaving other origins keys and auth storage alone', () => {
    const local = new MemoryStorage();
    const session = new MemoryStorage();
    local.setItem('scenemate.demo.db.v1', 'demo db');
    local.setItem('scenemate.demo.session.v1', 'demo-user-alex');
    local.setItem('scenemate.moviecache.v3.movie:603:US', 'cached movie');
    local.setItem('scenemate.errors.v1', '[{"message":"old"}]');
    local.setItem('sb-project-auth-token', 'auth session');
    local.setItem('another-app', 'keep');
    session.setItem('scenemate.redirect', '/night/1/lobby');
    session.setItem('keep', 'yes');

    clearAllLocalAppData(local, session);

    expect(local.getItem('scenemate.demo.db.v1')).toBeNull();
    expect(local.getItem('scenemate.demo.session.v1')).toBeNull();
    expect(local.getItem('scenemate.moviecache.v3.movie:603:US')).toBeNull();
    expect(local.getItem('scenemate.errors.v1')).toBeNull();
    expect(local.getItem('sb-project-auth-token')).toBe('auth session');
    expect(local.getItem('another-app')).toBe('keep');
    expect(session.getItem('scenemate.redirect')).toBeNull();
    expect(session.getItem('keep')).toBe('yes');
  });

  it('clears only cached movie entries', () => {
    const local = new MemoryStorage();
    local.setItem('scenemate.moviecache.v3.movie:603:US', 'cached movie');
    local.setItem('scenemate.moviecache.v3.configuration', 'cached config');
    local.setItem('scenemate.offline.v1.user-1', 'snapshot');
    local.setItem('scenemate.demo.db.v1', 'demo db');

    clearMovieCache(local);

    expect(local.getItem('scenemate.moviecache.v3.movie:603:US')).toBeNull();
    expect(local.getItem('scenemate.moviecache.v3.configuration')).toBeNull();
    expect(local.getItem('scenemate.offline.v1.user-1')).toBe('snapshot');
    expect(local.getItem('scenemate.demo.db.v1')).toBe('demo db');
  });
});

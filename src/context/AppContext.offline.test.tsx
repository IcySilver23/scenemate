// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultFilters, normalizeTaste } from '../lib/constants';
import { readOfflineSwipes } from '../lib/offlineQueue';
import type { AuthUser, MovieSession, SwipeRecord, UserProfile } from '../types';

const mocks = vi.hoisted(() => ({ createSupabaseBackend: vi.fn() }));

vi.mock('../lib/cloudConfig', () => ({ isCloudConfigured: true }));
vi.mock('../lib/supabaseBackend', () => ({ createSupabaseBackend: mocks.createSupabaseBackend }));
vi.mock('../lib/movieService', () => ({
  detectMovieSource: vi.fn(async () => 'demo'),
  loadSeedCatalog: vi.fn(async () => undefined),
  getSeedMovieMap: vi.fn(() => ({})),
}));

const { AppProvider, useApp } = await import('./AppContext');

const now = new Date().toISOString();
const user = { id: 'user-1', email: 'alex@example.com' } as AuthUser;
const baseSession: MovieSession = {
  id: 'session-1', code: 'SYNC01', hostId: 'user-1', memberIds: ['user-1', 'user-2'], mode: 'couple', status: 'swiping',
  filters: defaultFilters(), participants: {}, swipes: [], confirmations: [], createdAt: now, updatedAt: now,
};

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, value });
}

function makeBackend() {
  let profile = {
    id: user.id, email: user.email, displayName: 'Alex', region: 'US', timezone: 'UTC',
    taste: normalizeTaste({}), onboardingComplete: true, createdAt: now,
  } as unknown as UserProfile;
  let session: MovieSession = { ...baseSession, swipes: [] };
  const backend = {
    mode: 'cloud' as const,
    init: vi.fn(async () => user),
    onAuthChange: vi.fn(() => () => undefined),
    onPasswordRecovery: vi.fn(() => () => undefined),
    getProfile: vi.fn(async (id: string) => (id === user.id ? profile : { ...profile, id, displayName: 'Sam' })),
    getCoupleForUser: vi.fn(async () => null),
    listSessions: vi.fn(async () => [session]),
    getSession: vi.fn(async (id: string) => (id === session.id ? session : null)),
    addSwipe: vi.fn(async (id: string, swipe: SwipeRecord & { userId: string }) => {
      if (id !== session.id) return null;
      session = { ...session, swipes: [...session.swipes, swipe] };
      return session;
    }),
    updateProfile: vi.fn(async (_id: string, patch: { taste?: UserProfile['taste'] }) => {
      if (patch.taste) profile = { ...profile, taste: patch.taste };
      return profile;
    }),
    subscribeSession: vi.fn(() => () => undefined),
    subscribeUser: vi.fn(() => () => undefined),
  };
  return backend;
}

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLDivElement | null = null;

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  setOnline(true);
  document.body.innerHTML = '';
});

describe('AppContext offline swipe reconnect', () => {
  it('queues an own cloud swipe offline and flushes it with taste on reconnect', async () => {
    const backend = makeBackend();
    mocks.createSupabaseBackend.mockReturnValue(backend);
    const holder: { api: ReturnType<typeof useApp> | null } = { api: null };
    function Probe() {
      holder.api = useApp();
      return null;
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(<AppProvider><Probe /></AppProvider>);
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(holder.api).not.toBeNull();
    expect(holder.api?.booting).toBe(false);
    expect(holder.api?.profile?.id).toBe('user-1');

    setOnline(false);
    window.dispatchEvent(new Event('offline'));
    await act(async () => {
      await holder.api!.submitSwipe('session-1', { movieId: 'movie-a', decision: 'like', at: 1000 });
    });

    expect(backend.addSwipe).not.toHaveBeenCalled();
    expect(readOfflineSwipes('user-1')).toHaveLength(1);
    expect(holder.api?.sessions[0]?.swipes[0]?.movieId).toBe('movie-a');
    expect(holder.api?.profile?.taste.swipeHistory).toEqual(expect.arrayContaining([expect.objectContaining({ movieId: 'movie-a', decision: 'like' })]));

    setOnline(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(backend.addSwipe).toHaveBeenCalledTimes(1);
    expect(backend.addSwipe.mock.calls[0][1]).toMatchObject({ movieId: 'movie-a', userId: 'user-1', at: 1000 });
    expect(backend.updateProfile).toHaveBeenCalledWith('user-1', {
      taste: expect.objectContaining({ swipeHistory: expect.arrayContaining([expect.objectContaining({ movieId: 'movie-a' })]) }),
    });
    expect(readOfflineSwipes('user-1')).toHaveLength(0);
    expect(holder.api?.notifications.some((n) => n.message === '1 offline swipe synced.')).toBe(true);
  });
});

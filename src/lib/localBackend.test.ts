import { describe, expect, it, vi } from 'vitest';
import { createLocalBackend } from './localBackend';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from './demoSeed';
import { defaultFilters } from './constants';
import { loadSeedCatalog } from './seedCatalog';
import type { MovieSession } from '../types';

await loadSeedCatalog();

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.has(key) ? (this.data.get(key) as string) : null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, String(value)); }
}

function makeSession(overrides: Partial<MovieSession>): MovieSession {
  const now = new Date().toISOString();
  return {
    id: 'session-sync-1',
    code: 'SYNC23',
    hostId: 'host',
    memberIds: [],
    coupleId: null,
    mode: 'couple',
    status: 'lobby',
    filters: { ...defaultFilters(), allowRewatches: false },
    participants: {},
    swipes: [],
    confirmations: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('local demo backend', () => {
  it('signs in seeded demo accounts and exposes the demo couple', async () => {
    const backend = createLocalBackend(new MemoryStorage());
    const user = await backend.signIn(DEMO_ACCOUNTS.alex.email, DEMO_PASSWORD);
    expect(user.id).toBe(DEMO_ACCOUNTS.alex.id);
    const couple = await backend.getCoupleForUser(user.id);
    expect(couple?.memberIds).toContain(DEMO_ACCOUNTS.sam.id);
    await expect(backend.signIn(DEMO_ACCOUNTS.alex.email, 'wrong-password')).rejects.toThrow(/not correct/i);
  });

  it('creates accounts, invites and connects two partners, and the other tab sees the couple', async () => {
    const storage = new MemoryStorage();
    const tabA = createLocalBackend(storage);
    const tabB = createLocalBackend(storage);

    const signupA = await tabA.signUp('alex.two@example.com', 'secret-a', 'Alex Two');
    const userA = signupA.user!;
    const codeA = await tabA.createInvite(userA.id);
    expect(codeA).toMatch(/^[A-Z2-9]{6}$/);

    await tabA.signOut();
    const signupB = await tabB.signUp('sam.two@example.com', 'secret-b', 'Sam Two');
    const userB = signupB.user!;
    const codeB = await tabB.createInvite(userB.id);
    await expect(tabB.joinCoupleByCode(userB.id, codeB)).rejects.toThrow(/own invite/i);
    await expect(tabB.joinCoupleByCode(userB.id, 'ZZZZZZ')).rejects.toThrow(/not valid|expired/i);

    const couple = await tabB.joinCoupleByCode(userB.id, codeA);
    expect(couple.memberIds).toEqual([userA.id, userB.id]);

    // Tab A (which was signed out) still reads the same shared database.
    const coupleFromA = await tabA.getCoupleForUser(userA.id);
    expect(coupleFromA?.memberIds).toEqual([userA.id, userB.id]);

    // Using the same invite again must fail.
    await expect(tabB.joinCoupleByCode(userB.id, codeA)).rejects.toThrow(/already been used|already have a partner|not valid|expired/i);
    // B's unused pending couple was removed when joining.
    const bCouples = await tabB.getCoupleForUser(userB.id);
    expect(bCouples?.id).toBe(couple.id);
  });

  it('requires profile fields to be valid and keeps taste updates persistent', async () => {
    const storage = new MemoryStorage();
    const backend = createLocalBackend(storage);
    await expect(backend.signUp('not-an-email', 'secret', 'Name')).rejects.toThrow(/email/i);
    await expect(backend.signUp('a@b.com', '123', 'Name')).rejects.toThrow(/6 characters/i);
    await expect(backend.signUp('a@b.com', 'secret1', 'A')).rejects.toThrow(/2 characters/i);

    const { user } = await backend.signUp('a@b.com', 'secret1', 'Avery');
    const updated = await backend.updateProfile(user!.id, {
      region: 'GB',
      displayName: 'Avery B',
      taste: { ...(await backend.getProfile(user!.id)).taste, favoriteGenres: ['Drama'], watchlist: ['tmdb-1'] },
    });
    expect(updated.region).toBe('GB');
    expect(updated.displayName).toBe('Avery B');

    // A fresh backend instance reading the same storage sees the persisted profile.
    const otherTab = createLocalBackend(storage);
    const reloaded = await otherTab.getProfile(user!.id);
    expect(reloaded.taste.favoriteGenres).toEqual(['Drama']);
    expect(reloaded.taste.watchlist).toEqual(['tmdb-1']);
  });

  it('keeps evaluation consent off by default, updates it and counts undo actions', async () => {
    const backend = createLocalBackend(new MemoryStorage());
    const { user } = await backend.signUp('eval@example.com', 'secret1', 'Eval User');
    expect((await backend.getProfile(user!.id)).evaluationConsent).toBe(false);
    expect((await backend.updateProfile(user!.id, { evaluationConsent: true })).evaluationConsent).toBe(true);

    const session = makeSession({ id: 'session-eval-undo', code: 'EVAL23', hostId: user!.id, memberIds: [user!.id], mode: 'solo', status: 'swiping' });
    await backend.createSession(session);
    await backend.addSwipe(session.id, { movieId: 'tmdb-27205', userId: user!.id, decision: 'like', at: 1000 });
    expect((await backend.removeSwipe(session.id, user!.id, 'tmdb-27205'))?.undoCount).toBe(1);
    expect((await backend.removeSwipe(session.id, user!.id, 'tmdb-27205'))?.undoCount).toBe(1);
    expect((await backend.updateProfile(user!.id, { evaluationConsent: false })).evaluationConsent).toBe(false);
  });

  it('synchronizes session state and swipes between two clients, with undo and deduplication', async () => {
    const storage = new MemoryStorage();
    const clientA = createLocalBackend(storage);
    const clientB = createLocalBackend(storage);

    const session = makeSession({ hostId: DEMO_ACCOUNTS.alex.id, memberIds: [DEMO_ACCOUNTS.alex.id, DEMO_ACCOUNTS.sam.id], coupleId: 'demo-couple-001' });
    await clientA.createSession(session);

    const fromB = await clientB.getSession(session.id);
    expect(fromB?.status).toBe('lobby');
    expect(fromB?.filters.allowRewatches).toBe(false);

    // A swipe from one client arrives in the other client's read and moves the room into swiping.
    const afterAlex = await clientA.addSwipe(session.id, { movieId: 'tmdb-27205', userId: DEMO_ACCOUNTS.alex.id, decision: 'like', at: 1000 });
    expect(afterAlex?.status).toBe('swiping');
    expect(afterAlex?.swipes).toHaveLength(1);
    const seenByB = await clientB.getSession(session.id);
    expect(seenByB?.swipes).toEqual([expect.objectContaining({ movieId: 'tmdb-27205', userId: DEMO_ACCOUNTS.alex.id, decision: 'like' })]);

    // Same user + movie is idempotent (no duplicate swipes from double taps).
    await clientA.addSwipe(session.id, { movieId: 'tmdb-27205', userId: DEMO_ACCOUNTS.alex.id, decision: 'super', at: 1100 });
    expect((await clientB.getSession(session.id))?.swipes).toHaveLength(1);

    // Sam swipes too; both decisions are stored independently.
    await clientB.addSwipe(session.id, { movieId: 'tmdb-27205', userId: DEMO_ACCOUNTS.sam.id, decision: 'maybe', at: 1200 });
    expect((await clientA.getSession(session.id))?.swipes).toHaveLength(2);

    // Undo removes only that user's swipe.
    const afterUndo = await clientB.removeSwipe(session.id, DEMO_ACCOUNTS.sam.id, 'tmdb-27205');
    expect(afterUndo?.swipes.map((s) => s.userId)).toEqual([DEMO_ACCOUNTS.alex.id]);
    expect((await clientA.getSession(session.id))?.swipes).toHaveLength(1);

    // Session code lookup works for partner join links.
    const byCode = await clientB.getSessionByCode('sync23');
    expect(byCode?.id).toBe(session.id);
  });

  it('allows same-device swipes on behalf of the other partner and ignores swipes after reveal', async () => {
    const backend = createLocalBackend(new MemoryStorage());
    const session = makeSession({
      id: 'session-same-device', code: 'SAME23', mode: 'same_device', status: 'swiping',
      hostId: DEMO_ACCOUNTS.alex.id, memberIds: [DEMO_ACCOUNTS.alex.id, DEMO_ACCOUNTS.sam.id], coupleId: 'demo-couple-001',
    });
    await backend.createSession(session);

    await backend.addSwipe(session.id, { movieId: 'tmdb-27205', userId: DEMO_ACCOUNTS.sam.id, decision: 'like', at: 1000 });
    let stored = await backend.getSession(session.id);
    expect(stored?.swipes).toEqual([expect.objectContaining({ userId: DEMO_ACCOUNTS.sam.id, movieId: 'tmdb-27205' })]);

    // The partner's own taste profile can be trained from this shared-device night.
    const samTaste = (await backend.getProfile(DEMO_ACCOUNTS.sam.id)).taste;
    const nextSamTaste = { ...samTaste, watchlist: [...samTaste.watchlist, 'tmdb-99999999'] };
    await backend.syncSameDeviceTaste(session.id, DEMO_ACCOUNTS.sam.id, nextSamTaste);
    expect((await backend.getProfile(DEMO_ACCOUNTS.sam.id)).taste.watchlist).toContain('tmdb-99999999');
    await expect(backend.syncSameDeviceTaste('missing-session', DEMO_ACCOUNTS.sam.id, nextSamTaste)).rejects.toThrow(/only allowed/i);
    const coupleSession = makeSession({ id: 'session-couple-taste', code: 'CPL23' });
    await backend.createSession(coupleSession);
    await expect(backend.syncSameDeviceTaste(coupleSession.id, DEMO_ACCOUNTS.sam.id, nextSamTaste)).rejects.toThrow(/only allowed/i);

    await backend.updateSession(session.id, { status: 'revealed', selectedMovieId: 'tmdb-27205' });
    await backend.addSwipe(session.id, { movieId: 'tmdb-438631', userId: DEMO_ACCOUNTS.alex.id, decision: 'pass', at: 2000 });
    stored = await backend.getSession(session.id);
    expect(stored?.swipes).toHaveLength(1);
    expect(stored?.status).toBe('revealed');
  });

  it('joins a lobby room invite, connects the new user as partner and keeps the host ready', async () => {
    const backend = createLocalBackend(new MemoryStorage());
    const host = (await backend.signUp('host.room@example.com', 'secret-host', 'Harper Host')).user!;
    const guest = (await backend.signUp('guest.room@example.com', 'secret-guest', 'Riley Guest')).user!;
    const now = Date.now();
    await backend.createSession(makeSession({
      id: 'session-invite-join', code: 'INVITE', hostId: host.id, memberIds: [host.id], coupleId: null, status: 'lobby', mode: 'couple',
      participants: { [host.id]: { ready: true, mood: { text: 'cozy', tags: ['cozy'] }, lastSeenAt: now } },
    }));

    const joined = await backend.joinSessionByInvite('session-invite-join', guest.id);
    expect(joined.memberIds).toEqual([host.id, guest.id]);
    expect(joined.coupleId).toBeTruthy();
    expect(joined.status).toBe('lobby');
    expect(joined.participants[host.id]).toEqual({ ready: true, mood: { text: 'cozy', tags: ['cozy'] }, lastSeenAt: now });
    expect(joined.participants[guest.id]).toEqual({ ready: false, mood: { text: '', tags: [] }, lastSeenAt: expect.any(Number) });
    const couple = await backend.getCoupleForUser(guest.id);
    expect(couple?.memberIds.slice().sort()).toEqual([host.id, guest.id].sort());
    expect((await backend.getCoupleForUser(host.id))?.id).toBe(couple?.id);

    // A second new user cannot take a room that already has both partners.
    const third = (await backend.signUp('third.room@example.com', 'secret-third', 'Third User')).user!;
    await expect(backend.joinSessionByInvite('session-invite-join', third.id)).rejects.toThrow(/both partners/i);
    await expect(backend.joinSessionByInvite('missing-room', guest.id)).rejects.toThrow(/not found/i);
  });

  it('updates only own presence and cannot overwrite partner ready or confirmation changes', async () => {
    const storage = new MemoryStorage();
    const clientA = createLocalBackend(storage);
    const clientB = createLocalBackend(storage);
    const now = Date.now();
    const session = makeSession({
      id: 'session-presence', code: 'PRES23', status: 'lobby',
      hostId: DEMO_ACCOUNTS.alex.id, memberIds: [DEMO_ACCOUNTS.alex.id, DEMO_ACCOUNTS.sam.id], coupleId: 'demo-couple-001',
      participants: {
        [DEMO_ACCOUNTS.alex.id]: { ready: false, mood: { text: '', tags: [] }, lastSeenAt: now },
        [DEMO_ACCOUNTS.sam.id]: { ready: false, mood: { text: '', tags: [] }, lastSeenAt: 0 },
      },
    });
    await clientA.createSession(session);

    // A heartbeat read an older room state before Sam marked ready.
    const staleForAlex = await clientA.getSession(session.id);
    expect(staleForAlex?.participants[DEMO_ACCOUNTS.sam.id].ready).toBe(false);
    await clientB.updateSession(session.id, {
      participants: {
        ...staleForAlex!.participants,
        [DEMO_ACCOUNTS.sam.id]: { ...staleForAlex!.participants[DEMO_ACCOUNTS.sam.id], ready: true, lastSeenAt: now + 100 },
      },
    });

    const seenAt = now + 500;
    const saved = await clientA.touchPresence(session.id, DEMO_ACCOUNTS.alex.id, seenAt);
    expect(saved?.participants[DEMO_ACCOUNTS.alex.id].lastSeenAt).toBe(seenAt);
    expect(saved?.participants[DEMO_ACCOUNTS.sam.id].ready).toBe(true);
    expect(saved?.participants[DEMO_ACCOUNTS.sam.id].lastSeenAt).toBe(now + 100);

    // A stale heartbeat read must not remove a partner confirmation made at the same time.
    const staleForConfirm = await clientA.getSession(session.id);
    await clientB.updateSession(session.id, { status: 'revealed', confirmations: [DEMO_ACCOUNTS.sam.id] });
    await clientA.touchPresence(session.id, DEMO_ACCOUNTS.alex.id, seenAt + 500);
    const afterConfirm = await clientA.getSession(session.id);
    expect(afterConfirm?.status).toBe('revealed');
    expect(afterConfirm?.confirmations).toEqual([DEMO_ACCOUNTS.sam.id]);
    expect(afterConfirm?.participants[DEMO_ACCOUNTS.sam.id].ready).toBe(true);
    expect(afterConfirm?.participants[DEMO_ACCOUNTS.alex.id].lastSeenAt).toBe(seenAt + 500);
    expect(staleForConfirm?.confirmations).toEqual([]);

    // Only members can send a presence update.
    await expect(clientA.touchPresence(session.id, 'outsider', seenAt + 1000)).rejects.toThrow(/not part/i);
    await expect(clientA.touchPresence('missing-session', DEMO_ACCOUNTS.alex.id, seenAt)).rejects.toThrow(/not found/i);
  });

  it('notifies session subscribers when the room changes and supports pause/resume state', async () => {
    const backend = createLocalBackend(new MemoryStorage());
    const session = makeSession({
      id: 'session-sub', code: 'SUBS23', status: 'swiping',
      hostId: DEMO_ACCOUNTS.alex.id, memberIds: [DEMO_ACCOUNTS.alex.id, DEMO_ACCOUNTS.sam.id], coupleId: 'demo-couple-001',
    });
    await backend.createSession(session);

    const listener = vi.fn();
    const unsubscribe = backend.subscribeSession(session.id, listener);
    await backend.updateSession(session.id, { status: 'revealed', selectedMovieId: 'tmdb-27205' });
    expect(listener).toHaveBeenCalled();
    unsubscribe();

    // Paused rooms stay in the session list with their swipes and filters intact.
    const paused = await backend.updateSession(session.id, { status: 'lobby', reopenedAtSwipes: 4 });
    expect(paused.reopenedAtSwipes).toBe(4);
    const list = await backend.listSessions(DEMO_ACCOUNTS.alex.id);
    expect(list.some((s) => s.id === session.id)).toBe(true);
    // Users outside the room do not see it.
    const outsider = await backend.listSessions('someone-else');
    expect(outsider.some((s) => s.id === session.id)).toBe(false);
  });

  it('deletes unfinished rooms for the host only and hides expired rooms', async () => {
    const storage = new MemoryStorage();
    const backend = createLocalBackend(storage);
    const old = new Date(Date.now() - 9 * 24 * 60 * 60 * 1000).toISOString();
    const active = makeSession({
      id: 'session-delete', code: 'DEL23', status: 'swiping',
      hostId: DEMO_ACCOUNTS.alex.id, memberIds: [DEMO_ACCOUNTS.alex.id, DEMO_ACCOUNTS.sam.id], coupleId: 'demo-couple-001',
    });
    const expired = makeSession({
      id: 'session-expired', code: 'OLD23', status: 'lobby',
      hostId: DEMO_ACCOUNTS.alex.id, memberIds: [DEMO_ACCOUNTS.alex.id],
    });
    const confirmed = makeSession({
      id: 'session-confirmed', code: 'CONF23', status: 'confirmed',
      hostId: DEMO_ACCOUNTS.alex.id, memberIds: [DEMO_ACCOUNTS.alex.id, DEMO_ACCOUNTS.sam.id], coupleId: 'demo-couple-001',
    });
    await backend.createSession(active);
    await backend.createSession(expired);
    await backend.createSession(confirmed);
    const raw = JSON.parse(storage.getItem('scenemate.demo.db.v1') as string);
    raw.sessions[expired.id].updatedAt = old;
    storage.setItem('scenemate.demo.db.v1', JSON.stringify(raw));

    expect(await backend.getSession(expired.id)).toBeNull();
    const list = await backend.listSessions(DEMO_ACCOUNTS.alex.id);
    expect(list.some((s) => s.id === expired.id)).toBe(false);
    expect(list.some((s) => s.id === active.id)).toBe(true);

    await expect(backend.deleteSession(active.id, DEMO_ACCOUNTS.sam.id)).rejects.toThrow(/host/i);
    await expect(backend.deleteSession(confirmed.id, DEMO_ACCOUNTS.alex.id)).rejects.toThrow(/history/i);
    await backend.deleteSession(active.id, DEMO_ACCOUNTS.alex.id);
    expect(await backend.getSession(active.id)).toBeNull();
  });
});

import type { AuthUser, Couple, MovieSession, SwipeRecord, UserProfile } from '../types';
import { normalizeTaste } from './constants';
import { makeId, makeRoomCode, normalizeEmail, validateCredentials, type DataBackend, type SignUpResult } from './backend';
import { isExpiredSession } from './roomCleanup';
import { buildDemoSeed, DEMO_ACCOUNTS, DEMO_COUPLE_ID, DEMO_PASSWORD, DEMO_SEED_VERSION } from './demoSeed';
import { isSeedCatalogLoaded, loadSeedCatalog } from './seedCatalog';

const DB_KEY = 'scenemate.demo.db.v1';
const SESSION_KEY = 'scenemate.demo.session.v1';
const SYNC_CHANNEL = 'scenemate.demo.sync.v1';

interface LocalAccount extends UserProfile {
  passwordHash: string;
  isDemo?: boolean;
}

interface Invite {
  coupleId: string;
  inviterId: string;
  createdAt: string;
  expiresAt: string;
}

interface LocalDB {
  seedVersion: number;
  accounts: Record<string, LocalAccount>;
  couples: Couple[];
  invites: Record<string, Invite>;
  sessions: Record<string, MovieSession>;
}

function clone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch { /* fall through */ }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function emptyDb(): LocalDB {
  return { seedVersion: 0, accounts: {}, couples: [], invites: {}, sessions: {} };
}

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear() { data.clear(); },
    getItem(key) { return data.has(key) ? (data.get(key) as string) : null; },
    key(index) { return [...data.keys()][index] ?? null; },
    removeItem(key) { data.delete(key); },
    setItem(key, value) { data.set(key, String(value)); },
  } as Storage;
}

async function hashPassword(email: string, password: string): Promise<string> {
  const input = `scenemate-demo-v1|${normalizeEmail(email)}|${password}`;
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16)}`;
}

function toPublicAccount(account: LocalAccount): UserProfile {
  const { passwordHash: _hash, isDemo: _demo, ...profile } = account;
  return { ...clone(profile), evaluationConsent: Boolean(profile.evaluationConsent) };
}

function toAuthUser(account: LocalAccount): AuthUser {
  return { id: account.id, email: account.email, displayName: account.displayName };
}

/**
 * Local demo backend. Data lives in this browser's localStorage and syncs across
 * tabs through BroadcastChannel. It is not a security boundary; use Supabase for
 * separate-device sessions and real account protection.
 */
export function createLocalBackend(storage?: Storage): DataBackend {
  const store: Storage = storage || (typeof localStorage !== 'undefined' ? localStorage : memoryStorage());
  const authListeners = new Set<(user: AuthUser | null) => void>();
  const changeListeners = new Set<() => void>();
  let channel: BroadcastChannel | null = null;

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(SYNC_CHANNEL);
      channel.onmessage = () => { changeListeners.forEach((cb) => cb()); };
    }
  } catch { channel = null; }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === DB_KEY || event.key === SESSION_KEY) changeListeners.forEach((cb) => cb());
    });
  }

  function notifyChange(broadcast = true) {
    changeListeners.forEach((cb) => cb());
    if (broadcast) {
      try { channel?.postMessage({ type: 'db', at: Date.now() }); } catch { /* channel closed */ }
    }
  }

  function seedDemo(db: LocalDB): LocalDB {
    if (db.seedVersion === DEMO_SEED_VERSION) return db;
    const seed = buildDemoSeed();
    const next: LocalDB = {
      ...db,
      seedVersion: DEMO_SEED_VERSION,
      accounts: { ...db.accounts },
      couples: [...db.couples.filter((c) => c.id !== DEMO_COUPLE_ID), seed.couple],
      sessions: { ...db.sessions },
    };
    // Demo profiles need synchronous hashes, so pre-compute the fixed demo password hash.
    const syncHash = (email: string, password: string) => {
      const input = `scenemate-demo-v1|${normalizeEmail(email)}|${password}`;
      let h = 2166136261;
      for (let i = 0; i < input.length; i++) { h ^= input.charCodeAt(i); h = Math.imul(h, 16777619); }
      return `fnv-${(h >>> 0).toString(16)}`;
    };
    const demoHashEmail = (email: string) => syncHash(email, DEMO_PASSWORD);
    // hashPassword is async (SHA-256). For the two fixed demo accounts we keep a synchronous
    // WebCrypto-free hash and teach signIn to accept both formats.
    next.accounts[seed.alex.id] = { ...seed.alex, isDemo: true, passwordHash: demoHashEmail(seed.alex.email) };
    next.accounts[seed.sam.id] = { ...seed.sam, isDemo: true, passwordHash: demoHashEmail(seed.sam.email) };
    for (const session of seed.sessions) next.sessions[session.id] = session;
    return next;
  }

  async function ensureSeedReady(): Promise<void> {
    if (!isSeedCatalogLoaded()) await loadSeedCatalog();
  }

  function readDb(): LocalDB {
    let db: LocalDB | null = null;
    try {
      const raw = store.getItem(DB_KEY);
      if (raw) db = JSON.parse(raw) as LocalDB;
    } catch { db = null; }
    if (!db) db = emptyDb();
    db.accounts ||= {};
    db.couples ||= [];
    db.invites ||= {};
    db.sessions ||= {};
    const seeded = seedDemo(db);
    if (seeded !== db) writeDb(seeded, false);
    return seeded;
  }

  function writeDb(db: LocalDB, broadcast = true) {
    store.setItem(DB_KEY, JSON.stringify(db));
    if (broadcast) notifyChange(true);
  }

  async function verifyPassword(account: LocalAccount, password: string): Promise<boolean> {
    if (account.isDemo) {
      const input = `scenemate-demo-v1|${normalizeEmail(account.email)}|${password}`;
      let h = 2166136261;
      for (let i = 0; i < input.length; i++) { h ^= input.charCodeAt(i); h = Math.imul(h, 16777619); }
      return account.passwordHash === `fnv-${(h >>> 0).toString(16)}`;
    }
    return account.passwordHash === await hashPassword(account.email, password);
  }

  function setCurrent(userId: string | null) {
    if (userId) store.setItem(SESSION_KEY, userId);
    else store.removeItem(SESSION_KEY);
  }

  function emitAuth(user: AuthUser | null) {
    authListeners.forEach((cb) => cb(user));
  }

  function getAccountOrThrow(db: LocalDB, userId: string): LocalAccount {
    const account = db.accounts[userId];
    if (!account) throw new Error('Account not found. Sign in again.');
    return account;
  }

  const backend: DataBackend = {
    mode: 'demo',

    async init() {
      const id = store.getItem(SESSION_KEY);
      if (!id) return null;
      await ensureSeedReady();
      const db = readDb();
      const account = db.accounts[id];
      return account ? toAuthUser(account) : null;
    },

    onAuthChange(callback) {
      authListeners.add(callback);
      return () => { authListeners.delete(callback); };
    },

    async signUp(email: string, password: string, displayName: string): Promise<SignUpResult> {
      validateCredentials(email, password, displayName);
      await ensureSeedReady();
      const db = readDb();
      const cleanEmail = normalizeEmail(email);
      if (Object.values(db.accounts).some((a) => normalizeEmail(a.email) === cleanEmail)) {
        throw new Error('An account with this email already exists. Sign in instead.');
      }
      const id = makeId('user-');
      const now = new Date().toISOString();
      const account: LocalAccount = {
        id, email: cleanEmail, displayName: displayName.trim(), createdAt: now,
        onboardingComplete: false, region: 'US', evaluationConsent: false, taste: normalizeTaste({}),
        passwordHash: await hashPassword(cleanEmail, password),
      };
      db.accounts[id] = account;
      setCurrent(id);
      writeDb(db);
      const user = toAuthUser(account);
      emitAuth(user);
      return { user, needsConfirmation: false };
    },

    async signIn(email: string, password: string, signal?: AbortSignal): Promise<AuthUser> {
      const cleanEmail = normalizeEmail(email);
      await ensureSeedReady();
      const db = readDb();
      const account = Object.values(db.accounts).find((a) => normalizeEmail(a.email) === cleanEmail);
      if (!account || !(await verifyPassword(account, password))) {
        throw new Error('Email or password is not correct.');
      }
      if (signal?.aborted) throw new Error('Sign in was cancelled.');
      setCurrent(account.id);
      writeDb(db);
      const user = toAuthUser(account);
      emitAuth(user);
      return user;
    },

    async signOut() {
      setCurrent(null);
      emitAuth(null);
    },

    async requestPasswordReset() {
      throw new Error('Password reset works with Supabase cloud accounts. Local demo mode cannot send email.');
    },

    async updatePassword() {
      throw new Error('Password changes work with Supabase cloud accounts.');
    },

    async updateEmail() {
      throw new Error('Email changes work with Supabase cloud accounts.');
    },

    async signOutAll() {
      setCurrent(null);
      emitAuth(null);
    },

    async deleteAccount() {
      throw new Error('Account deletion works with Supabase cloud accounts. Clear this browser’s site data to reset the local demo.');
    },

    async signInDemo(): Promise<AuthUser> {
      await ensureSeedReady();
      const db = readDb();
      const account = db.accounts[DEMO_ACCOUNTS.alex.id] || Object.values(db.accounts).find((a) => a.email === DEMO_ACCOUNTS.alex.email);
      if (!account) throw new Error('Demo account is not available.');
      setCurrent(account.id);
      writeDb(db);
      const user = toAuthUser(account);
      emitAuth(user);
      return user;
    },

    async getProfile(userId) {
      await ensureSeedReady();
      const db = readDb();
      return toPublicAccount(getAccountOrThrow(db, userId));
    },

    async updateProfile(userId, patch) {
      await ensureSeedReady();
      const db = readDb();
      const account = getAccountOrThrow(db, userId);
      if (patch.displayName !== undefined) account.displayName = patch.displayName.trim() || account.displayName;
      if (patch.onboardingComplete !== undefined) account.onboardingComplete = patch.onboardingComplete;
      if (patch.region !== undefined) account.region = patch.region;
      if (patch.email !== undefined) account.email = normalizeEmail(patch.email);
      if (patch.evaluationConsent !== undefined) account.evaluationConsent = Boolean(patch.evaluationConsent);
      if (patch.taste !== undefined) account.taste = normalizeTaste(patch.taste);
      db.accounts[userId] = account;
      writeDb(db);
      return toPublicAccount(account);
    },

    async getCoupleForUser(userId) {
      await ensureSeedReady();
      const db = readDb();
      const couple = db.couples.find((c) => c.memberIds.includes(userId));
      return couple ? clone(couple) : null;
    },

    async updateCouple(coupleId, patch) {
      await ensureSeedReady();
      const db = readDb();
      const couple = db.couples.find((c) => c.id === coupleId);
      if (!couple) throw new Error('Couple profile not found.');
      if (patch.sharedWatchlist !== undefined) couple.sharedWatchlist = [...new Set(patch.sharedWatchlist)];
      if (patch.priorityWatchlist !== undefined) couple.priorityWatchlist = [...new Set(patch.priorityWatchlist)];
      if (patch.sharedAddedBy !== undefined) couple.sharedAddedBy = { ...patch.sharedAddedBy };
      if (patch.sharedRequests !== undefined) couple.sharedRequests = { ...patch.sharedRequests };
      if (patch.sharedResponses !== undefined) couple.sharedResponses = { ...patch.sharedResponses };
      if (patch.jointWatched !== undefined) couple.jointWatched = patch.jointWatched;
      if (patch.successful !== undefined) couple.successful = patch.successful;
      writeDb(db);
      return clone(couple);
    },

    async createInvite(userId) {
      await ensureSeedReady();
      const db = readDb();
      getAccountOrThrow(db, userId);
      let couple = db.couples.find((c) => c.memberIds.includes(userId));
      if (couple && couple.memberIds.length >= 2) throw new Error('You already have a partner connected.');
      if (!couple) {
        couple = {
          id: makeId('couple-'),
          memberIds: [userId],
          createdAt: new Date().toISOString(),
          sharedWatchlist: [],
          jointWatched: [],
          successful: [],
        };
        db.couples.push(couple);
      }
      for (const [code, invite] of Object.entries(db.invites)) {
        if (invite.inviterId === userId) delete db.invites[code];
      }
      let code = '';
      for (let i = 0; i < 10; i++) {
        const candidate = makeRoomCode();
        if (!db.invites[candidate]) { code = candidate; break; }
      }
      if (!code) throw new Error('Could not create an invite code. Try again.');
      const now = Date.now();
      db.invites[code] = {
        coupleId: couple.id,
        inviterId: userId,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
      };
      writeDb(db);
      return code;
    },

    async joinCoupleByCode(userId, code) {
      const clean = code.trim().toUpperCase();
      if (clean.length < 4) throw new Error('Enter the full invite code.');
      await ensureSeedReady();
      const db = readDb();
      getAccountOrThrow(db, userId);
      const invite = db.invites[clean];
      if (!invite || new Date(invite.expiresAt).getTime() < Date.now()) {
        throw new Error('That invite code is not valid or has expired.');
      }
      if (invite.inviterId === userId) throw new Error('That is your own invite code. Ask your partner for theirs.');
      const couple = db.couples.find((c) => c.id === invite.coupleId);
      if (!couple) throw new Error('That invite code is no longer active.');
      if (couple.memberIds.length >= 2 && !couple.memberIds.includes(userId)) throw new Error('This invite code has already been used.');
      const existing = db.couples.find((c) => c.id !== couple.id && c.memberIds.includes(userId) && c.memberIds.length >= 2);
      if (existing) throw new Error('You already have a partner connected.');
      // Remove an unfinished couple created by the joining user.
      db.couples = db.couples.filter((c) => !(c.id !== couple.id && c.memberIds.length === 1 && c.memberIds[0] === userId));
      if (!couple.memberIds.includes(userId)) couple.memberIds.push(userId);
      delete db.invites[clean];
      writeDb(db);
      return clone(couple);
    },

    async listSessions(userId) {
      await ensureSeedReady();
      const db = readDb();
      return Object.values(db.sessions)
        .filter((s) => (s.memberIds.includes(userId) || s.hostId === userId) && !isExpiredSession(s))
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .map((s) => clone(s));
    },

    async getSession(id) {
      await ensureSeedReady();
      const db = readDb();
      const session = db.sessions[id];
      return session && !isExpiredSession(session) ? clone(session) : null;
    },

    async getSessionByCode(code) {
      const clean = code.trim().toUpperCase();
      if (!clean) return null;
      await ensureSeedReady();
      const db = readDb();
      const session = Object.values(db.sessions).find((s) => s.code === clean);
      return session && !isExpiredSession(session) ? clone(session) : null;
    },

    async createSession(session) {
      await ensureSeedReady();
      const db = readDb();
      let code = session.code || makeRoomCode();
      for (let i = 0; i < 5 && Object.values(db.sessions).some((s) => s.code === code && s.id !== session.id); i++) code = makeRoomCode();
      const next = clone({ ...session, code, updatedAt: new Date().toISOString() });
      db.sessions[next.id] = next;
      writeDb(db);
      return clone(next);
    },

    async updateSession(id, patch) {
      await ensureSeedReady();
      const db = readDb();
      const existing = db.sessions[id];
      if (!existing || isExpiredSession(existing)) throw new Error('Night not found.');
      const next: MovieSession = clone({ ...existing, ...patch, id, updatedAt: new Date().toISOString() });
      db.sessions[id] = next;
      writeDb(db);
      return clone(next);
    },

    async deleteSession(sessionId, userId) {
      await ensureSeedReady();
      const db = readDb();
      const session = db.sessions[sessionId];
      if (!session) throw new Error('Night not found.');
      if (session.hostId !== userId) throw new Error('Only the host can delete this room.');
      if (session.status === 'confirmed') throw new Error('Completed nights stay in your history.');
      delete db.sessions[sessionId];
      writeDb(db);
    },

    async touchPresence(sessionId, userId, seenAt) {
      await ensureSeedReady();
      const db = readDb();
      const existing = db.sessions[sessionId];
      if (!existing) throw new Error('Night not found.');
      if (!existing.memberIds.includes(userId)) throw new Error('You are not part of this night.');
      const mine = existing.participants?.[userId];
      if (!mine) return clone(existing);
      const next: MovieSession = clone({
        ...existing,
        participants: { ...existing.participants, [userId]: { ...mine, lastSeenAt: seenAt } },
        updatedAt: new Date().toISOString(),
      });
      db.sessions[sessionId] = next;
      writeDb(db);
      return clone(next);
    },

    async joinSessionByInvite(sessionId, userId) {
      await ensureSeedReady();
      const db = readDb();
      getAccountOrThrow(db, userId);
      const session = db.sessions[sessionId];
      if (!session) throw new Error('Night not found.');
      if (isExpiredSession(session)) throw new Error('This room has expired.');
      if (session.memberIds.includes(userId)) return clone(session);
      if (session.mode !== 'couple') throw new Error('This room cannot take a new partner.');
      if (session.status !== 'lobby') throw new Error('This room is no longer open for a new partner.');
      if (session.memberIds.length >= 2) throw new Error('This room already has both partners.');
      const hostId = session.hostId;
      if (hostId === userId) return clone(session);
      if (db.couples.some((c) => c.memberIds.includes(userId) && c.memberIds.length >= 2)) {
        throw new Error('You already have a partner connected.');
      }
      const hostCouple = db.couples.find((c) => c.memberIds.includes(hostId));
      if (hostCouple && hostCouple.memberIds.length >= 2) throw new Error('This room already has both partners.');
      // Remove an unfinished one-person couple created by the joining user.
      db.couples = db.couples.filter((c) => !(c.memberIds.length === 1 && c.memberIds[0] === userId));
      let couple = hostCouple;
      if (!couple) {
        couple = {
          id: makeId('couple-'),
          memberIds: [hostId, userId],
          createdAt: new Date().toISOString(),
          sharedWatchlist: [],
          jointWatched: [],
          successful: [],
        };
        db.couples.push(couple);
      } else if (!couple.memberIds.includes(userId)) {
        couple.memberIds.push(userId);
      }
      const now = Date.now();
      session.memberIds = [hostId, userId];
      session.coupleId = couple.id;
      session.participants = {
        ...session.participants,
        [userId]: { ready: false, mood: { text: '', tags: [] }, lastSeenAt: now },
      };
      session.updatedAt = new Date(now).toISOString();
      db.sessions[sessionId] = session;
      writeDb(db);
      return clone(session);
    },

    async addSwipe(sessionId, swipe: SwipeRecord & { userId: string }) {
      await ensureSeedReady();
      const db = readDb();
      const session = db.sessions[sessionId];
      if (!session) throw new Error('Night not found.');
      if (!session.memberIds.includes(swipe.userId)) throw new Error('You are not part of this night.');
      if (['ready', 'revealed', 'confirmed'].includes(session.status)) return clone(session);
      if (session.swipes.some((s) => s.movieId === swipe.movieId && s.userId === swipe.userId)) return clone(session);
      session.swipes.push(clone(swipe));
      if (session.status === 'lobby' || session.status === 'needs_choice') session.status = 'swiping';
      session.updatedAt = new Date().toISOString();
      db.sessions[sessionId] = session;
      writeDb(db);
      return clone(session);
    },

    async removeSwipe(sessionId, userId, movieId) {
      await ensureSeedReady();
      const db = readDb();
      const session = db.sessions[sessionId];
      if (!session) throw new Error('Night not found.');
      if (session.memberIds.includes(userId)) {
        const before = session.swipes.length;
        session.swipes = session.swipes.filter((s) => !(s.userId === userId && s.movieId === movieId));
        if (session.swipes.length < before) session.undoCount = (session.undoCount || 0) + 1;
        if (session.status === 'ready' || session.status === 'needs_choice') session.status = 'swiping';
        session.updatedAt = new Date().toISOString();
        db.sessions[sessionId] = session;
        writeDb(db);
      }
      return clone(session);
    },

    async syncSameDeviceTaste(sessionId, userId, taste) {
      await ensureSeedReady();
      const db = readDb();
      const session = db.sessions[sessionId];
      if (!session || session.mode !== 'same_device' || !session.memberIds.includes(userId)) {
        throw new Error('This taste update is only allowed in a shared-device night.');
      }
      const account = getAccountOrThrow(db, userId);
      account.taste = normalizeTaste(taste);
      db.accounts[userId] = account;
      writeDb(db);
    },

    subscribeSession(_sessionId, callback) {
      changeListeners.add(callback);
      return () => { changeListeners.delete(callback); };
    },

    subscribeUser(_userId, callback) {
      changeListeners.add(callback);
      return () => { changeListeners.delete(callback); };
    },
  };

  return backend;
}

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MovieSession } from '../types';
import { defaultFilters } from './constants';

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  channel: vi.fn(),
  removeChannel: vi.fn(),
  getSupabase: vi.fn(),
}));

vi.mock('./supabase', () => ({ getSupabase: mocks.getSupabase }));

const { createSupabaseBackend } = await import('./supabaseBackend');

const LEGACY = 'night-mxzo4u72-tndbr';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function baseSession(): MovieSession {
  const now = new Date().toISOString();
  return {
    id: LEGACY,
    code: 'ABC234',
    hostId: 'user-1',
    memberIds: ['user-1'],
    coupleId: null,
    mode: 'solo',
    status: 'lobby',
    filters: defaultFilters(),
    participants: {},
    swipes: [],
    confirmations: [],
    createdAt: now,
    updatedAt: now,
  };
}

beforeEach(() => {
  mocks.from.mockReset();
  mocks.rpc.mockReset();
  mocks.channel.mockReset();
  mocks.removeChannel.mockReset();
  mocks.getSupabase.mockReset();
  mocks.getSupabase.mockReturnValue({
    from: mocks.from,
    rpc: mocks.rpc,
    channel: mocks.channel,
    removeChannel: mocks.removeChannel,
    functions: { invoke: vi.fn() },
  });
});

describe('Supabase backend session ID guards', () => {
  it('does not send legacy night-... IDs to Supabase or realtime', async () => {
    const backend = createSupabaseBackend();

    await expect(backend.getSession(LEGACY)).resolves.toBeNull();
    await expect(backend.touchPresence(LEGACY, 'user-1', 1)).resolves.toBeNull();
    const unsubscribe = backend.subscribeSession(LEGACY, () => undefined);
    unsubscribe();

    await expect(backend.updateSession(LEGACY, { status: 'lobby' })).rejects.toThrow(/room link is not valid/i);
    await expect(backend.deleteSession(LEGACY, 'user-1')).rejects.toThrow(/room link is not valid/i);
    await expect(backend.joinSessionByInvite(LEGACY, 'user-1')).rejects.toThrow(/room link is not valid/i);
    await expect(backend.addSwipe(LEGACY, { movieId: 'm-1', userId: 'user-1', decision: 'like', at: 1 })).rejects.toThrow(/room link is not valid/i);
    await expect(backend.removeSwipe(LEGACY, 'user-1', 'm-1')).rejects.toThrow(/room link is not valid/i);

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.channel).not.toHaveBeenCalled();
  });

  it('replaces a legacy ID with a UUID when creating a room', async () => {
    let inserted: Record<string, unknown> | undefined;
    const builder = {
      insert: vi.fn((row: Record<string, unknown>) => { inserted = row; return builder; }),
      select: vi.fn(() => builder),
      single: vi.fn(async () => ({ data: inserted, error: null })),
    };
    mocks.from.mockReturnValue(builder);
    const backend = createSupabaseBackend();

    const saved = await backend.createSession(baseSession());

    expect(mocks.from).toHaveBeenCalledWith('sessions');
    expect(inserted?.id).toMatch(UUID_V4);
    expect(saved.id).toBe(inserted?.id);
  });

  it('filters legacy rows out of cloud session lists', async () => {
    const now = new Date().toISOString();
    const legacyRow = {
      id: LEGACY,
      code: 'ABC234',
      host_id: 'user-1',
      member_ids: ['user-1'],
      couple_id: null,
      mode: 'solo',
      status: 'confirmed',
      filters: defaultFilters(),
      participants: {},
      swipes: [],
      confirmations: [],
      created_at: now,
      updated_at: now,
    };
    const builder = {
      select: vi.fn(() => builder),
      order: vi.fn(() => builder),
      limit: vi.fn(async () => ({ data: [legacyRow], error: null })),
    };
    mocks.from.mockReturnValue(builder);
    const backend = createSupabaseBackend();

    await expect(backend.listSessions('user-1')).resolves.toEqual([]);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  channel: vi.fn(),
  removeChannel: vi.fn(),
  getSupabase: vi.fn(),
}));

vi.mock('./supabase', () => ({ getSupabase: mocks.getSupabase }));

const { createSupabaseBackend } = await import('./supabaseBackend');

interface ChangeConfig {
  table: string;
  filter?: string;
  event: string;
}

function makeChannel(listeners: { config: ChangeConfig; callback: () => void }[]) {
  const channel = {
    on: vi.fn((_type: string, config: ChangeConfig, callback: () => void) => {
      listeners.push({ config, callback });
      return channel;
    }),
    subscribe: vi.fn(() => channel),
  };
  return channel;
}

beforeEach(() => {
  mocks.channel.mockReset();
  mocks.removeChannel.mockReset();
  mocks.getSupabase.mockReset();
});

describe('Supabase user realtime subscriptions', () => {
  it('listens to own profile, partner profile and the couple row', () => {
    const listeners: { config: ChangeConfig; callback: () => void }[] = [];
    const channel = makeChannel(listeners);
    mocks.channel.mockReturnValue(channel);
    mocks.getSupabase.mockReturnValue({
      channel: mocks.channel,
      removeChannel: mocks.removeChannel,
    });
    const backend = createSupabaseBackend();
    const callback = vi.fn();

    const unsubscribe = backend.subscribeUser('user-1', callback, { coupleId: 'couple-1', partnerId: 'user-2' });

    expect(mocks.channel).toHaveBeenCalledWith(expect.stringMatching(/^user-user-1-/));
    expect(listeners.map((item) => item.config)).toEqual([
      { event: '*', schema: 'public', table: 'profiles', filter: 'id=eq.user-1' },
      { event: '*', schema: 'public', table: 'profiles', filter: 'id=eq.user-2' },
      { event: '*', schema: 'public', table: 'couples', filter: 'id=eq.couple-1' },
      { event: '*', schema: 'public', table: 'sessions' },
    ]);
    expect(channel.subscribe).toHaveBeenCalledTimes(1);

    listeners.forEach((item) => item.callback());
    expect(callback).toHaveBeenCalledTimes(4);

    unsubscribe();
    expect(mocks.removeChannel).toHaveBeenCalledWith(channel);
  });

  it('does not add duplicate or missing partner and couple listeners', () => {
    const listeners: { config: ChangeConfig; callback: () => void }[] = [];
    mocks.channel.mockReturnValueOnce(makeChannel(listeners));
    mocks.getSupabase.mockReturnValue({
      channel: mocks.channel,
      removeChannel: mocks.removeChannel,
    });
    const backend = createSupabaseBackend();

    backend.subscribeUser('user-1', () => undefined, { partnerId: 'user-1', coupleId: null });

    expect(listeners).toHaveLength(2);
    expect(listeners[0].config).toMatchObject({ table: 'profiles', filter: 'id=eq.user-1' });
    expect(listeners[1].config).toMatchObject({ table: 'sessions' });
  });
});

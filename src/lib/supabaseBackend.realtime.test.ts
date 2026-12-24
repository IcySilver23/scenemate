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

  it('runs auth and recovery callbacks outside the Supabase auth event', async () => {
    const unsubscribes: ReturnType<typeof vi.fn>[] = [];
    const authCallbacks: ((event: string, session: { user?: { id: string; email?: string; user_metadata?: { display_name?: string } } } | null) => void)[] = [];
    mocks.getSupabase.mockReturnValue({
      auth: {
        onAuthStateChange: vi.fn((callback: (event: string, session: { user?: { id: string; email?: string; user_metadata?: { display_name?: string } } } | null) => void) => {
          authCallbacks.push(callback);
          const unsubscribe = vi.fn();
          unsubscribes.push(unsubscribe);
          return { data: { subscription: { unsubscribe } } };
        }),
      },
    });
    const backend = createSupabaseBackend();
    const callback = vi.fn();
    const recovery = vi.fn();
    const stop = backend.onAuthChange(callback);
    const stopRecovery = backend.onPasswordRecovery?.(recovery);
    expect(authCallbacks).toHaveLength(2);
    const [authCallback] = authCallbacks;
    const [, recoveryCallback] = authCallbacks;
    const emit = (event: string, session: { user?: { id: string; email?: string; user_metadata?: { display_name?: string } } } | null) => {
      authCallback(event, session);
      recoveryCallback(event, session);
    };

    emit('SIGNED_IN', { user: { id: 'user-1', email: 'a@example.com', user_metadata: { display_name: 'Alex' } } });
    expect(callback).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(callback).toHaveBeenCalledWith({ id: 'user-1', email: 'a@example.com', displayName: 'Alex' });

    emit('PASSWORD_RECOVERY', null);
    expect(recovery).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(recovery).toHaveBeenCalledTimes(1);

    emit('SIGNED_OUT', null);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(callback).toHaveBeenLastCalledWith(null);

    stop();
    stopRecovery?.();
    emit('SIGNED_IN', { user: { id: 'user-2', email: 'b@example.com' } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(callback).toHaveBeenCalledTimes(2);
    expect(unsubscribes).toHaveLength(2);
    expect(unsubscribes[0]).toHaveBeenCalledTimes(1);
    expect(unsubscribes[1]).toHaveBeenCalledTimes(1);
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

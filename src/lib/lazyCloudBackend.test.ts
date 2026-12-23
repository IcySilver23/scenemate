import { describe, expect, it, vi } from 'vitest';
import type { DataBackend } from './backend';
import { createLazyCloudBackend } from './lazyCloudBackend';

describe('createLazyCloudBackend', () => {
  it('delegates async calls after the cloud chunk loads and hides demo sign-in', async () => {
    let resolveLoader!: (backend: DataBackend) => void;
    const real = {
      mode: 'cloud',
      init: vi.fn(async () => null),
    } as unknown as DataBackend;
    const loader = vi.fn(() => new Promise<DataBackend>((resolve) => { resolveLoader = resolve; }));
    const lazy = createLazyCloudBackend(loader);

    expect(lazy.mode).toBe('cloud');
    expect(lazy.signInDemo).toBeUndefined();
    expect(loader).toHaveBeenCalledTimes(1);

    const initPromise = lazy.init();
    expect(real.init).not.toHaveBeenCalled();
    resolveLoader(real);
    await expect(initPromise).resolves.toBeNull();
    expect(real.init).toHaveBeenCalledTimes(1);
  });

  it('attaches live subscriptions after load and cancels them before load', async () => {
    const cleanup = vi.fn();
    const onAuthChange = vi.fn(() => cleanup);
    const real = { mode: 'cloud', onAuthChange } as unknown as DataBackend;
    let resolveLoader!: (backend: DataBackend) => void;
    const lazy = createLazyCloudBackend(() => new Promise<DataBackend>((resolve) => { resolveLoader = resolve; }));

    const callback = vi.fn();
    const unsubscribe = lazy.onAuthChange(callback);
    resolveLoader(real);
    await Promise.resolve();
    await Promise.resolve();
    expect(onAuthChange).toHaveBeenCalledWith(callback);
    unsubscribe();
    expect(cleanup).toHaveBeenCalledTimes(1);

    const cancelledCleanup = vi.fn();
    const cancelledBackend = { mode: 'cloud', onAuthChange: vi.fn(() => cancelledCleanup) } as unknown as DataBackend;
    let resolveSecond!: (backend: DataBackend) => void;
    const second = createLazyCloudBackend(() => new Promise<DataBackend>((resolve) => { resolveSecond = resolve; }));
    const cancel = second.onAuthChange(callback);
    cancel();
    resolveSecond(cancelledBackend);
    await Promise.resolve();
    await Promise.resolve();
    expect(cancelledBackend.onAuthChange).not.toHaveBeenCalled();
  });
});

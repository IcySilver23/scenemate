import { afterEach, describe, expect, it, vi } from 'vitest';
import { withTimeout } from './withTimeout';

afterEach(() => {
  vi.useRealTimers();
});

describe('withTimeout', () => {
  it('rejects with the message when the request hangs', async () => {
    vi.useFakeTimers();
    const pending = new Promise<string>(() => undefined);
    const result = withTimeout(pending, 15000, 'Sign in is taking too long. Check your connection, then try again.');
    const assertion = expect(result).rejects.toThrow('Sign in is taking too long. Check your connection, then try again.');
    await vi.advanceTimersByTimeAsync(15000);
    await assertion;
  });

  it('resolves when the request finishes in time', async () => {
    vi.useFakeTimers();
    let finish!: (value: string) => void;
    const work = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const result = withTimeout(work, 15000, 'timeout');
    finish('ok');
    await expect(result).resolves.toBe('ok');
  });

  it('keeps the original error when the request fails', async () => {
    await expect(withTimeout(Promise.reject(new Error('Wrong password.')), 15000, 'timeout')).rejects.toThrow('Wrong password.');
  });
});

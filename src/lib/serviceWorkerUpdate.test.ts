import { describe, expect, it, vi } from 'vitest';
import { reloadOnServiceWorkerUpdate } from './serviceWorkerUpdate';

function fakeServiceWorker(controlled: boolean) {
  const target = new EventTarget();
  const sw = Object.assign(target, { controller: controlled ? {} : null });
  return sw;
}

function fakeWindow() {
  return { location: { reload: vi.fn() } } as unknown as Pick<Window, 'location'>;
}

describe('service worker update reload', () => {
  it('reloads once when a new worker takes control of an existing page', () => {
    const sw = fakeServiceWorker(true);
    const win = fakeWindow();
    reloadOnServiceWorkerUpdate(win, { serviceWorker: sw } as unknown as Navigator);

    sw.dispatchEvent(new Event('controllerchange'));
    sw.dispatchEvent(new Event('controllerchange'));

    expect(win.location.reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload on the first install', () => {
    const sw = fakeServiceWorker(false);
    const win = fakeWindow();
    reloadOnServiceWorkerUpdate(win, { serviceWorker: sw } as unknown as Navigator);

    sw.dispatchEvent(new Event('controllerchange'));

    expect(win.location.reload).not.toHaveBeenCalled();
  });

  it('does nothing when service workers are unavailable', () => {
    const win = fakeWindow();
    expect(() => reloadOnServiceWorkerUpdate(win, {} as Navigator)).not.toThrow();
    expect(win.location.reload).not.toHaveBeenCalled();
  });
});

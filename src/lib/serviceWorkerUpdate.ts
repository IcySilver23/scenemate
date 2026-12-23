/**
 * Reloads the page once when a newer service worker takes control.
 * The first install does not reload, because no worker controlled the page before.
 */
export function reloadOnServiceWorkerUpdate(
  win: Pick<Window, 'location'> = window,
  nav: Navigator = navigator,
): void {
  const sw = nav.serviceWorker;
  if (!sw || typeof sw.addEventListener !== 'function') return;
  const controlledAtLoad = Boolean(sw.controller);
  let reloading = false;
  sw.addEventListener('controllerchange', () => {
    if (!controlledAtLoad || reloading) return;
    reloading = true;
    win.location.reload();
  });
}

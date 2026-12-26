import { effect } from '@preact/signals';
import { host } from './lib/host';
import { APK, lookForVersion, newVersion } from './lib/release';
import { session } from './lib/ride/session';
import { toast } from './ui/toast';

/** Shows an offer now, or once the ride is over. */
function whenIdle(show: () => void) {
  const stop = effect(() => {
    if (session.value) return;
    setTimeout(show, 0);
    queueMicrotask(() => stop());
  });
}

/** Offers new versions when no ride is running. In browsers it also registers the service worker. */
export async function watchForUpdates() {
  if (host.app) {
    if (await lookForVersion()) whenIdle(() => toast(`Derny ${newVersion.value} is out`, { label: 'Download', run: () => void window.open(APK, '_blank') }));
    return;
  }
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const first = !navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (first || reloading) return;
    reloading = true;
    location.reload();
  });

  const reg = await navigator.serviceWorker.register('./sw.js').catch(() => null);
  if (!reg) return;
  const offer = (worker: ServiceWorker) => whenIdle(() => toast('A new version of Derny is ready', { label: 'Update', run: () => worker.postMessage('update') }));
  if (reg.waiting && !first) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
    });
  });
}

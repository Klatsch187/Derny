import { effect } from '@preact/signals';
import { session } from './lib/ride/session';
import { toast } from './ui/toast';

/** Registers the service worker and offers new versions when no ride is running. */
export async function watchForUpdates() {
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
  const offer = (worker: ServiceWorker) => {
    const stop = effect(() => {
      if (session.value) return;
      setTimeout(() => toast('A new version of Derny is ready', { label: 'Update', run: () => worker.postMessage('update') }), 0);
      queueMicrotask(() => stop());
    });
  };
  if (reg.waiting && !first) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
    });
  });
}

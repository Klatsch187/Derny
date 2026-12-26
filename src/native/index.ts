import { App } from '@capacitor/app';
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { STRAVA_CONNECTION } from '../lib/features';
import { host } from '../lib/host';
import { session } from '../lib/ride/session';
import { letGo, lookAgain } from '../lib/store/devices';
import { finishSignIn, isWayBack, signInPending } from '../lib/strava/link';
import { go, path } from '../ui/router';
import { startBluetooth } from './bluetooth';

/** The Android side, see android/app/src/main/java/.../DernyPlugin.java. */
interface DernyPlugin {
  keepScreenOn(o: { on: boolean }): Promise<void>;
  riding(o: { title: string; text: string; devices: boolean }): Promise<void>;
  rideOver(): Promise<void>;
  popOut(): Promise<void>;
  say(o: { text: string }): Promise<void>;
  /** Opens Android's save dialog. `data` is base64. */
  saveFile(o: { name: string; data: string }): Promise<{ saved: boolean }>;
  addListener(event: 'small', fn: (e: { small: boolean }) => void): Promise<PluginListenerHandle>;
}

const derny = registerPlugin<DernyPlugin>('Derny');

const quietly = (p: Promise<unknown>) => void p.catch((e: unknown) => console.warn(e));

function base64(content: string | Uint8Array): string {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Runs before anything else in the Android app and replaces what a browser would do. */
export function startApp() {
  startBluetooth();
  // Otherwise the page stays zoomed in when it grows back from the small window.
  document.querySelector<HTMLMetaElement>('meta[name=viewport]')!.content += ', minimum-scale=1, maximum-scale=1';

  Object.assign(host, {
    app: true,
    fileTypes: () => undefined, // Android would grey out types it doesn't know, like .zwo
    saveFile: async (name, content) => (await derny.saveFile({ name, data: base64(content) })).saved,
    // Not the page itself but the app, see the intent filter in AndroidManifest.xml.
    comeBack: () => 'derny://klatsch187.github.io/strava',
    keepAwake: async (on) => quietly(derny.keepScreenOn({ on })),
    canSpeak: () => true,
    say: (text) => quietly(derny.say({ text })),
    riding: (now) => quietly(now ? derny.riding(now) : derny.rideOver()),
    popOut: () => quietly(derny.popOut()),
  } satisfies Partial<typeof host>);

  void derny.addListener('small', (e) => (host.small.value = e.small));

  // Strava sends the rider back with an address that opens the app, see AndroidManifest.xml. Android hands the same
  // address over again when it restarts the app later, but then nobody is waiting for it any more.
  if (STRAVA_CONNECTION) {
    void App.addListener('appUrlOpen', async ({ url }) => {
      if (!isWayBack(url) || !(await signInPending())) return;
      go('/settings');
      void finishSignIn(url);
    });
  }

  void App.addListener('backButton', ({ canGoBack }) => {
    const sheet = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1);
    if (sheet) sheet.dispatchEvent(new Event('cancel', { cancelable: true }));
    else if (canGoBack && path.value !== '/') history.back();
    else void App.minimizeApp();
  });

  // Out of sight and no ride running: free the trainer and the strap for other apps.
  void App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) return lookAgain();
    const phase = session.value?.engine.phase.value;
    if ((!phase || phase === 'ready') && path.value !== '/health/check') letGo();
  });
}

import { signal } from '@preact/signals';

/**
 * The few things that work differently in the Android app than in a browser.
 * These are the browser's versions; the app replaces them when it starts (see src/native).
 */

let lock: WakeLockSentinel | null = null;

export const host = {
  /** True in the Android app. */
  app: false,

  /** Shrunk to a small window on top of other apps. */
  small: signal(false),

  /** Hands over a generated file. Resolves to false if the person changed their mind. */
  async saveFile(name: string, content: string | Uint8Array, type: string): Promise<boolean> {
    const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  },

  /** What a file picker offers, as a list for `accept`. */
  fileTypes: (types: string): string | undefined => types,

  /** Keeps the screen on. Browsers forget this when the page was hidden, so ask again then. */
  async keepAwake(on: boolean): Promise<void> {
    if (!on) {
      void lock?.release().catch(() => {});
      lock = null;
      return;
    }
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      lock = null; // not supported, or the battery is low
    }
  },

  /** Where Strava sends the rider back to after the sign-in. */
  comeBack: () => `${location.origin}${location.pathname}`,

  canSpeak: () => typeof speechSynthesis !== 'undefined',

  say(text: string): void {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    speechSynthesis.speak(u);
  },

  /** What the ride is doing, for keeping it alive behind other apps; null when it is over. */
  riding(_now: { title: string; text: string; devices: boolean } | null): void {},

  /** Shows the ride in a small window on top of other apps, where the system can do that. */
  popOut: null as (() => void) | null,
};

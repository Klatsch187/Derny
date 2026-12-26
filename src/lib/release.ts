import { signal } from '@preact/signals';
import { host } from './host';
import { kvGet, kvSet } from './store/db';

declare const __VERSION__: string;

export const VERSION = __VERSION__;
export const REPO = 'https://github.com/Klatsch187/Derny';
/** Always the newest version of the Android app. */
export const APK = `${REPO}/releases/latest/download/Derny.apk`;

/** In a browser on an Android phone, where the app would be the better choice. */
export const phoneBrowser = () => /Android/.test(navigator.userAgent) && !host.app;

const DAY = 86_400_000;

/** The number of a newer version of the Android app than this one, or null. */
export const newVersion = signal<string | null>(null);

/** Compares versions like 1.10.0 and 1.9.2. */
export function newer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number)) as [number[], number[]];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** Fills `newVersion`. Asks GitHub at most once a day; true if it did and there is a newer version. */
export async function lookForVersion(now = Date.now()): Promise<boolean> {
  let latest = await kvGet<{ version: string; at: number }>('latest-version');
  const ask = now - (latest?.at ?? 0) >= DAY;
  if (ask) {
    try {
      const res = await fetch('https://api.github.com/repos/Klatsch187/Derny/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
      if (!res.ok) throw new Error(String(res.status));
      const { tag_name } = (await res.json()) as { tag_name: string };
      await kvSet('latest-version', (latest = { version: tag_name.replace(/^v/, ''), at: now }));
    } catch {
      // Offline. What was found earlier still counts.
    }
  }
  newVersion.value = latest && newer(latest.version, VERSION) ? latest.version : null;
  return ask && newVersion.value !== null;
}

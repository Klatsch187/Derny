import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lookForVersion, newer, newVersion } from '../../src/lib/release';

const DAY = 86_400_000;

describe('new versions of the app', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('compares numbers, not text', () => {
    expect(newer('1.10.0', '1.9.2')).toBe(true);
    expect(newer('1.9.2', '1.9.2')).toBe(false);
    expect(newer('1.9.1', '1.9.2')).toBe(false);
    expect(newer('2.0.0', '1.99.99')).toBe(true);
  });

  it('asks GitHub once a day and remembers what it found, also offline', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ tag_name: 'v99.10.0' })));
    vi.stubGlobal('fetch', fetch);
    expect(await lookForVersion(1e12)).toBe(true);
    expect(newVersion.value).toBe('99.10.0');

    newVersion.value = null; // the app was opened again an hour later
    expect(await lookForVersion(1e12 + DAY / 24)).toBe(false);
    expect(newVersion.value).toBe('99.10.0');
    expect(fetch).toHaveBeenCalledTimes(1);

    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('offline')));
    await lookForVersion(1e12 + 2 * DAY);
    expect(newVersion.value).toBe('99.10.0');

    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ tag_name: 'v0.0.1' })));
    expect(await lookForVersion(1e12 + 3 * DAY)).toBe(false);
    expect(newVersion.value).toBeNull();
  });
});

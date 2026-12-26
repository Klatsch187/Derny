import { computed, signal } from '@preact/signals';
import { kvDelete, kvGet, kvSet } from '../store/db';
import { everything, putActivity, putBody, putPlan, putProfile, putRide, putWorkout, rideData, setChangeListener } from '../store/state';
import { GitHubSync, SyncError, type LocalStore, type RemoteMemory, type RepoConfig } from './github';

/** Runs the GitHub backup in the background: after rides, after edits, and when the app opens. */

export const config = signal<RepoConfig | null>(null);
export const syncing = signal(false);
export const syncError = signal<string | null>(null);
export const lastSync = signal<number | null>(null);
export const syncOn = computed(() => config.value !== null);

const store: LocalStore = {
  all: everything,
  data: rideData,
  putWorkout: (w) => putWorkout(w, false),
  putRide: (r, d) => putRide(r, d, false),
  putBody: (b) => putBody(b, false),
  putProfile: (p) => putProfile(p, false),
  putPlan: (p) => putPlan(p, false),
  putActivity: (a) => putActivity(a, false),
};

let timer: ReturnType<typeof setTimeout> | undefined;
let again = false;

export async function syncNow(): Promise<void> {
  const c = config.value;
  if (!c) return;
  if (syncing.value) {
    again = true;
    return;
  }
  clearTimeout(timer);
  syncing.value = true;
  try {
    const memory = await kvGet<RemoteMemory>('remote');
    const { memory: next } = await new GitHubSync(c).sync(store, memory);
    await kvSet('remote', next);
    lastSync.value = Date.now();
    await kvSet('lastSync', lastSync.value);
    syncError.value = null;
  } catch (e) {
    syncError.value = e instanceof SyncError ? e.message : 'The backup stopped unexpectedly. It will try again.';
    if (!(e instanceof SyncError)) console.error(e);
  } finally {
    syncing.value = false;
  }
  if (again) {
    again = false;
    void syncNow();
  }
}

const later = (ms: number) => {
  if (!config.value) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), ms);
};

export async function startSync() {
  config.value = (await kvGet<RepoConfig>('repo')) ?? null;
  lastSync.value = (await kvGet<number>('lastSync')) ?? null;
  setChangeListener((what) => later(what === 'ride' ? 500 : 15_000));
  addEventListener('online', () => later(1000));
  later(2000);
}

/** Checks the repository before keeping the details. Throws a readable error if something is off. */
export async function connectRepo(c: RepoConfig) {
  await new GitHubSync(c).check();
  await kvSet('repo', c);
  config.value = c;
  syncError.value = null;
  await syncNow();
}

export async function disconnectRepo() {
  clearTimeout(timer);
  config.value = null;
  syncError.value = null;
  await Promise.all([kvDelete('repo'), kvDelete('remote')]);
}

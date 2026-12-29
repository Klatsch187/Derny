import { computed, signal } from '@preact/signals';
import { dayKey, formCurve } from '../metrics/form';
import { NOW, nowWorkout } from '../plan/now';
import type { Activity, Plan, Session } from '../plan/types';
import type { Ride, RideData } from '../ride/types';
import { FADE } from '../fitness/curve';
import type { Who } from '../route/pace';
import { ROUTE, routeWorkout } from '../route/rides';
import { todayKey } from '../today';
import { LIBRARY } from '../workout/library';
import type { Workout } from '../workout/types';
import { db, kvGet, kvSet } from './db';
import { DEFAULT_PREFS, DEFAULT_PROFILE, type Backup, type BodyEntry, type FtpEntry, type Prefs, type Profile } from './types';

export const loaded = signal(false);
export const profile = signal<Profile>(DEFAULT_PROFILE);
export const prefs = signal<Prefs>(DEFAULT_PREFS);

/** Everything including deleted entries, which sync needs. The signals below hide those. */
const allWorkouts = signal<Workout[]>([]);
const allRides = signal<Ride[]>([]);
const allBody = signal<BodyEntry[]>([]);
const allActivities = signal<Activity[]>([]);
const newestPlan = signal<Plan | null>(null);

export const myWorkouts = computed(() => allWorkouts.value.filter((w) => !w.deleted).sort((a, b) => b.updatedAt - a.updatedAt));
export const rides = computed(() => allRides.value.filter((r) => !r.deleted).sort((a, b) => b.startedAt - a.startedAt));
/** Rides that count towards statistics. */
export const realRides = computed(() => rides.value.filter((r) => !r.demo));
export const body = computed(() => allBody.value.filter((b) => !b.deleted).sort((a, b) => (a.date < b.date ? -1 : 1)));

/** Swims, runs, strength and rides outside, the latest first. */
export const activities = computed(() => allActivities.value.filter((a) => !a.deleted).sort((a, b) => (a.date === b.date ? b.updatedAt - a.updatedAt : a.date < b.date ? 1 : -1)));
/** The training plan the rider follows, if there is one. */
export const plan = computed(() => (newestPlan.value && !newestPlan.value.ended ? newestPlan.value : null));

export const form = computed(() =>
  formCurve([...realRides.value.map((r) => ({ date: dayKey(new Date(r.startedAt)), load: r.summary.load })), ...activities.value.map((a) => ({ date: a.date, load: a.load }))], todayKey()),
);

/** Rides from the plan are workouts too. Their ids start with this. */
export const PLANNED = 'plan:';

/** Pep talk in the rides of plans from before version 1.7. */
const CHATTER = / "(?:A touch stronger, still easy|Easy riding to finish|Fast legs, big breaths|Firm and steady|Hold the line|Hold your race position|Just under|Light on the pedals|Over the line|Relax your shoulders|Settle into a rhythm|Smooth circles)"/g;

export function plannedWorkout(s: Session): Workout {
  return { id: PLANNED + s.id, name: s.name, description: s.why, text: (s.text ?? '').replace(CHATTER, ''), builtin: true, ...(s.course ? { course: s.course } : {}), ...(s.test ? { test: s.test } : {}), createdAt: 0, updatedAt: 0 };
}

/** Who rides, which decides how long a road takes. Set by fitness/rider.ts, which knows more than this. */
let rider = (): Who => ({ ftp: profile.value.ftp, kg: profile.value.weight, position: profile.value.race?.position ?? 'road', fade: FADE.usual });
export const whoRides = () => rider();
export const setRider = (fn: typeof rider) => void (rider = fn);

export function findWorkout(id: string): Workout | null {
  if (id.startsWith(PLANNED)) {
    const s = plan.value?.sessions.find((x) => PLANNED + x.id === id && x.text);
    return s ? plannedWorkout(s) : null;
  }
  if (id.startsWith(NOW)) return nowWorkout(id);
  if (id.startsWith(ROUTE)) return routeWorkout(id, whoRides());
  return myWorkouts.value.find((w) => w.id === id) ?? LIBRARY.find((w) => w.id === id) ?? null;
}
export const findRide = (id: string) => rides.value.find((r) => r.id === id) ?? null;

/** Called after every change that should be backed up. Set by the sync module. */
let onChange: (what: 'ride' | 'other') => void = () => {};
export const setChangeListener = (fn: typeof onChange) => void (onChange = fn);

export async function loadState() {
  const d = await db();
  const [w, r, b, p, f, t, a] = await Promise.all([
    d.getAll('workouts'),
    d.getAll('rides'),
    d.getAll('body'),
    kvGet<Profile>('profile'),
    kvGet<Prefs>('prefs'),
    kvGet<Plan>('plan'),
    kvGet<Activity[]>('activities'),
  ]);
  allWorkouts.value = w;
  allRides.value = r;
  allBody.value = b;
  profile.value = { ...DEFAULT_PROFILE, ...p };
  prefs.value = { ...DEFAULT_PREFS, ...f };
  newestPlan.value = t ?? null;
  allActivities.value = a ?? [];
  loaded.value = true;
}

const upsert = <T>(list: T[], item: T, key: (x: T) => string) => [...list.filter((x) => key(x) !== key(item)), item];

/* ---------- workouts ---------- */

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export async function putWorkout(w: Workout, changed = true) {
  await (await db()).put('workouts', w);
  allWorkouts.value = upsert(allWorkouts.value, w, (x) => x.id);
  if (changed) onChange('other');
}

export async function saveWorkout(w: Pick<Workout, 'name' | 'description' | 'text'> & { id?: string }): Promise<Workout> {
  const now = Date.now();
  const existing = w.id ? allWorkouts.value.find((x) => x.id === w.id) : undefined;
  const next: Workout = { id: w.id ?? newId(), name: w.name, description: w.description, text: w.text, createdAt: existing?.createdAt ?? now, updatedAt: now };
  await putWorkout(next);
  return next;
}

export async function deleteWorkout(id: string) {
  const w = allWorkouts.value.find((x) => x.id === id);
  if (w) await putWorkout({ ...w, deleted: true, updatedAt: Date.now() });
}

export async function restoreWorkout(w: Workout) {
  await putWorkout({ ...w, deleted: false, updatedAt: Date.now() });
}

/* ---------- rides ---------- */

export async function putRide(ride: Ride, data: RideData | null, changed = true) {
  const d = await db();
  const tx = d.transaction(['rides', 'rideData'], 'readwrite');
  void tx.objectStore('rides').put(ride);
  if (data) void tx.objectStore('rideData').put(data);
  if (ride.deleted) void tx.objectStore('rideData').delete(ride.id);
  await tx.done;
  allRides.value = upsert(allRides.value, ride, (x) => x.id);
  if (changed && !ride.demo) onChange('ride');
}

/** Called with every ride this device has just recorded. */
export let announceRide: (id: string) => void = () => {};
export const whenRideIsSaved = (fn: typeof announceRide) => void (announceRide = fn);

export const rideData = async (id: string) => (await db()).get('rideData', id);

export async function updateRide(id: string, patch: Partial<Pick<Ride, 'name' | 'effort' | 'note'>>) {
  const r = allRides.value.find((x) => x.id === id);
  if (r) await putRide({ ...r, ...patch, updatedAt: Date.now() }, null);
}

export async function deleteRide(id: string) {
  const r = allRides.value.find((x) => x.id === id);
  if (!r) return;
  if (r.demo) {
    // Demo rides never leave the device, so nothing needs to remember them.
    const d = await db();
    await Promise.all([d.delete('rides', id), d.delete('rideData', id)]);
    allRides.value = allRides.value.filter((x) => x.id !== id);
    return;
  }
  await putRide({ ...r, deleted: true, updatedAt: Date.now() }, null);
}

/* ---------- body ---------- */

export async function putBody(b: BodyEntry, changed = true) {
  await (await db()).put('body', b);
  allBody.value = upsert(allBody.value, b, (x) => x.date);
  if (changed) onChange('other');
}

export async function saveBody(date: string, patch: Partial<Pick<BodyEntry, 'weight' | 'restingHr' | 'hrv' | 'sleep'>>) {
  const before = allBody.value.find((b) => b.date === date && !b.deleted);
  const next: BodyEntry = { ...before, date, ...patch, updatedAt: Date.now() };
  for (const k of ['weight', 'restingHr', 'hrv', 'sleep'] as const) if (next[k] === undefined) delete next[k];
  const empty = next.weight === undefined && next.restingHr === undefined && next.hrv === undefined && next.sleep === undefined;
  await putBody(empty ? { date, updatedAt: next.updatedAt, deleted: true } : next);
  // The newest weight and resting heart rate are also the ones to train with.
  const latest = body.value.at(-1);
  if (latest?.date === date) {
    const p: Partial<Profile> = {};
    if (patch.weight) p.weight = patch.weight;
    if (patch.restingHr) p.restingHr = patch.restingHr;
    if (Object.keys(p).length) await saveProfile(p);
  }
}

/* ---------- plan and other trainings ---------- */

export async function putPlan(p: Plan, changed = true) {
  newestPlan.value = p;
  await kvSet('plan', p);
  if (changed) onChange('other');
}

export async function putActivity(a: Activity, changed = true) {
  allActivities.value = upsert(allActivities.value, a, (x) => x.id);
  await kvSet('activities', allActivities.value);
  if (changed) onChange('ride');
}

export async function deleteActivity(id: string) {
  const a = allActivities.value.find((x) => x.id === id);
  if (a) await putActivity({ ...a, deleted: true, updatedAt: Date.now() });
}

/* ---------- profile and preferences ---------- */

export async function putProfile(p: Profile, changed = true) {
  profile.value = p;
  await kvSet('profile', p);
  if (changed) onChange('other');
}

/** Saves numbers. `source` says where a new FTP comes from, if the rider hasn't typed it in. */
export async function saveProfile(patch: Partial<Omit<Profile, 'ftpHistory' | 'updatedAt'>>, source: Pick<FtpEntry, 'by' | 'ride' | 'from' | 'guess'> = {}) {
  const now = profile.value;
  const next: Profile = { ...now, ...patch, updatedAt: Date.now() };
  if (patch.ftp && (patch.ftp !== now.ftp || !now.ftpHistory.length || source.guess !== undefined)) {
    const date = dayKey(new Date());
    // One entry a day is enough, but what the rider says and what the rides say are two things.
    const other = (h: FtpEntry) => (h.date !== date || h.by !== source.by) && !(source.ride && h.ride === source.ride);
    next.ftpHistory = [...now.ftpHistory.filter(other), { date, ftp: patch.ftp, ...source, at: Date.now() }];
  }
  await putProfile(next);
}

export async function savePrefs(patch: Partial<Prefs>) {
  prefs.value = { ...prefs.value, ...patch };
  await kvSet('prefs', prefs.value);
}

/* ---------- backup ---------- */

/** All entries, deleted ones included, for sync. */
export const everything = () => ({ workouts: allWorkouts.value, rides: allRides.value, body: allBody.value, profile: profile.value, plan: newestPlan.value, activities: allActivities.value });

export async function makeBackup(): Promise<Backup> {
  const list = realRides.value;
  return {
    app: 'derny',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: profile.value,
    workouts: myWorkouts.value,
    body: body.value,
    plan: plan.value,
    activities: activities.value,
    rides: await Promise.all(list.map(async (ride) => ({ ride, data: (await rideData(ride.id)) ?? null }))),
  };
}

/** Adds what's missing and takes the newer version of what exists. Returns how much came in. */
export async function readBackup(json: string): Promise<{ rides: number; workouts: number; days: number; others: number; plan: boolean }> {
  let b: Backup;
  try {
    b = JSON.parse(json) as Backup;
  } catch {
    throw new Error("This isn't a Derny backup file.");
  }
  if (b?.app !== 'derny' || !Array.isArray(b.rides)) throw new Error("This isn't a Derny backup file.");
  const newer = <T extends { updatedAt: number }>(mine: T | undefined, theirs: T) => !mine || theirs.updatedAt > mine.updatedAt;
  const count = { rides: 0, workouts: 0, days: 0, others: 0, plan: false };
  for (const w of b.workouts ?? []) if (newer(allWorkouts.value.find((x) => x.id === w.id), w)) (await putWorkout(w), count.workouts++);
  for (const d of b.body ?? []) if (newer(allBody.value.find((x) => x.date === d.date), d)) (await putBody(d), count.days++);
  for (const r of b.rides) if (newer(allRides.value.find((x) => x.id === r.ride.id), r.ride)) (await putRide(r.ride, r.data), count.rides++);
  for (const a of b.activities ?? []) if (newer(allActivities.value.find((x) => x.id === a.id), a)) (await putActivity(a), count.others++);
  if (b.plan && newer(newestPlan.value ?? undefined, b.plan)) (await putPlan(b.plan), (count.plan = true));
  if (b.profile && newer(profile.value, b.profile)) await putProfile({ ...DEFAULT_PROFILE, ...b.profile });
  return count;
}

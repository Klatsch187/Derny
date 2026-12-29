import { computed } from '@preact/signals';
import { dayKey } from '../metrics/form';
import { ftpFromTest, READ, reread } from '../ride/summary';
import type { Ride } from '../ride/types';
import { activities, findRide, plan, profile, putProfile, putRide, realRides, rideData, saveProfile } from '../store/state';
import { DEFAULT_PROFILE } from '../store/types';
import { follow, learn, type Fitness, type Lesson, type Rider, type Said, type Seen } from './learn';

/** The rider's fitness as Derny sees it now, and how a new ride moves the numbers that training is based on. */

const DAY = 86_400_000;
const startOf = (day: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
};

/** Seconds from which on a ride is long enough to be asked how hard it was. */
export const ENOUGH = 600;

/**
 * A test, with the FTP it stands for. A low result only counts if the rider has used it, or if the ride shows that it
 * was everything they had. Otherwise the doorbell may have rung.
 */
const testOf = (r: Ride): Seen['test'] => {
  const kind = r.test;
  const result = kind ? ftpFromTest(kind, r.summary) : null;
  if (!kind || !result) return undefined;
  const { ftpHistory, maxHr } = profile.value;
  const day = dayKey(new Date(r.startedAt));
  const used = ftpHistory.some((h) => h.by !== 'rides' && h.ftp === result.ftp && (h.ride === r.id || (!h.at && h.date === day)));
  return { ftp: result.ftp, kind, sure: used || (r.effort ?? 0) >= 9 || (r.summary.evidence?.top ?? 0) >= 0.92 * maxHr };
};

const seenFrom = (r: Ride): Seen => {
  const test = testOf(r);
  const effort = r.effort && r.summary.seconds >= ENOUGH ? r.effort : 0;
  return { id: r.id, at: r.startedAt, ftp: r.ftp, evidence: r.summary.evidence ?? null, peaks: r.summary.peaks, ...(test ? { test } : {}), ...(effort ? { effort } : {}) };
};

const seen = computed(() => realRides.value.map(seenFrom));

/** What the rider has typed in. Results of tests and of rides are part of the rides already. */
const said = computed((): Said[] => {
  const tests = seen.value.filter((r) => r.test);
  return profile.value.ftpHistory
    .filter((h) => !h.by)
    // Older versions didn't write down that a number came from a test.
    .filter((h) => h.at || !tests.some((t) => t.test!.ftp === h.ftp && dayKey(new Date(t.at)) === h.date))
    .map((h, i) => {
      // Whoever made a plan was asked whether they know their FTP.
      const guess = h.guess ?? (i === 0 && plan.value?.input.ftpKnown === false ? true : undefined);
      return { at: h.at ?? startOf(h.date), ftp: h.ftp, ...(guess === undefined ? {} : { guess }) };
    });
});

const rider = computed((): Rider => {
  const { ftp, maxHr, restingHr } = profile.value;
  const top = Math.max(0, ...realRides.value.map((r) => r.summary.evidence?.top ?? 0));
  const untouched = maxHr === DEFAULT_PROFILE.maxHr && restingHr === DEFAULT_PROFILE.restingHr;
  return { ftp, maxHr, restingHr, maxHrFrom: top >= maxHr - 3 ? 'seen' : untouched ? 'guess' : 'said' };
});

/** Rides outside, runs and swims keep a rider fit too, although they show no watts. */
const active = computed(() => activities.value.filter((a) => a.sport !== 'strength' && a.minutes >= 20).map((a) => startOf(a.date) + DAY / 2));

export const fitness = computed((): Fitness => learn(rider.value, seen.value, said.value, active.value));

export const lessonOf = (id: string): Lesson | null => fitness.value.lessons.find((l) => l.id === id) ?? null;

/** The change of the FTP that a ride has brought, if there was one. */
export const changeBy = (id: string) => profile.value.ftpHistory.find((h) => h.by === 'rides' && h.ride === id) ?? null;

const endOf = (r: Ride) => r.startedAt + r.summary.seconds * 1000;

/** Highest believable jump of the maximum heart rate. More is a sensor that has lost its grip. */
const JUMP = 15;

/**
 * Where the FTP goes after a ride: step by step, but after a test at once. Then it never goes beyond what the test has
 * shown, because nobody trains better with more than they can do.
 */
function nextFtp(ride: Ride, now: number, sure: boolean): number {
  const f = fitness.value;
  if (!ride.test) return follow(now, f, sure) ?? now;
  // One that was cut short says nothing.
  if (lessonOf(ride.id)?.because.test === undefined) return now;
  return follow(now, { ...f, ftp: Math.min(f.ftp, testOf(ride)!.ftp) }, false) ?? now;
}

/**
 * Takes the newest ride into account. It can be called again when the rider has said how hard the ride was: then the
 * result replaces the first one instead of adding to it.
 */
export async function learnFrom(id: string): Promise<void> {
  const ride = findRide(id);
  if (!ride || ride.demo || realRides.value[0]?.id !== id) return;
  const p = profile.value;
  const top = ride.summary.evidence?.top ?? 0;
  if (top > p.maxHr && top <= p.maxHr + JUMP) await saveProfile({ maxHr: top });
  if (p.learn === false) return;
  const mine = changeBy(id);
  // The rider knows better: a number that they have chosen after the ride stays.
  if (p.ftpHistory.some((h) => h.by !== 'rides' && (h.at ?? 0) >= endOf(ride) && h.at! >= (mine?.at ?? 0))) return;
  // Something newer has moved the FTP since.
  if (mine && p.ftp !== mine.ftp) return;
  const base = mine?.from ?? p.ftp;
  // Without any other entry the FTP is the number that Derny started with. A guess isn't worth more: both make way at once.
  const sure = p.ftpHistory.some((h) => h.ride !== id && !h.guess);
  const next = nextFtp(ride, base, sure);
  if (next === p.ftp) return;
  if (next !== base) return saveProfile({ ftp: next, ...(ride.test ? { set: true } : {}) }, { by: 'rides', ride: id, from: base });
  // On second thoughts it stays as it was.
  await putProfile({ ...p, ftp: base, ftpHistory: p.ftpHistory.filter((h) => h.ride !== id), updatedAt: Date.now() });
}

/** The rider doesn't agree with what a ride has done to the FTP. That counts as if they had typed in the old one. */
export async function undoChange(id: string) {
  const c = changeBy(id);
  if (!c?.from) return;
  const p = profile.value;
  const now = Date.now();
  await putProfile({ ...p, ftp: c.from, ftpHistory: [...p.ftpHistory.filter((h) => h.ride !== id), { date: dayKey(new Date(now)), ftp: c.from, at: now }], updatedAt: now });
}

/** Works out what older rides say, as far as Derny has learned to read them since. Stays on this device, so that nothing has to be sent again. */
export async function catchUp() {
  for (const r of realRides.value) {
    if ((r.summary.read ?? 0) >= READ) continue;
    const data = await rideData(r.id);
    const now = findRide(r.id);
    if (data && now) await putRide(reread(now, data.streams), null, false);
  }
}

/** The FTP that the rides point to, if it is far enough from the one in use to be worth a word. */
export const better = computed((): number | null => {
  const f = fitness.value;
  if (!f.beats && !f.ratings && !f.tests) return null;
  const gap = Math.abs(f.ftp / profile.value.ftp - 1);
  return f.doubt <= 0.13 && gap >= 0.03 ? Math.round(f.ftp) : null;
});

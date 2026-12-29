import { computed } from '@preact/signals';
import { expectedEffort } from '../fitness/evidence';
import { changeBy, fitness, learnFrom } from '../fitness/now';
import { tiredness } from '../fitness/tired';
import { addDays, dayKey, weekStart } from '../metrics/form';
import type { Ride } from '../ride/types';
import { rightNow, todayKey } from '../today';
import { activities, body, deleteActivity, findRide, form, newId, plan, PLANNED, plannedWorkout, prefs, profile, putActivity, putPlan, realRides, updateRide, whoRides } from '../store/state';
import { LIBRARY } from '../workout/library';
import type { Workout } from '../workout/types';
import { adapted, contentOf, judgeSession, reasonFor, rungOf, withContent, workDone, type Went } from './adapt';
import { isHard, type Option } from './advise';
import { described, rungFrom } from './bike';
import { daysBetween } from './build';
import { eased } from './ease';
import { fitted } from './fit';
import { brickOf, demanding as tough, goodToday, instead, kindOf, weekWith, type Around, type Instead, type Item } from './instead';
import { loadFrom, nextWalk } from './land';
import { best, type Moment, type Training } from './moment';
import { isIntervals, make, madeOf, nowId, nowWorkout } from './now';
import { isLegs, legsDone, musclesOf, strengthLoad } from './strength';
import type { Activity, Content, Muscles, Plan, PlanInput, Session, Sport } from './types';

/** The plan the rider follows: what is done, what comes next, and how it changes on the way. */

export type Status = 'done' | 'skipped' | 'missed' | 'open';

/** What the rider really did for a training. */
export interface Result {
  minutes: number;
  load: number;
  ride?: Ride;
  activity?: Activity;
}

const rideDay = (r: Ride) => dayKey(new Date(r.startedAt));

const planned = computed(() => {
  const best = new Map<string, Ride>();
  for (const r of realRides.value) {
    if (!r.workoutId?.startsWith(PLANNED)) continue;
    const id = r.workoutId.slice(PLANNED.length);
    if (r.summary.seconds > (best.get(id)?.summary.seconds ?? 0)) best.set(id, r);
  }
  return best;
});

/** A ride that was stopped right after the start doesn't count. */
const ENOUGH = 0.4;

export function resultOf(s: Session): Result | null {
  const linked = s.rideId ? realRides.value.find((r) => r.id === s.rideId) : undefined;
  const own = planned.value.get(s.id);
  const ride = linked ?? (own && own.summary.seconds / 60 >= s.minutes * ENOUGH ? own : undefined);
  if (ride) return { minutes: Math.round(ride.summary.seconds / 60), load: ride.summary.load, ride };
  const activity = activities.value.find((a) => a.sessionId === s.id);
  return activity ? { minutes: activity.minutes, load: activity.load, activity } : null;
}

export function statusOf(s: Session, today = todayKey()): Status {
  if (resultOf(s)) return 'done';
  if (s.skipped) return 'skipped';
  return s.date < today ? 'missed' : 'open';
}

export const sessionsOn = (p: Plan, day: string) => p.sessions.filter((s) => s.date === day);
export const sessionsIn = (p: Plan, week: string) => p.sessions.filter((s) => s.date >= week && s.date < addDays(week, 7));
export const findSession = (id: string) => plan.value?.sessions.find((s) => s.id === id) ?? null;

/** Hard or long: what needs fresh legs. */
const demanding = (s: Session) => s.sport !== 'strength' && s.sport !== 'swim' && (isHard(s) || s.role.startsWith('long') || !!s.test);

/** What a leg day right next to a training means for it, or the other way round. */
export function legsNote(p: Plan, s: Session): string | null {
  if (s.sport === 'swim' || s.sport === 'race' || statusOf(s) !== 'open') return null;
  const others = (day: string) => sessionsOn(p, day).filter((x) => x.id !== s.id && !x.skipped);
  const same = others(s.date);
  if (s.sport === 'strength') {
    if (!isLegs(s)) return null;
    const hard = same.find(demanding);
    if (hard) return `${hard.name} first, then a 3 h gap.`;
    return same.some((x) => x.sport !== 'strength') ? 'Any order today, best with a 3 h gap.' : null;
  }
  const legs = (day: string) => others(day).some((x) => isLegs(x) && statusOf(x) !== 'missed') || !!legsDone(activities.value, day);
  if (legs(s.date)) return demanding(s) ? 'Leg day too: this first, then a 3 h gap.' : 'Leg day too: any order, best with a 3 h gap.';
  if (demanding(s) && legs(addDays(s.date, -1))) return 'Leg day the day before. Heavy legs? Move or ease it.';
  return null;
}

/** Rides that belong to no training of the plan yet, for the day of a session and the days around it. */
export function looseRides(p: Plan, s: Session): Ride[] {
  const taken = new Set(p.sessions.flatMap((x) => (x.rideId ? [x.rideId] : [])));
  return realRides.value.filter((r) => Math.abs(daysBetween(rideDay(r), s.date)) <= 1 && !taken.has(r.id) && !(r.workoutId?.startsWith(PLANNED) && planned.value.get(r.workoutId.slice(PLANNED.length)) === r));
}

/* ---------- changes ---------- */

const change = (id: string, patch: (s: Session) => Session) => {
  const p = plan.value;
  if (!p) return Promise.resolve();
  const sessions = p.sessions.map((s) => (s.id === id ? patch(s) : s)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return putPlan({ ...p, sessions, updatedAt: Date.now() });
};

export const moveSession = (id: string, date: string) =>
  change(id, (s) => {
    const { was = s.date, ...rest } = s;
    return { ...rest, date, ...(was === date ? {} : { was }) };
  });

/** Leaves out a training, or puts it back. The run right after a long ride goes with the ride. */
export async function skipSession(id: string, skipped: boolean) {
  const s = findSession(id);
  const brick = s && brickOf(s, plan.value!.sessions.filter((x) => (skipped ? !x.skipped && !resultOf(x) : x.instead)));
  const put = (x: Session): Session => {
    const { skipped: _, instead: __, ...rest } = x;
    return skipped ? { ...rest, skipped, ...(x.id === id ? {} : { instead: true }) } : rest;
  };
  await change(id, put);
  if (brick) await change(brick.id, put);
  await adaptPlan();
}

export async function linkRide(id: string, rideId: string | null) {
  await change(id, (s) => {
    const { rideId: _, skipped: __, ...rest } = s;
    return rideId ? { ...rest, rideId } : s.skipped ? { ...rest, skipped: true } : rest;
  });
  await adaptPlan();
}

/* ---------- when a training falls out ---------- */

/** Minutes from which on a training counts as a long one. */
const LONG: Partial<Record<Sport, number>> = { bike: 100, run: 70, swim: 90 };

/** How hard a ride was, 1 to 10: what the rider says, otherwise what its watts say. */
const feltLike = (r: Ride) => r.effort ?? (r.summary.evidence ? expectedEffort(r.summary.evidence.strain) : (r.summary.intensity ?? 0) >= 0.88 ? 7 : 3);

/** Everything that was done, planned or not, as far as it matters for what comes next. The latest last. */
const trainings = computed((): Training[] => {
  const p = plan.value;
  const of = new Map<string, Session>();
  for (const s of p?.sessions ?? []) {
    const r = resultOf(s);
    if (r) of.set(r.ride?.id ?? r.activity!.id, s);
  }
  const since = addDays(todayKey(), -34);
  const rides = realRides.value.flatMap((r): (Training & { at: number })[] => {
    const date = rideDay(r);
    const minutes = Math.round(r.summary.seconds / 60);
    if (date < since || minutes < 10) return [];
    const s = of.get(r.id);
    const kind = s ? kindOf(s) : r.test ? 'test' : feltLike(r) >= 6 ? 'hard' : minutes >= LONG.bike! ? 'long' : 'easy';
    return [{ date, sport: 'bike', kind, name: r.name, minutes, at: r.startedAt, ...(r.summary.powerZones ? { zones: r.summary.powerZones } : {}) }];
  });
  const others = activities.value.flatMap((a): (Training & { at: number })[] => {
    if (a.date < since) return [];
    const s = a.sessionId ? of.get(a.id) : undefined;
    const kind = s ? kindOf(s) : a.sport === 'strength' ? (isLegs(a) ? 'legs' : 'upper') : a.sport === 'race' ? 'race' : a.effort >= 6 && a.sport !== 'swim' ? 'hard' : a.minutes >= LONG[a.sport]! ? 'long' : 'easy';
    return [{ date: a.date, sport: a.sport, kind, name: a.name, minutes: a.minutes, at: a.updatedAt }];
  });
  return [...rides, ...others].sort((x, y) => (x.date === y.date ? x.at - y.at : x.date < y.date ? -1 : 1));
});

const clockOf = (now: Date) => now.getHours() * 60 + now.getMinutes();
/** Nobody starts anything after half past eight just because it fell out on another day. */
const EVENING = 20 * 60 + 30;

const around = (now = rightNow()): Around => {
  const today = todayKey();
  return { today, late: clockOf(now) >= EVENING, open: (s) => statusOf(s, today) === 'open', done: (day): Item[] => trainings.value.filter((x) => x.date === day), id: newId };
};

/** What could be done instead of a training of the plan, the best first. */
export const insteadOf = (s: Session): Instead[] => (plan.value ? instead(plan.value, s, around()) : []);

/** Minutes and load of its week, as planned and without it. */
export const weekOf = (s: Session) => ({ planned: weekWith(plan.value!, s, around()), without: weekWith(plan.value!, s, around(), true) });

/** Changes the plan, and gives back how to undo that. */
export async function take(o: Pick<Instead, 'sessions'>): Promise<() => Promise<void>> {
  const before = plan.value;
  if (!before) return () => Promise.resolve();
  await putPlan({ ...before, sessions: o.sessions, updatedAt: Date.now() });
  await adaptPlan();
  return () => putPlan({ ...before, updatedAt: Date.now() });
}

/* ---------- the best ride for right now ---------- */

/** A ride of the plan for the time there is. It still counts for the plan, see `settle`. */
export function cutTo(s: Session, minutes: number): Workout {
  const w = plannedWorkout(s);
  if (Math.abs(minutes - s.minutes) < 5) return w;
  const c = plan.value && fitted(s, minutes, plan.value);
  return c?.text ? { ...w, name: c.name, description: c.why, text: c.text, course: c.course } : w;
}

/** Bedtime is around eleven, and the last hour before it should be calm. */
const CALM = 22 * 60;

type Situation = Omit<Moment, 'minutes' | 'late'>;
let known: { key: unknown[]; value: Situation } | null = null;

/** Everything about the moment except the time of day. Only worked out anew when something has changed. */
function situation(): Situation {
  const today = todayKey();
  const key = [today, plan.value, realRides.value, activities.value, body.value, profile.value];
  if (known && key.every((k, i) => k === known!.key[i])) return known.value;
  const p = plan.value;
  const done = trainings.value.filter((x) => x.date >= addDays(today, -27) && x.date <= today);
  const mine = p ? sessionsIn(p, weekStart(today)) : [];
  const state = tiredness(fitness.value, body.value, today, (t) => dayKey(new Date(t)));
  const hours = recentTraining(today)?.hours ?? 0;
  const curve = form.value;
  const hard = done.findLast((x) => tough(x) && x.sport !== 'strength');
  const idle = hard ? daysBetween(hard.date, today) : 28;
  const levels = ladders(p, today);
  // As after a break in a plan, it starts a step or two lower.
  if (idle > 13) for (const f of Object.keys(levels)) levels[f] = Math.max(0, levels[f]! - (idle >= 28 ? 3 : 1));
  const value: Situation = {
    today,
    done,
    ahead: (p?.sessions ?? []).filter((s) => s.date >= today && s.date < addDays(today, 9) && statusOf(s, today) === 'open').map((s) => ({ date: s.date, sport: s.sport, kind: kindOf(s), name: s.name, minutes: s.minutes })),
    tired: state?.tired ? state.text : null,
    // Fitness is an average over six weeks. Before that it only looks as if everything was too much.
    form: curve.length >= 42 ? curve.at(-1)!.form : null,
    unsure: fitness.value.doubt > 0.13,
    levels,
    entry: hours >= 8 ? 2 : hours >= 4.5 ? 1 : 0,
    plan: p ? { light: p.weeks.findLast((w) => w.start <= today)?.rest ?? false, hard: new Set(mine.filter((s) => ['hard', 'legs', 'test'].includes(kindOf(s))).map((s) => s.date)).size } : null,
    // Whoever has just left out the one of today doesn't want to see it again.
    missed: mine.filter((s) => s.sport === 'bike' && s.text && !s.instead && s.date < today && ['missed', 'skipped'].includes(statusOf(s, today)) && s.date >= p!.from).map((session) => ({ session, good: goodToday(p!, session, around()) })),
  };
  known = { key, value };
  return value;
}

/** The best ride for as long as the rider has, and why. */
export function bestNow(minutes: number, now = rightNow()): { workout: Workout; because: string } {
  const clock = clockOf(now);
  const s = best({ ...situation(), minutes, late: clock + minutes > CALM || clock < 4 * 60 });
  const workout = s.session ? cutTo(s.session, minutes) : s.test ? LIBRARY.find((w) => w.id === 'ftp-ramp')! : nowWorkout(nowId(s.made!))!;
  return { workout, because: s.because };
}

/** Times to choose from, in minutes. */
export const TIMES = [20, 30, 45, 60, 90, 120];

/** The time that suits this rider: what they chose last, otherwise what their rides usually take. */
export function usualTime(): number {
  if (prefs.value.minutes) return prefs.value.minutes;
  const list = realRides.value.slice(0, 8).map((r) => r.summary.seconds / 60).filter((m) => m >= 15).sort((a, b) => a - b);
  const mid = list.length ? list[Math.floor(list.length / 2)]! : 45;
  return TIMES.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
}

const bare = (s: Session): Session => ({
  id: s.id,
  date: s.date,
  sport: s.sport,
  role: s.role,
  ...contentOf(s),
  ...(s.rideId ? { rideId: s.rideId } : {}),
  ...(s.was ? { was: s.was } : {}),
  ...(s.base ? { base: s.base } : {}),
});

const walkIn = (p: Plan, day: string) => p.weeks.findLast((w) => w.start <= day)?.walk ?? null;

/** What an easier version would be, or null if it can't get easier. */
export const easier = (s: Session): Content | null => (plan.value && !s.full ? eased(s, plan.value.input, plan.value.style, walkIn(plan.value, s.date)) : null);

export const easeSession = (id: string) =>
  change(id, (s) => {
    const e = easier(s);
    if (!e) return s;
    return { ...withContent(bare(s), e), full: contentOf(s) };
  });

export const restoreSession = (id: string) =>
  change(id, (s) => {
    if (!s.full) return s;
    return withContent(bare(s), s.full);
  });

/** Writes down a training that didn't happen on the trainer. */
export async function logActivity(a: { date: string; sport: Sport; name: string; minutes: number; effort: number; muscles?: Muscles; sessionId?: string; id?: string }) {
  // The plan knows how much of an interval session is rest; a number for the effort alone doesn't.
  const s = a.sessionId ? findSession(a.sessionId) : null;
  const share = s ? s.load / Math.max(1, loadFrom(s.minutes, s.effort)) : 1;
  const muscles = musclesOf(s ?? a);
  const load = muscles ? strengthLoad(a.minutes, a.effort, muscles) : Math.round(loadFrom(a.minutes, a.effort) * (a.effort === s?.effort ? share : Math.min(1, share)));
  await putActivity({ id: a.id ?? newId(), date: a.date, sport: a.sport, name: a.name, minutes: a.minutes, effort: a.effort, load, ...(muscles ? { muscles } : {}), ...(a.sessionId ? { sessionId: a.sessionId } : {}), updatedAt: Date.now() });
  await adaptPlan();
}

/** Ticks a session off just as it was planned, or on the day it was missed. */
export const didIt = (s: Session) => logActivity({ date: s.date > todayKey() ? todayKey() : s.date, sport: s.sport, name: s.name, minutes: s.minutes, effort: s.effort, sessionId: s.id });

/** Leg training yesterday that the plan didn't have there, so that today may be too much. */
export function extraLegs(p: Plan, today = todayKey()): Activity | null {
  const day = addDays(today, -1);
  const a = legsDone(activities.value, day);
  return a && !p.sessions.some((s) => isLegs(s) && s.date === day && !s.was) ? a : null;
}

/** Takes back that a training was done. */
export async function undoResult(s: Session) {
  const r = resultOf(s);
  if (r?.activity) {
    await deleteActivity(r.activity.id);
    await adaptPlan();
  } else if (s.rideId) await linkRide(s.id, null);
}

/* ---------- learning from what was done ---------- */

/** How a training of the plan went, or null if it is still to come or says nothing about the next one. */
export function wentOf(s: Session): Went | null {
  const r = resultOf(s);
  // Nobody can climb a ladder by leaving rungs out.
  if (!r) return statusOf(s) === 'open' ? null : { outcome: 'missed', shift: -1 };
  if (r.activity) return judgeSession(s.effort, { share: r.activity.minutes / Math.max(1, s.minutes), effort: r.activity.effort, gaveWay: 0, ftp: 0 });
  // Another ride that only counts for this training was about something else.
  const ride = r.ride!;
  if (ride.workoutId !== PLANNED + s.id || !s.text || !ride.laps.length) return null;
  const moved = changeBy(ride.id);
  return judgeSession(s.effort, { ...workDone(ride, s.text), ...(ride.effort ? { effort: ride.effort } : {}), gaveWay: ride.summary.evidence?.gaveWay ?? 0, ftp: moved?.from ? Math.sign(moved.ftp - moved.from) : 0 });
}

/** Moves the hard trainings that are still to come to where the rider has got to. */
export async function adaptPlan() {
  const p = plan.value;
  if (!p || profile.value.learn === false) return;
  const next = adapted(p, todayKey(), wentOf, (s) => statusOf(s) === 'open');
  if (next !== p) await putPlan(next);
}

/** Why a training isn't what the plan had there at first. */
export const adjustmentOf = (p: Plan, s: Session) => reasonFor(p, s, wentOf);

/** A ride of the plan that was cut to the time there was, or made longer, is what the plan has there from now on. */
async function settle(rideId: string) {
  const r = findRide(rideId);
  const s = r?.workoutId?.startsWith(PLANNED) ? findSession(r.workoutId.slice(PLANNED.length)) : null;
  if (!r?.workoutText || !s?.text || r.workoutText === plannedWorkout(s).text || planned.value.get(s.id) !== r) return;
  const c = { ...described(r.name, r.workoutText, s.why), ...(r.course ? { course: r.course } : {}) };
  if (r.summary.seconds / 60 < c.minutes * ENOUGH) return;
  // The same intervals with more or less around them are still the same rung, and so are more of them.
  const [was, now] = [rungFrom(s.name), rungFrom(r.name)];
  const kept = s.rung && (r.name === s.name || (was && now && was[0] === now[0] && now[1] > was[1]));
  await change(s.id, (x) => ({ ...withContent(x, kept ? { ...c, rung: s.rung! } : c), full: x.full ?? contentOf(x) }));
}

/** Everything that follows from a ride: first the FTP, then the plan. */
export async function takeIn(rideId: string) {
  await settle(rideId);
  await learnFrom(rideId);
  await adaptPlan();
}

/** The rider says how hard a ride was, or takes it back. */
export async function rateRide(id: string, effort: number | undefined) {
  await updateRide(id, { effort });
  await takeIn(id);
}

/* ---------- starting, adjusting, ending ---------- */

const withIds = (list: Option['sessions']): Session[] => {
  const base = newId();
  return list.map((s, i) => ({ ...s, id: `${base}${i.toString(36)}` }));
};
const weeksOf = (o: Option) => o.outline.weeks.map(({ start, phase, rest, walk }) => ({ start, phase, rest, walk }));

export async function startPlan(input: PlanInput, o: Option) {
  const now = Date.now();
  await putPlan({ id: newId(), input, style: o.style, weeks: weeksOf(o), sessions: withIds(o.sessions), createdAt: now, updatedAt: now, from: o.outline.start });
}

export async function endPlan() {
  const p = plan.value;
  if (p) await putPlan({ ...p, ended: true, updatedAt: Date.now() });
}

export async function quiet(days: number) {
  const p = plan.value;
  if (p) await putPlan({ ...p, quietUntil: addDays(todayKey(), days), updatedAt: Date.now() });
}

/** Exchanges everything from the start of the new part on. What is already done stays. */
export function merged(p: Plan, input: PlanInput, o: Option): Plan {
  const { start } = o.outline;
  const keep = p.sessions.filter((s) => s.date < start || resultOf(s));
  const fresh = withIds(o.sessions);
  for (const s of keep) {
    if (s.date < start) continue;
    // Already done ahead of time, so the new plan doesn't ask for it again.
    const week = weekStart(s.date);
    const same = fresh.filter((f) => weekStart(f.date) === week && f.sport === s.sport && isLegs(f) === isLegs(s));
    const twin = same.find((f) => f.role === s.role) ?? same.find((f) => f.date === s.date) ?? same[0];
    if (twin) fresh.splice(fresh.indexOf(twin), 1);
  }
  const first = weekStart(start);
  return {
    ...p,
    input,
    style: o.style,
    weeks: [...p.weeks.filter((w) => w.start < first), ...weeksOf(o)],
    sessions: [...keep, ...fresh].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    updatedAt: Date.now(),
    from: start,
  };
}

export async function adjustPlan(input: PlanInput, o: Option) {
  const p = plan.value;
  if (!p) return;
  const { quietUntil: _, ...next } = merged(p, input, o);
  await putPlan(next);
}

/* ---------- where the rider stands ---------- */

export interface Recent {
  /** Hours per week, all sports. */
  hours: number;
  /** Minutes of the longest ride and run. */
  longRide: number;
  longRun: number;
}

/** What was trained in the last four weeks, from everything Derny knows. Null if it knows nothing. Strength training is another matter. */
export function recentTraining(today = todayKey()): Recent | null {
  const all = [
    ...realRides.value.map((r) => ({ date: rideDay(r), sport: 'bike' as Sport, minutes: r.summary.seconds / 60 })),
    ...activities.value.filter((a) => a.sport !== 'strength').map((a) => ({ date: a.date, sport: a.sport, minutes: a.minutes })),
  ].filter((x) => x.date <= today);
  if (!all.length) return null;
  const since = addDays(today, -27);
  const list = all.filter((x) => x.date >= since);
  const first = all.reduce((a, x) => (x.date < a ? x.date : a), today);
  // Someone who started a week ago doesn't have three empty weeks behind them.
  const weeks = Math.min(4, Math.max(1, (daysBetween(first, today) + 1) / 7));
  const longest = (sport: Sport) => Math.round(Math.max(0, ...list.filter((x) => x.sport === sport).map((x) => x.minutes)));
  return { hours: Math.round((list.reduce((a, x) => a + x.minutes, 0) / weeks / 60) * 10) / 10, longRide: longest('bike'), longRun: longest('run') };
}

/** The rung that comes next on every ladder, by the plan's intervals and those that Derny suggested on the spot. */
function ladders(p: Plan | null, today: string): Record<string, number> {
  const levels: Record<string, number> = { ...p?.input.progress?.levels };
  const planned = (p?.sessions ?? []).flatMap((s) => {
    const rung = s.date <= today && resultOf(s) ? rungOf(s) : null;
    return rung ? [{ date: s.date, family: rung[0], level: rung[1], shift: wentOf(s)?.shift ?? 0 }] : [];
  });
  const own = realRides.value.flatMap((r) => {
    const m = madeOf(r.workoutId);
    if (!m || !isIntervals(m.kind) || rideDay(r) > today) return [];
    const ride = make(m);
    const { shift } = judgeSession(ride.effort, { ...(r.laps.length ? workDone(r, ride.text!) : { share: r.summary.seconds / 60 / ride.minutes }), ...(r.effort ? { effort: r.effort } : {}), gaveWay: r.summary.evidence?.gaveWay ?? 0, ftp: Math.sign((changeBy(r.id)?.ftp ?? 0) - (changeBy(r.id)?.from ?? 0)) });
    // In little time there are fewer repetitions than the ladder has. That holds a level, but doesn't raise it.
    const whole = (rungFrom(ride.name)?.[1] ?? -1) >= m.level;
    return whole || shift < 0 ? [{ date: rideDay(r), family: m.kind as string, level: m.level, shift: whole ? shift : shift - 1 }] : [];
  });
  for (const x of [...planned, ...own].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) levels[x.family] = Math.max(0, x.level + 1 + x.shift);
  return levels;
}

/** The input for the rest of a running plan: where the rider is now, not where the plan wanted them to be. */
export function currentInput(p: Plan, today = todayKey()): PlanInput {
  const now = recentTraining(today);
  const done = p.sessions.filter((s) => s.date <= today && resultOf(s));
  const levels = ladders(p, today);
  const last = done.findLast(isHard)?.date;
  // Two weeks without anything hard, and it starts a step or two lower.
  const gap = last ? daysBetween(last, today) : p.sessions.some((s) => isHard(s) && s.date < today) ? 21 : 0;
  const down = gap > 28 ? 3 : gap > 13 ? 1 : 0;
  if (down) for (const f of Object.keys(levels)) levels[f] = Math.max(0, levels[f]! - down);

  const runs = done.filter((s) => s.sport === 'run');
  const walked = walkIn(p, runs.at(-1)?.date ?? p.from);
  const { progress: _, ...input } = p.input;
  return {
    ...input,
    ...(input.course ? { course: { ...input.course, who: whoRides() } } : {}),
    ...(now ?? { hours: 0, longRide: 0, longRun: 0 }),
    // What was there before the plan still counts in its first weeks.
    ...(daysBetween(dayKey(new Date(p.createdAt)), today) < 21 ? { hours: Math.max(now?.hours ?? 0, p.input.hours), longRide: Math.max(now?.longRide ?? 0, p.input.longRide), longRun: Math.max(now?.longRun ?? 0, input.running === 'no' ? 0 : input.longRun) } : {}),
    ftpKnown: input.ftpKnown || done.some((s) => s.test),
    progress: { walk: runs.length && walked !== null ? nextWalk(walked) : walked, levels },
  };
}

/** Whether so much of the last two weeks is missing that the rest should be planned anew. */
export function behind(p: Plan, today = todayKey()): { missed: number; of: number } | null {
  // Nobody wants to hear this in the first week.
  if ((p.quietUntil && today < p.quietUntil) || daysBetween(p.from, today) < 7) return null;
  const since = [addDays(today, -14), p.from].sort().at(-1)!;
  const list = p.sessions.filter((s) => s.date >= since && s.date < today && s.sport !== 'race' && s.sport !== 'strength' && !s.instead);
  const asked = list.reduce((a, s) => a + s.load, 0);
  if (list.length < 4 || !asked) return null;
  const got = list.reduce((a, s) => a + Math.min(s.load * 1.2, resultOf(s)?.load ?? 0), 0);
  const missed = list.filter((s) => !resultOf(s)).length;
  return got / asked < 0.6 && missed >= 3 ? { missed, of: list.length } : null;
}

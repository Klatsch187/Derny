import 'fake-indexeddb/auto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { judge, option } from '../../src/lib/plan/advise';
import { adaptPlan, adjustmentOf, adjustPlan, behind, currentInput, didIt, easeSession, easier, endPlan, extraLegs, findSession, legsNote, linkRide, logActivity, looseRides, moveSession, quiet, recentTraining, restoreSession, rateRide, resultOf, sessionsOn, skipSession, startPlan, statusOf, undoResult } from '../../src/lib/plan/live';
import { isLegs } from '../../src/lib/plan/strength';
import type { PlanInput, Session } from '../../src/lib/plan/types';
import { addDays, weekStart } from '../../src/lib/metrics/form';
import type { Ride } from '../../src/lib/ride/types';
import * as state from '../../src/lib/store/state';
import { expand, parseProgram } from '../../src/lib/workout/parse';
import { segmentZone, targetWatts } from '../../src/lib/workout/plan';

const rider: PlanInput = { goal: 'ironman', date: '2027-07-04', days: [60, 90, 60, 90, 0, 300, 150], hours: 5, longRide: 90, longRun: 45, swim: 800, before: 'never', running: 'yes', strength: { legs: 2, other: 1, minutes: 60, sameDay: true }, ftpKnown: true };

const at = (day: string) => vi.setSystemTime(new Date(`${day}T18:00:00`));
const ride = (id: string, day: string, minutes: number, extra: Partial<Ride> = {}): Ride =>
  ({ id, startedAt: new Date(`${day}T17:00:00`).getTime(), name: id, workoutId: null, demo: false, updatedAt: 1, ftp: 200, laps: [], summary: { load: minutes, seconds: minutes * 60, peaks: {} }, ...extra }) as unknown as Ride;
/** The laps of a workout that was ridden as it was planned. */
const laps = (text: string) =>
  expand(parseProgram(text)).map((g) => {
    const w = (targetWatts(g.load, 0, 200)! + targetWatts(g.load, 1, 200)!) / 2;
    return { zone: segmentZone(g, 200), start: g.start, end: g.end, target: w, power: w };
  }) as unknown as Ride['laps'];
const ridden = (s: Session, share = 1, extra: Partial<Ride> = {}) => state.putRide(ride(`r-${s.id}`, s.date, s.minutes * share, { workoutId: `plan:${s.id}`, laps: laps(s.text!), ...extra }), null);
const find = (test: (s: Session) => boolean) => state.plan.value!.sessions.find(test)!;

describe('A plan in use', () => {
  beforeAll(() => state.loadState());
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-26');
    for (const r of state.rides.value) await state.deleteRide(r.id);
    for (const a of state.activities.value) await state.deleteActivity(a.id);
    await startPlan(rider, option(rider, 'steady', '2026-12-26'));
  });
  afterEach(() => void vi.useRealTimers());

  it('gives every training its own id and finds its workout', () => {
    const { sessions } = state.plan.value!;
    expect(new Set(sessions.map((s) => s.id)).size).toBe(sessions.length);
    const s = find((x) => x.role === 'bike-hard');
    expect(state.findWorkout(`plan:${s.id}`)).toMatchObject({ name: s.name, text: s.text });
    expect(state.findWorkout('plan:nope')).toBeNull();
    expect(state.findWorkout(`plan:${find((x) => x.sport === 'swim').id}`)).toBeNull();
  });

  it('leaves out the pep talk that older plans have in their rides', () => {
    const s = { ...find((x) => x.sport === 'bike'), text: '10m 45-75%\n3x 10m 90% @90 "Smooth circles", 4m 50%\n25m 65% @88 "Drink something", 5m 55% "Stand up, stretch"' };
    expect(state.plannedWorkout(s).text).toBe('10m 45-75%\n3x 10m 90% @90, 4m 50%\n25m 65% @88 "Drink something", 5m 55% "Stand up, stretch"');
  });

  it('counts a ride for its training, unless it was stopped right away', async () => {
    const s = find((x) => x.role === 'bike-hard');
    await ridden(s, 0.2);
    expect(statusOf(s, s.date)).toBe('open');
    expect(statusOf(s, addDays(s.date, 1))).toBe('missed');
    await ridden(s, 0.9);
    expect(statusOf(s, s.date)).toBe('done');
    expect(resultOf(s)!.minutes).toBe(Math.round(s.minutes * 0.9));
  });

  it('writes down swims and runs, and takes that back', async () => {
    const s = find((x) => x.sport === 'swim');
    // Done as planned, it counts what the plan said.
    await logActivity({ date: s.date, sport: 'swim', name: s.name, minutes: s.minutes, effort: s.effort, sessionId: s.id });
    expect(resultOf(s)).toMatchObject({ minutes: s.minutes, load: s.load });
    at(s.date);
    expect(state.form.value.at(-1)!.load).toBe(s.load);
    await undoResult(s);
    expect(statusOf(s, s.date)).toBe('open');
  });

  it('can count any other ride of the day', async () => {
    const s = find((x) => x.role === 'bike-hard');
    await state.putRide(ride('other', s.date, 40), null);
    await state.putRide(ride('elsewhen', addDays(s.date, 5), 40), null);
    expect(looseRides(state.plan.value!, s).map((r) => r.id)).toEqual(['other']);
    await linkRide(s.id, 'other');
    expect(resultOf(findSession(s.id)!)!.ride!.id).toBe('other');
    expect(looseRides(state.plan.value!, s)).toEqual([]);
    await undoResult(findSession(s.id)!);
    expect(statusOf(findSession(s.id)!, s.date)).toBe('open');
  });

  it('moves, leaves out, makes easier, and undoes all of it', async () => {
    const s = find((x) => x.role === 'bike-hard');
    const to = addDays(s.date, 1);
    await moveSession(s.id, to);
    expect(sessionsOn(state.plan.value!, to).map((x) => x.id)).toContain(s.id);
    expect(findSession(s.id)!.was).toBe(s.date);
    await moveSession(s.id, s.date);
    expect(findSession(s.id)).toEqual(s);

    await skipSession(s.id, true);
    expect(statusOf(findSession(s.id)!, s.date)).toBe('skipped');
    await skipSession(s.id, false);
    expect(findSession(s.id)).toEqual(s);

    await easeSession(s.id);
    const e = findSession(s.id)!;
    expect(e.effort).toBeLessThan(s.effort);
    expect(e.load).toBeLessThan(s.load);
    expect(easier(e)).toBeNull();
    await restoreSession(s.id);
    expect(findSession(s.id)).toEqual(s);
  });

  it('can make every kind of training easier', () => {
    const p = state.plan.value!;
    for (const s of p.sessions) {
      const e = easier(s);
      // Sessions for arms and back don't get in the way of anything, so there is nothing to ease.
      if (s.sport === 'race' || s.role.startsWith('upper')) expect(e).toBeNull();
      else if (s.effort >= 6 || s.role.startsWith('long')) expect(e, s.name).not.toBeNull();
      if (e) expect(e.load, `${s.name} ${s.minutes} → ${e.name} ${e.minutes}`).toBeLessThan(s.load);
    }
  });

  it('knows what was trained lately', async () => {
    expect(recentTraining()).toBeNull();
    await state.putRide(ride('a', '2026-12-24', 60), null);
    expect(recentTraining()).toEqual({ hours: 1, longRide: 60, longRun: 0 });
    for (const [i, d] of ['2026-11-20', '2026-12-01', '2026-12-08', '2026-12-15'].entries()) await state.putRide(ride(`b${i}`, d, 120), null);
    await logActivity({ date: '2026-12-20', sport: 'run', name: 'Run', minutes: 48, effort: 4 });
    expect(recentTraining()).toEqual({ hours: 2, longRide: 120, longRun: 48 });
  });

  it('notices when much was missed, but not on the first bad day', async () => {
    expect(behind(state.plan.value!, '2027-01-03')).toBeNull();
    // Strength training is the rider's own. Missing it doesn't hold the plan back.
    const due = state.plan.value!.sessions.filter((s) => s.date < '2027-01-06' && s.sport !== 'strength');
    expect(behind(state.plan.value!, '2027-01-06')).toEqual({ missed: due.length, of: due.length });
    for (const s of due.slice(0, -1)) await logActivity({ date: s.date, sport: s.sport, name: s.name, minutes: s.minutes, effort: s.effort, sessionId: s.id });
    expect(behind(state.plan.value!, '2027-01-06')).toBeNull();
    for (const a of state.activities.value) await state.deleteActivity(a.id);
    at('2027-01-06');
    await quiet(7);
    expect(behind(state.plan.value!, '2027-01-08')).toBeNull();
    expect(behind(state.plan.value!, '2027-01-13')).not.toBeNull();
  });

  it('plans the rest anew from where the rider is, and keeps what is done', async () => {
    const before = state.plan.value!;
    // Three good weeks, then a week with the flu.
    for (const s of before.sessions.filter((x) => x.date < '2027-01-18')) await logActivity({ date: s.date, sport: s.sport, name: s.name, minutes: s.minutes, effort: s.effort, sessionId: s.id });
    const today = '2027-01-26'; // a Tuesday
    at(today);
    const early = find((s) => s.date > today && weekStart(s.date) === weekStart(today) && s.sport !== 'bike');
    await logActivity({ date: today, sport: early.sport, name: early.name, minutes: early.minutes, effort: early.effort, sessionId: early.id });
    const input = currentInput(before, today);
    expect(input.hours).toBeLessThan(before.input.hours + 1);
    expect(input.progress!.levels).toMatchObject({ sweetspot: expect.any(Number) });
    const o = option(input, before.style, today);
    await adjustPlan(input, o);
    const p = state.plan.value!;
    expect(p.id).toBe(before.id);
    expect(p.from).toBe(today);
    expect(p.sessions.filter((s) => s.date < today)).toEqual(before.sessions.filter((s) => s.date < today));
    expect(new Set(p.sessions.map((s) => s.id)).size).toBe(p.sessions.length);
    expect(p.weeks.map((w) => w.start)).toEqual(before.weeks.map((w) => w.start));
    // What was done ahead of time stays, and another one is gone for it.
    const week = (list: Session[]) => list.filter((s) => weekStart(s.date) === weekStart(today));
    expect(week(p.sessions).map((s) => s.id)).toContain(early.id);
    const same = (list: Session[]) => week(list).filter((s) => s.sport === early.sport && s.date >= today).length;
    expect(same(p.sessions)).toBe(same(o.sessions as Session[]));
    expect(behind(p, today)).toBeNull();
  });

  it('goes on with the intervals where they stopped, a step lower after a break', async () => {
    const hard = state.plan.value!.sessions.filter((s) => s.rung && s.date < '2027-02-10');
    for (const s of hard) await ridden(s);
    const levels = (day: string) => currentInput(state.plan.value!, day).progress!.levels;
    const now = levels('2027-02-10');
    const next = levels('2027-02-28');
    for (const f of Object.keys(now)) expect(next[f]).toBe(Math.max(0, now[f]! - 1));
    const input = currentInput(state.plan.value!, '2027-02-10');
    const first = option(input, 'steady', '2027-02-10').sessions.find((s) => s.rung)!;
    const [family, level] = first.rung!.split(':') as [string, string];
    expect(Number(level)).toBeGreaterThanOrEqual(now[family] ?? 0);
  });

  it('starts with walking breaks again after weeks without running', () => {
    const input: PlanInput = { ...rider, longRun: 0, progress: { walk: null, levels: {} } };
    const run = option(input, 'steady', '2026-12-26').sessions.find((s) => s.sport === 'run')!;
    expect(run.name).toBe('Run and walk');
    expect(judge(input, 'steady', '2026-12-26').fit).not.toBe('good');
  });

  it('brings running back with walking breaks after a plan without it', async () => {
    const input: PlanInput = { ...rider, running: 'no' };
    await startPlan(input, option(input, 'steady', '2026-12-26'));
    at('2027-01-12');
    const next: PlanInput = { ...currentInput(state.plan.value!), running: 'yes' };
    expect(next.longRun).toBe(0);
    const runs = option(next, 'steady', '2027-01-12').sessions.filter((s) => s.sport === 'run');
    expect(runs[0]!.steps![1]).toMatch(/^7 x 1 min easy run/);
  });

  it('counts strength training as done with one tap, legs with a load and arms without', async () => {
    const legs = find((s) => s.role === 'legs-1');
    const arms = find((s) => s.role === 'upper-1');
    expect(legs.load).toBeGreaterThan(30);
    expect(arms.load).toBe(0);
    const today = arms.date > legs.date ? arms.date : legs.date;
    at(today);
    await didIt(legs);
    await didIt(arms);
    expect(resultOf(legs)).toMatchObject({ minutes: 60, load: legs.load });
    expect(resultOf(arms)).toMatchObject({ minutes: 60, load: 0 });
    expect(state.activities.value.map((a) => a.muscles).sort()).toEqual(['legs', 'other']);
    // It was no riding, so it doesn't count as such.
    expect(recentTraining()).toBeNull();
    await undoResult(legs);
    expect(resultOf(legs)).toBeNull();
    // Ahead of time it counts for today, not for the day it was planned.
    const later = find((s) => isLegs(s) && s.date > today);
    await didIt(later);
    expect(resultOf(later)!.activity!.date).toBe(today);
  });

  it('says what a leg day means for the ride next to it', async () => {
    const p = () => state.plan.value!;
    const ride = find((s) => s.role === 'bike-hard');
    const legs = find((s) => isLegs(s) && s.date > ride.date);
    // Away from everything else first.
    const alone = Array.from({ length: 6 }, (_, i) => addDays('2027-08-01', i));
    await moveSession(ride.id, alone[2]!);
    await moveSession(legs.id, alone[5]!);
    expect(legsNote(p(), findSession(ride.id)!)).toBeNull();
    expect(legsNote(p(), findSession(legs.id)!)).toBeNull();
    await moveSession(legs.id, alone[1]!);
    expect(legsNote(p(), findSession(ride.id)!)).toMatch(/^Leg day the day before/);
    await moveSession(legs.id, alone[2]!);
    expect(legsNote(p(), findSession(ride.id)!)).toMatch(/this first/);
    expect(legsNote(p(), findSession(legs.id)!)).toMatch(/first, then a 3 h gap/);
    await skipSession(legs.id, true);
    expect(legsNote(p(), findSession(ride.id)!)).toBeNull();
    // Arms and back are no reason to change anything.
    const arms = find((s) => s.role === 'upper-1');
    await moveSession(arms.id, alone[2]!);
    expect(legsNote(p(), findSession(ride.id)!)).toBeNull();
    expect(legsNote(p(), findSession(arms.id)!)).toBeNull();
  });

  it('asks about tired legs after a leg day that wasn’t planned', async () => {
    const day = state.plan.value!.sessions.find((s, _, all) => s.sport !== 'strength' && !all.some((x) => isLegs(x) && x.date === s.date))!.date;
    const next = addDays(day, 1);
    expect(extraLegs(state.plan.value!, next)).toBeNull();
    await logActivity({ date: day, sport: 'strength', name: 'Upper body', minutes: 45, effort: 6, muscles: 'other' });
    expect(extraLegs(state.plan.value!, next)).toBeNull();
    await logActivity({ date: day, sport: 'strength', name: 'Leg day', minutes: 45, effort: 7, muscles: 'legs' });
    expect(extraLegs(state.plan.value!, next)).toMatchObject({ name: 'Leg day' });
    expect(extraLegs(state.plan.value!, addDays(next, 1))).toBeNull();
    // A leg day of the plan was thought of already.
    const planned = find((s) => isLegs(s));
    await didIt(planned);
    expect(extraLegs(state.plan.value!, addDays(planned.date, 1))).toBeNull();
  });

  it('doesn’t ask again for strength training that was done ahead of time', async () => {
    const before = state.plan.value!;
    const today = '2027-01-12'; // a Tuesday
    at(today);
    const week = (list: Pick<Session, 'date' | 'role' | 'sport'>[]) => list.filter((s) => weekStart(s.date) === weekStart(today) && s.sport === 'strength');
    const planned = before.sessions.filter((s) => week([s]).length && s.date > today);
    expect(planned.length).toBeGreaterThan(0);
    for (const s of planned) await didIt(s);
    const input = currentInput(before, today);
    const o = option(input, before.style, today);
    await adjustPlan(input, o);
    const ids = week(state.plan.value!.sessions).map((s) => (s as Session).id);
    expect(ids).toEqual(expect.arrayContaining(planned.map((s) => s.id)));
    const count = (list: Pick<Session, 'date' | 'role' | 'sport'>[], legs: boolean) => week(list).filter((s) => isLegs(s) === legs).length;
    for (const legs of [true, false]) expect(count(state.plan.value!.sessions, legs)).toBeLessThanOrEqual(Math.max(count(before.sessions, legs), count(o.sessions, legs)));
  });

  it('is part of the backup and ends on request', async () => {
    await logActivity({ date: '2026-12-26', sport: 'run', name: 'Run', minutes: 30, effort: 3 });
    const file = await state.makeBackup();
    expect(file.plan!.sessions.length).toBe(state.plan.value!.sessions.length);
    expect(file.activities).toHaveLength(1);
    await endPlan();
    expect(state.plan.value).toBeNull();
    expect(state.everything().plan!.ended).toBe(true);
    await state.readBackup(JSON.stringify(file)); // older than the end
    expect(state.plan.value).toBeNull();
    await state.loadState();
    expect(state.plan.value).toBeNull();
    expect(state.activities.value).toHaveLength(1);
  });

  describe('adjusts what comes next', () => {
    const rung = (s: Session) => Number(s.rung!.split(':')[1]);
    /** The trainings of the kind of intervals that comes most often. */
    const ladder = () => {
      const list = state.plan.value!.sessions.filter((s) => s.rung && s.sport === 'bike');
      const count = (f: string) => list.filter((s) => s.rung!.startsWith(f)).length;
      const family = ['sweetspot:', 'threshold:', 'tempo:'].sort((a, b) => count(b) - count(a))[0]!;
      return list.filter((s) => s.rung!.startsWith(family));
    };
    const levels = () => ladder().slice(0, 4).map(rung);
    const rate = async (s: Session, effort: number, extra: Partial<Ride> = {}) => {
      at(s.date);
      await ridden(s, 1, extra);
      await rateRide(`r-${s.id}`, effort);
    };

    it('leaves everything as planned when a training went as it should', async () => {
      const before = state.plan.value!.sessions;
      const s = ladder()[0]!;
      await rate(s, s.effort);
      expect(state.plan.value!.sessions).toEqual(before);
      await rateRide(`r-${s.id}`, s.effort + 1);
      expect(state.plan.value!.sessions).toEqual(before);
    });

    it('repeats what was too hard, goes back where legs gave way, and skips a step where it was easy', async () => {
      const [a, b, c, d] = levels() as [number, number, number, number];
      expect([b, c, d]).toEqual([a + 1, a + 2, a + 3]);
      const s = ladder()[0]!;
      const planned = ladder()[1]!;
      await rate(s, s.effort + 2);
      expect(levels()).toEqual([a, b - 1, c - 1, d - 1]);
      const next = ladder()[1]!;
      expect(next.id).toBe(planned.id);
      expect(next.date).toBe(planned.date);
      expect(next.text).not.toBe(planned.text);
      expect(next.base).toMatchObject({ name: planned.name, text: planned.text, rung: planned.rung });
      expect(adjustmentOf(state.plan.value!, next)).toMatchObject({ up: false, was: planned.name, outcome: 'hard', after: { id: s.id } });

      // Changing the answer replaces what the first one did.
      await rateRide(`r-${s.id}`, s.effort - 2);
      expect(levels()).toEqual([a, b + 1, c + 1, d + 1]);
      expect(adjustmentOf(state.plan.value!, ladder()[1]!)).toMatchObject({ up: true, outcome: 'easy' });
      await rateRide(`r-${s.id}`, undefined);
      expect(levels()).toEqual([a, b, c, d]);
      expect(ladder()[1]).toEqual(planned);

      // Turned down by 7% on the way.
      await rate(s, s.effort, { laps: laps(s.text!).map((l) => (l.zone >= 3 ? { ...l, power: l.power! * 0.93 } : l)) });
      expect(levels()).toEqual([a, b - 1, c - 1, d - 1]);

      // Half of the hard part is missing.
      const half = laps(s.text!).map((l) => (l.zone >= 3 ? { ...l, end: l.start + (l.end - l.start) / 2 } : l));
      await rate(s, s.effort, { laps: half });
      expect(levels()).toEqual([a, Math.max(0, b - 2), Math.max(0, c - 2), Math.max(0, d - 2)]);
    });

    it('adds up over several trainings and goes on from there when the plan is adjusted', async () => {
      const [a] = levels();
      const [one, two] = ladder() as [Session, Session];
      await rate(one, one.effort + 2);
      const again = ladder()[1]!;
      expect(rung(again)).toBe(a);
      await rate(again, again.effort + 2);
      expect(levels().slice(2)).toEqual([a, a! + 1]);
      const family = two.rung!.split(':')[0]!;
      expect(currentInput(state.plan.value!, addDays(two.date, 1)).progress!.levels[family]).toBe(a);
    });

    it('lets a training that was left out come again before it gets longer', async () => {
      const before = levels();
      const [one, two] = ladder() as [Session, Session];
      await skipSession(one.id, true);
      expect(levels().slice(1)).toEqual(before.slice(1).map((n) => n - 1));
      expect(adjustmentOf(state.plan.value!, findSession(two.id)!)).toMatchObject({ up: false, outcome: 'missed', after: { id: one.id } });
      await skipSession(one.id, false);
      expect(levels()).toEqual(before);
      at(addDays(one.date, 1));
      await adaptPlan();
      expect(levels()[1]).toBe(before[1]! - 1);
    });

    it('leaves alone what the rider has changed, and what is over', async () => {
      const [one, two] = ladder() as [Session, Session];
      await easeSession(two.id);
      const eased = findSession(two.id)!;
      await rate(one, one.effort + 2);
      expect(findSession(two.id)).toEqual(eased);
      await restoreSession(two.id);
      await adaptPlan();
      expect(rung(findSession(two.id)!)).toBe(rung(one));
      // An adjusted training can be made easier too, and comes back as it was.
      const now = findSession(two.id)!;
      await easeSession(two.id);
      await restoreSession(two.id);
      expect(findSession(two.id)).toEqual(now);
    });

    it('stays as it is if the rider doesn’t want Derny to learn', async () => {
      const before = levels();
      const s = ladder()[0]!;
      await state.saveProfile({ learn: false });
      await rate(s, s.effort + 2);
      expect(levels()).toEqual(before);
      await state.saveProfile({ learn: true });
      await adaptPlan();
      expect(levels()[1]).toBe(before[1]! - 1);
    });

    it('does the same for runs, from what the rider writes down', async () => {
      const input: PlanInput = { ...rider, goal: 'olympic', longRun: 70, before: 'often', hours: 8 };
      await startPlan(input, option(input, 'steady', '2026-12-26'));
      const runs = () => state.plan.value!.sessions.filter((s) => s.rung?.startsWith('run-threshold'));
      const [first, second] = runs() as [Session, Session];
      at(first.date);
      await logActivity({ date: first.date, sport: 'run', name: first.name, minutes: first.minutes, effort: first.effort + 2, sessionId: first.id });
      expect(rung(runs()[1]!)).toBe(rung(second) - 1);
      await undoResult(findSession(first.id)!);
      expect(runs()[1]).toEqual(second);
    });
  });
});

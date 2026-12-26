import 'fake-indexeddb/auto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { judge, option } from '../../src/lib/plan/advise';
import { adjustPlan, behind, currentInput, easeSession, easier, endPlan, findSession, linkRide, logActivity, looseRides, moveSession, quiet, recentTraining, restoreSession, resultOf, sessionsOn, skipSession, startPlan, statusOf, undoResult } from '../../src/lib/plan/live';
import type { PlanInput, Session } from '../../src/lib/plan/types';
import { addDays, weekStart } from '../../src/lib/metrics/form';
import type { Ride } from '../../src/lib/ride/types';
import * as state from '../../src/lib/store/state';

const rider: PlanInput = { goal: 'ironman', date: '2027-07-04', days: [60, 90, 60, 90, 0, 300, 150], hours: 5, longRide: 90, longRun: 45, swim: 800, before: 'never', running: 'yes', strength: true, ftpKnown: true };

const at = (day: string) => vi.setSystemTime(new Date(`${day}T18:00:00`));
const ride = (id: string, day: string, minutes: number, extra: Partial<Ride> = {}): Ride =>
  ({ id, startedAt: new Date(`${day}T17:00:00`).getTime(), name: id, workoutId: null, demo: false, updatedAt: 1, summary: { load: minutes, seconds: minutes * 60, peaks: {} }, ...extra }) as unknown as Ride;
const ridden = (s: Session, share = 1) => state.putRide(ride(`r-${s.id}`, s.date, s.minutes * share, { workoutId: `plan:${s.id}` }), null);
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
      if (s.sport === 'race') expect(e).toBeNull();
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
    const due = state.plan.value!.sessions.filter((s) => s.date < '2027-01-06');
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
    expect(runs[0]!.steps![1]).toMatch(/^7 times 1 min easy run/);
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
});

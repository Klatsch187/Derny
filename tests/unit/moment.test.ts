import { describe, expect, it } from 'vitest';
import { rungFrom } from '../../src/lib/plan/bike';
import { best, type Moment, type Training } from '../../src/lib/plan/moment';
import { isIntervals, make, madeOf, nowId, nowWorkout, type Made } from '../../src/lib/plan/now';
import type { Session } from '../../src/lib/plan/types';
import { addDays } from '../../src/lib/metrics/form';
import { expand, parseProgram } from '../../src/lib/workout/parse';
import { planStats } from '../../src/lib/workout/plan';

const TODAY = '2027-01-14'; // a Thursday
const day = (n: number) => addDays(TODAY, n);
const did = (n: number, kind: Training['kind'], extra: Partial<Training> = {}): Training => ({ date: day(n), sport: kind === 'legs' || kind === 'upper' ? 'strength' : 'bike', kind, name: { hard: 'Threshold 4 x 8', long: 'Long ride', easy: 'Endurance', legs: 'Leg day', upper: 'Upper body', test: 'FTP ramp test', race: 'Zurich' }[kind], minutes: kind === 'long' ? 120 : 60, ...extra });
/** Somebody who rides a lot: long on Saturday, hard on Sunday four days ago, easy since. */
const usual = [did(-12, 'long'), did(-10, 'hard'), did(-8, 'easy'), did(-5, 'long'), did(-4, 'hard', { zones: [0, 0, 0, 1900, 0, 0] }), did(-2, 'easy')];
const moment = (o: Partial<Moment> = {}): Moment => ({ today: TODAY, minutes: 45, late: false, done: usual, ahead: [], tired: null, form: null, unsure: false, levels: {}, entry: 1, plan: null, missed: [], ...o });
const pick = (o: Partial<Moment> = {}) => {
  const s = best(moment(o));
  return `${s.test ? 'test' : s.session ? s.session.name : s.made!.kind}${s.made && s.made.minutes !== (o.minutes ?? 45) ? ` ${s.made.minutes}` : ''}: ${s.because}`;
};

describe('Rides made on the spot', () => {
  const all: Made[] = (['spin', 'easy', 'long', 'openers', 'tempo', 'sweetspot', 'threshold', 'vo2', 'micro', 'overunder'] as const).flatMap((kind) => [0, 2, 5, 9].flatMap((level) => [20, 30, 45, 60, 90, 120].filter((m) => kind !== 'long' || m >= 45).map((minutes) => ({ kind, level, minutes }))));

  it('take the time there is and no more', () => {
    for (const m of all) {
      const segments = expand(parseProgram(make(m).text!));
      const minutes = segments.at(-1)!.end / 60;
      const name = `${nowId(m)} ${make(m).name}`;
      expect(minutes, name).toBeLessThanOrEqual(m.minutes + 1);
      if (m.kind !== 'openers') expect(minutes, name).toBeGreaterThanOrEqual(m.minutes - 1);
      // Everybody warms up, also when there is little time.
      if (isIntervals(m.kind)) expect(planStats(segments.filter((s) => s.end <= 240), 200).intensity, name).toBeLessThan(0.75);
    }
  });

  it('can be found again by their id', () => {
    for (const m of all) {
      expect(madeOf(nowId(m))).toEqual(m);
      expect(nowWorkout(nowId(m))).toMatchObject({ id: nowId(m), name: make(m).name, text: make(m).text });
    }
    for (const id of ['now:nothing:1:45', 'now:easy:1', 'now:easy:1:0', 'now:race:0:45', 'plan:abc', '']) expect(nowWorkout(id), id).toBeNull();
  });

  it('get harder with every rung, as far as the time allows', () => {
    const effort = (level: number, minutes: number) => make({ kind: 'threshold', level, minutes }).effort;
    for (const l of [0, 3, 6]) expect(effort(l + 2, 90)).toBeGreaterThanOrEqual(effort(l, 90));
    expect(effort(9, 90)).toBeGreaterThan(effort(0, 90));
    expect(effort(9, 20)).toBe(effort(3, 20));
    expect(rungFrom(make({ kind: 'threshold', level: 3, minutes: 90 }).name)).toEqual(['threshold', 3]);
    expect(rungFrom(make({ kind: 'threshold', level: 3, minutes: 60 }).name)).toEqual(['threshold', 2]);
    expect(make({ kind: 'micro', level: 0, minutes: 30 }).name).toBe('30/15s 2 x 8');
    expect(make({ kind: 'threshold', level: 3, minutes: 20 }).name).toBe('Threshold 2 x 5');
    expect(rungFrom('Threshold 2 x 5')).toEqual(['threshold', -1]);
    expect(rungFrom('Endurance')).toBeNull();
    expect(rungFrom('Tempo run 3 x 8')).toBeNull();
  });
});

describe('The best ride for right now', () => {
  it('is intervals when the last hard day is long enough ago', () => {
    expect(pick()).toBe('micro: Last hard day 4 days ago');
    expect(pick({ minutes: 20 })).toBe('micro: Last hard day 4 days ago');
    // Above threshold last time, so at threshold now.
    const sharp = [...usual.slice(0, 4), did(-4, 'hard', { name: '30/15s 3 x 8', zones: [0, 0, 0, 0, 700, 0] })];
    expect(pick({ done: sharp })).toBe('threshold: Last hard day 4 days ago');
    expect(pick({ done: [...sharp, did(-2, 'hard', { zones: [0, 0, 0, 1900, 0, 0] })] })).toBe('vo2: Last hard day 2 days ago');
    expect(pick({ form: -24 })).toBe('sweetspot: Form −24');
  });

  it('is easy around anything hard, and only a spin on the day itself', () => {
    expect(pick({ done: [...usual, did(-1, 'hard')] })).toBe('easy: Threshold 4 x 8 yesterday');
    expect(pick({ done: [...usual, did(-1, 'legs')] })).toBe('easy: Leg day yesterday');
    expect(pick({ done: [...usual, did(-1, 'upper')] })).toBe('micro: Last hard day 4 days ago');
    expect(pick({ done: [...usual, did(0, 'hard')], minutes: 90 })).toBe('spin 45: Threshold 4 x 8 today');
    expect(pick({ ahead: [did(0, 'long', { sport: 'run', name: 'Long run' })], plan: { light: false, hard: 2 } })).toBe('spin: Long run today');
    expect(pick({ ahead: [did(1, 'hard')], plan: { light: false, hard: 2 }, minutes: 120 })).toBe('easy 60: Threshold 4 x 8 tomorrow');
    expect(pick({ done: [...usual, did(-6, 'hard'), did(-2, 'hard')] })).toBe('easy: 3 hard days in a week');
  });

  it('listens to the body and to the clock', () => {
    expect(pick({ tired: 'Low HRV, high resting heart rate' })).toBe('spin: Low HRV, high resting heart rate');
    expect(pick({ form: -34 })).toBe('easy: Form −34');
    expect(pick({ late: true, minutes: 90 })).toBe('easy 60: Late: easy is better for your sleep');
    expect(pick({ ahead: [did(2, 'race')], plan: { light: false, hard: 0 } })).toBe('openers 30: Race in 2 days');
    expect(pick({ ahead: [did(3, 'race')], plan: { light: false, hard: 0 } })).toBe('spin: Race in 3 days');
  });

  it('is a long ride when there is time for one and the last is a week ago', () => {
    const done = usual.filter((x) => x.date !== day(-5));
    expect(pick({ done, minutes: 120 })).toBe('long: Last long ride 12 days ago');
    expect(pick({ minutes: 120 })).toBe('vo2: Last hard day 4 days ago'.replace('vo2', 'micro'));
    // Not much longer than anything lately.
    expect(pick({ done: [did(-9, 'easy'), did(-7, 'easy'), did(-5, 'easy'), did(-3, 'easy')], minutes: 120 })).toBe('long 90: No long ride in 4 weeks');
  });

  it('starts gently with new riders and after a break', () => {
    expect(pick({ done: [], entry: 0 })).toBe('tempo: A good first ride');
    expect(pick({ done: [], entry: 0, unsure: true })).toBe('test: Your FTP is a guess');
    expect(pick({ done: [], entry: 0, unsure: true, minutes: 120 })).toBe('tempo 60: A good first ride');
    expect(pick({ done: [did(-1, 'easy')], entry: 0 })).toBe('easy: Rode yesterday');
    expect(pick({ done: [did(-3, 'easy')], entry: 0 })).toBe('tempo: Steady for the first rides');
    expect(pick({ done: usual.map((x) => ({ ...x, date: addDays(x.date, -12) })) })).toBe('tempo: First one in 14 days');
  });

  it('makes up for what the plan is waiting for, and is easy otherwise', () => {
    const plan = { light: false, hard: 2 };
    const missed = (role: Session['role'], minutes: number, good = true, n = -2) => ({ good, session: { id: role, date: day(n), sport: 'bike', role, name: role, minutes, effort: role.includes('hard') ? 7 : 4, load: 50, zone: 3, easy: 30, why: '' } as Session });
    expect(pick({ plan })).toBe('easy: Extra to your plan');
    expect(pick({ plan, missed: [missed('bike-hard', 60)] })).toBe('bike-hard: Makes up for Tuesday');
    expect(pick({ plan, missed: [missed('bike-hard', 60, false)] })).toBe('easy: Extra to your plan');
    expect(pick({ plan, missed: [missed('bike-hard', 60)], tired: 'Low HRV' })).toBe('spin: Low HRV');
    expect(pick({ plan, missed: [missed('bike-hard', 60)], late: true })).toBe('easy: Late: easy is better for your sleep');
    // Half a long ride is better than none, a third isn't one.
    expect(pick({ plan, missed: [missed('long-ride', 120), missed('bike-easy', 45)], minutes: 45 })).toBe('bike-easy: Makes up for Tuesday');
    expect(pick({ plan, missed: [missed('long-ride', 120), missed('bike-easy', 45)], minutes: 60 })).toBe('long-ride: Makes up for Tuesday');
    expect(pick({ plan: { light: true, hard: 0 } })).toBe('easy: Light week');
  });
});

describe('Eight weeks of nothing but suggestions', () => {
  const MINUTES: Record<number, number> = { 1: 30, 2: 60, 4: 45, 6: 120, 0: 60 }; // Sunday is 0
  const done: Training[] = [];
  const log: { date: string; made: Made; kind: Training['kind'] }[] = [];
  const levels: Record<string, number> = {};
  for (let i = 0; i < 56; i++) {
    const today = addDays('2026-12-28', i);
    const [y, m, d] = today.split('-').map(Number) as [number, number, number];
    const minutes = MINUTES[new Date(y, m - 1, d).getDay()];
    if (!minutes) continue;
    const s = best(moment({ today, minutes, done: done.filter((x) => x.date > addDays(today, -28)), entry: i > 14 ? 1 : 0, levels }));
    const ride = make(s.made!);
    const zones = planStats(expand(parseProgram(ride.text!)), 200).zoneSeconds;
    const kind = ride.effort >= 6 ? 'hard' : ride.minutes >= 100 ? 'long' : 'easy';
    done.push({ date: today, sport: 'bike', kind, name: ride.name, minutes: ride.minutes, zones });
    log.push({ date: today, made: s.made!, kind });
    const rung = rungFrom(ride.name);
    if (rung && isIntervals(s.made!.kind) && rung[1] >= s.made!.level) levels[s.made!.kind] = rung[1] + 1;
  }
  const hard = log.filter((x) => x.kind === 'hard').map((x) => x.date);

  it('never have two hard days in a row, nor more than three in seven', () => {
    expect(hard.length).toBeGreaterThan(14);
    for (const d of hard) {
      expect(hard).not.toContain(addDays(d, 1));
      expect(hard.filter((x) => x >= d && x < addDays(d, 7)).length).toBeLessThanOrEqual(3);
    }
  });

  it('have a long ride in most weeks, and more than one kind of intervals', () => {
    expect(log.filter((x) => x.made.kind === 'long').length).toBeGreaterThanOrEqual(6);
    const kinds = new Set(log.map((x) => x.made.kind));
    for (const k of ['micro', 'threshold', 'easy', 'long'] as const) expect(kinds).toContain(k);
    expect(levels.threshold).toBeGreaterThan(1);
  });
});

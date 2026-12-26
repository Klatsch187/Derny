import { describe, expect, it } from 'vitest';
import { facts, judge, option, recommend } from '../../src/lib/plan/advise';
import { outline, weekday } from '../../src/lib/plan/build';
import { anyStrength, isLegs, legDay, musclesOf, NO_STRENGTH, openDays, strengthLoad, strengthOf, upperBody } from '../../src/lib/plan/strength';
import type { Muscles, PlanInput, Strength, StyleId } from '../../src/lib/plan/types';

/** The rider's own strength training: how Derny reads it, and what it makes of it. */

const TODAY = '2026-12-28';
const base: PlanInput = { goal: 'longride', date: '2027-05-30', days: [60, 90, 60, 90, 45, 240, 120], hours: 5, longRide: 120, longRun: 0, swim: 0, before: 'once', running: 'no', strength: NO_STRENGTH, ftpKnown: true, km: 100 };
const lifting = (s: Partial<Strength>, more: Partial<PlanInput> = {}): PlanInput => ({ ...base, ...more, strength: { legs: 0, other: 0, minutes: 60, sameDay: true, ...s } });
/** Which kind of strength training is on which day, Monday to Sunday. */
const gymWeek = (i: PlanInput, style: StyleId = 'steady') => {
  const days: (Muscles | null)[] = Array(7).fill(null);
  for (const s of outline(i, style, TODAY).slots) if (s.sport === 'strength') days[s.day] = s.kind === 'legs' ? 'legs' : 'other';
  return days;
};
const said = (i: PlanInput, style: StyleId = 'steady') => judge(i, style, TODAY).reasons.at(-1)!;

describe('Strength training a rider asks for', () => {
  it('was a yes or a no before version 1.3', () => {
    expect(strengthOf({ strength: true })).toEqual({ legs: 2, other: 0, minutes: 30, sameDay: true });
    expect(strengthOf({ strength: false })).toBe(NO_STRENGTH);
    expect(anyStrength(strengthOf({ strength: false }))).toBe(false);
    // Plans from back then have these roles and no word about muscles.
    expect(musclesOf({ sport: 'strength', role: 'strength-1' })).toBe('legs');
    const old = option({ ...base, strength: true }, 'steady', TODAY);
    expect(old.sessions.filter(isLegs).length).toBeGreaterThan(20);
  });

  it('is counted from the days once those are fixed', () => {
    const s = strengthOf(lifting({ legs: 3, other: 3, fixed: [null, 'legs', null, 'other', null, null, 'legs'] }));
    expect(s).toMatchObject({ legs: 2, other: 1 });
  });

  it('knows legs from everything else', () => {
    expect(musclesOf({ sport: 'bike', role: 'legs-1' })).toBeNull();
    expect(musclesOf({ sport: 'strength', role: 'upper-2' })).toBe('other');
    expect(isLegs({ sport: 'strength', role: 'legs-2' })).toBe(true);
    // What was written down by hand says it itself.
    expect(isLegs({ sport: 'strength', muscles: 'other' })).toBe(false);
  });

  it('has a load only if it was for the legs', () => {
    expect(strengthLoad(60, 7, 'legs')).toBeGreaterThan(40);
    expect(strengthLoad(60, 7, 'legs')).toBeLessThan(75);
    expect(strengthLoad(90, 9, 'other')).toBe(0);
    expect(upperBody(60)).toMatchObject({ minutes: 60, load: 0 });
    const heavy = legDay(60, { light: null, peak: false, first: false });
    const light = legDay(60, { light: 'rest', peak: false, first: false });
    expect(light.load).toBeLessThan(heavy.load * 0.6);
    // Derny leaves the exercises to the rider.
    expect(heavy.steps!.join()).toMatch(/Your own exercises/);
  });
});

describe('A week with strength training', () => {
  it('has as many sessions as the rider wants, up to one for every day', () => {
    for (const [legs, other] of [[0, 3], [1, 0], [1, 2], [2, 2], [2, 4], [3, 3], [1, 6]] as const) {
      const week = gymWeek(lifting({ legs, other }));
      expect(week.filter((x) => x === 'legs'), `${legs} + ${other}`).toHaveLength(legs);
      expect(week.filter((x) => x === 'other'), `${legs} + ${other}`).toHaveLength(Math.min(other, 7 - legs));
    }
  });

  it('comes on top of the hours for riding', () => {
    const none = option(base, 'steady', TODAY);
    const some = option(lifting({ legs: 1, other: 3 }), 'steady', TODAY);
    expect(some.facts.to).toBeGreaterThanOrEqual(none.facts.to * 0.95);
    // Neither do the sessions count as trainings of the plan.
    expect(some.facts.sessions).toBe(none.facts.sessions);
    expect(facts(some.outline, some.sessions).easy).toBeCloseTo(none.facts.easy, 1);
  });

  it('doesn’t change at all for training the upper body', () => {
    const cycling = (i: PlanInput) => option(i, 'steady', TODAY).sessions.filter((s) => s.sport !== 'strength').map((s) => `${s.date} ${s.name} ${s.minutes}`);
    expect(cycling(lifting({ other: 2 }))).toEqual(cycling(base));
    expect(judge(lifting({ other: 2 }), 'steady', TODAY)).toEqual(judge(base, 'steady', TODAY));
  });

  it('has fewer hard rides with more leg days', () => {
    const hard = (legs: number) => outline(lifting({ legs }), 'steady', TODAY).slots.filter((s) => s.kind === 'hard').length;
    expect(hard(0)).toBe(2);
    expect(hard(2)).toBe(2);
    expect(hard(3)).toBe(1);
  });

  it('puts a leg day next to intervals rather than right before them', () => {
    for (const style of ['steady', 'polarized', 'compact'] as const) {
      for (const legs of [1, 2]) {
        const { slots } = outline(lifting({ legs, other: 1 }), style, TODAY);
        for (const l of slots.filter((s) => s.kind === 'legs')) {
          const next = slots.filter((s) => s.day === (l.day + 1) % 7).map((s) => s.kind);
          expect(next, `${style}, ${legs}`).not.toContain('hard');
          expect(next, `${style}, ${legs}`).not.toContain('long');
        }
      }
    }
  });

  it('gives strength a day of its own if the rider wants that', () => {
    const o = option(lifting({ legs: 1, other: 1, sameDay: false }), 'steady', TODAY);
    const days = new Set(o.sessions.filter((s) => s.sport === 'strength').map((s) => s.date));
    expect(days.size).toBeGreaterThan(30);
    expect(o.sessions.filter((s) => s.sport !== 'strength' && days.has(s.date))).toEqual([]);
  });

  it('keeps to the days the rider has chosen', () => {
    const fixed: Strength['fixed'] = ['other', null, 'legs', null, 'other', null, null];
    const i = lifting({ fixed });
    expect(gymWeek(i)).toEqual(fixed);
    for (const s of option(i, 'steady', TODAY).sessions.filter((x) => x.sport === 'strength')) expect(fixed[weekday(s.date)]).toBe(isLegs(s) ? 'legs' : 'other');
  });

  it('knows what is left when strength training has fixed days for itself', () => {
    const s = { sameDay: false, fixed: ['legs', null, null, 'other', null, null, null] as Strength['fixed'] };
    expect(openDays(lifting(s))).toEqual([0, 90, 60, 0, 45, 240, 120]);
    expect(openDays(lifting({ ...s, sameDay: true }))).toEqual(base.days);
    // Too little is left for the hours this goal takes, so the short plan suits better.
    expect(recommend(lifting({ sameDay: false, fixed: ['other', 'legs', 'other', 'legs', 'other', null, 'other'] })).style).toBe('compact');
    expect(recommend(base).style).toBe('steady');
  });
});

describe('What Derny says about it', () => {
  it('stays quiet without a leg day', () => {
    expect(said(base)).not.toMatch(/leg/);
    expect(said(lifting({ other: 4 }))).not.toMatch(/leg/);
  });

  it('says so when it works out', () => {
    expect(said(lifting({ legs: 1 }))).toBe('After your leg day there is an easy day, a swim or a day off.');
    expect(said(lifting({ legs: 2, other: 2 }))).toBe('After each leg day there is an easy day, a swim or a day off.');
  });

  it('names better days if the chosen ones are in the way', () => {
    // The only day with time for the long ride comes right after the legs.
    const text = said(lifting({ fixed: [null, null, null, null, 'legs', null, null] }));
    expect(text).toMatch(/^The long ride comes right after a leg day/);
    const day = /\. (\w+) would suit your legs better/.exec(text)![1]!;
    const at = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].indexOf(day);
    const fixed = Array.from({ length: 7 }, (_, d): Muscles | null => (d === at ? 'legs' : null));
    expect(said(lifting({ fixed }))).toMatch(/^After your leg day/);
  });

  it('suggests what would help otherwise', () => {
    const texts = new Set<string>();
    for (const days of [[60, 60, 60, 60, 60, 60, 60], [0, 60, 60, 0, 60, 240, 90], [60, 90, 60, 90, 45, 240, 120], [0, 45, 0, 45, 0, 180, 120]]) {
      for (const legs of [1, 2, 3]) for (const sameDay of [true, false]) texts.add(said(lifting({ legs, other: 1, sameDay }, { days, goal: 'ftp' })).replace(/^.*?no better place\. ?/, ''));
    }
    const all = [...texts].join(' ');
    expect(all).toMatch(/That would go away if a ride on the same day were fine/);
  });
});

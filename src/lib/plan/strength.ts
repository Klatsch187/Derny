import { loadFrom, zoneFrom, type Part } from './land';
import type { Activity, Muscles, PlanInput, Session, Strength } from './types';

/**
 * The rider's own strength training. Derny doesn't plan what is in it, only around it:
 *
 * - A leg day is a hard day. Nothing hard follows the day after if the week leaves a choice, better two days after.
 * - With something hard on the same day, that comes first. Otherwise the order makes no difference.
 * - All other muscles hardly matter for riding. Those sessions go where they are least in the way, and have no load.
 * - Close to an event one leg day a week is enough to stay strong, and there is none in the last ten days.
 */

export const NO_STRENGTH: Strength = { legs: 0, other: 0, minutes: 60, sameDay: true };

/** The strength training a rider asked for, also in plans from before version 1.3: there it was just a yes or a no. */
export function strengthOf({ strength: s }: Pick<PlanInput, 'strength'>): Strength {
  if (typeof s !== 'object') return s ? { legs: 2, other: 0, minutes: 30, sameDay: true } : NO_STRENGTH;
  if (!s.fixed) return s;
  const count = (m: Muscles) => s.fixed!.filter((x) => x === m).length;
  return { ...s, legs: count('legs'), other: count('other') };
}

export const anyStrength = (s: Strength) => s.legs + s.other > 0;

/** The time that is left for riding, running and swimming, Monday to Sunday: days that strength training has for itself have none. */
export function openDays(i: Pick<PlanInput, 'days' | 'strength'>): number[] {
  const { sameDay, fixed } = strengthOf(i);
  return sameDay || !fixed ? i.days : i.days.map((m, d) => (fixed[d] ? 0 : m));
}

/** What a strength session trains, or null for everything else. The ones from before version 1.3 were all for the legs. */
export function musclesOf(s: Pick<Session, 'sport'> & { role?: string; muscles?: Muscles }): Muscles | null {
  if (s.sport !== 'strength') return null;
  return s.muscles ?? (s.role?.startsWith('upper') ? 'other' : 'legs');
}
export const isLegs = (s: Parameters<typeof musclesOf>[0]) => musclesOf(s) === 'legs';

/** Load of a strength session. An hour for the legs costs about as much as an hour of steady riding, between two sets there is a lot of rest. */
export const strengthLoad = (minutes: number, effort: number, muscles: Muscles) => (muscles === 'legs' ? Math.round(loadFrom(minutes, effort) * 0.75) : 0);

export const STRENGTH_NAME: Record<Muscles, string> = { legs: 'Leg day', other: 'Upper body' };

export function legDay(minutes: number, o: { light: 'rest' | 'taper' | null; peak: boolean; first: boolean }): Part {
  const m = Math.round((o.light ? minutes * 0.7 : minutes) / 5) * 5;
  const effort = o.light ? 5 : 7;
  return {
    name: o.light ? 'Light leg day' : STRENGTH_NAME.legs,
    minutes: m,
    effort,
    zone: zoneFrom(effort),
    easy: Math.round(m / 2),
    load: strengthLoad(m, effort, 'legs'),
    why:
      o.light === 'rest'
        ? 'A lighter week for your legs too.'
        : o.light === 'taper'
          ? 'One light session keeps you strong until the event.'
          : o.peak
            ? 'This close to the event one leg day a week is enough to stay strong.'
            : 'It tires the muscles you ride with, so Derny treats it like a hard ride.',
    steps: [
      o.light ? 'Your own exercises for the legs, with the usual weights but only half the sets' : 'Your own exercises for the legs',
      'End each set two or three repetitions before you can’t go on. Your legs recover sooner that way',
      ...(o.first ? ['New to it? Start light: after the first two sessions your legs are sorest'] : []),
    ],
  };
}

export const upperBody = (minutes: number): Part => ({
  name: STRENGTH_NAME.other,
  minutes,
  effort: 6,
  zone: 1,
  easy: minutes,
  load: 0,
  why: 'It hardly costs your legs anything, so it has no load and can go on any day.',
  steps: ['Your own exercises for arms, back, chest and core', 'Squats, lunges or deadlifts in between make it a leg day'],
});

/** Whether the legs were trained on a day, by what was written down. */
export const legsDone = (list: Activity[], day: string) => list.find((a) => a.date === day && isLegs(a)) ?? null;

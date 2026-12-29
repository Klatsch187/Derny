import { expect } from 'vitest';
import { GOALS, STYLES } from '../../src/lib/plan/goals';
import type { Muscles, PlanInput, Strength, StyleId } from '../../src/lib/plan/types';
import { addDays } from '../../src/lib/metrics/form';

/** Many different riders who want a plan. */

/** Always the same "random" numbers. */
export function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WEEKS = [
  [60, 90, 60, 90, 0, 300, 150],
  [45, 60, 45, 60, 0, 90, 60],
  [0, 60, 0, 60, 0, 120, 60],
  [90, 120, 90, 120, 60, 360, 240],
  [60, 60, 60, 60, 60, 60, 60],
  [0, 45, 0, 45, 0, 0, 0],
  [30, 30, 30, 30, 30, 180, 180],
  [0, 0, 0, 0, 0, 240, 240],
  [120, 0, 120, 0, 120, 0, 240],
  [60, 75, 60, 75, 0, 180, 120],
  [0, 0, 75, 0, 0, 90, 0],
  [20, 50, 35, 65, 25, 110, 95],
];

export interface Case {
  input: PlanInput;
  style: StyleId;
  today: string;
}

/** Every kind of strength training, and none for some. */
function lifting(roll: () => number): Strength {
  const one = <T,>(list: readonly T[]) => list[Math.floor(roll() * list.length)]!;
  const s: Strength = { legs: one([0, 0, 1, 1, 2, 2, 3]), other: one([0, 0, 1, 2, 3]), minutes: one([30, 60, 75]), sameDay: roll() < 0.6 };
  if (roll() < 0.2) s.fixed = Array.from({ length: 7 }, () => one<Muscles | null>([null, null, null, 'legs', 'other']));
  return s;
}

function someone(roll: () => number): Case {
  const one = <T,>(list: readonly T[]) => list[Math.floor(roll() * list.length)]!;
  const today = addDays('2026-12-26', Math.floor(roll() * 400));
  const goal = one(GOALS).id;
  const hours = one([0, 1, 2, 3, 4, 5, 6, 8, 10, 13]);
  const input: PlanInput = {
    goal,
    date: addDays(today, one([5, 9, 16, 23, 34, 50, 70, 84, 112, 140, 196, 250, 330]) + Math.floor(roll() * 7)),
    days: one(WEEKS),
    hours,
    longRide: one([0, 30, 60, 90, 120, 180, 240]),
    longRun: one([0, 0, 10, 20, 30, 45, 60, 90, 120]),
    swim: one([0, 50, 200, 500, 1000, 2000, 4000]),
    before: one(['never', 'once', 'often']),
    running: one(['yes', 'yes', 'yes', 'easy', 'no']),
    strength: lifting(roll),
    ftpKnown: roll() < 0.5,
  };
  if (goal === 'longride') input.km = one([60, 100, 150, 200, 300]);
  // Half of them know the road of their race.
  if (goal === 'ironman' && roll() < 0.5) input.course = { route: 'thun', who: { ftp: one([110, 160, 215, 280, 340]), kg: one([52, 68, 78, 95]), position: one(['road', 'bars', 'tt']), fade: one([0.095, 0.13, 0.175]) } };
  if (roll() < 0.5) (input.run10k = one([2400, 3000, 3600, 4200])), (input.swim400 = one([360, 480, 600]));
  return { input, style: one(STYLES).id, today };
}

export const cases = (n: number, seed = 7): Case[] => {
  const roll = dice(seed);
  return Array.from({ length: n }, () => someone(roll));
};

export const label = (c: Case) => `${c.input.goal} ${c.style} from ${c.today} to ${c.input.date}, ${JSON.stringify(c.input)}`;


/** Collects what is wrong, so that one run shows how often and where. */
export function wrongs() {
  const list: string[] = [];
  return {
    unless: (ok: boolean, what: () => string) => void (ok || list.push(what())),
    none: () => {
      if (list.length) console.error(`${list.length} times, for example:\n${list.slice(0, Number(process.env.SHOW ?? 3)).join('\n')}`);
      expect(list.length).toBe(0);
    },
  };
}

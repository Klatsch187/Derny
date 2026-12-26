import type { GoalId, PlanInput, StyleId } from './types';

export interface Goal {
  id: GoalId;
  name: string;
  group: 'Triathlon' | 'Cycling';
  about: string;
  /** Takes place on a certain day. */
  event: boolean;
  /**
   * Hours in the biggest weeks: below `tight` it is unlikely to work out, from `good` on it should,
   * and more than `most` brings little for this goal.
   */
  hours: { tight: number; good: number; most: number };
  /** Longest sessions towards the end, in minutes. More than that costs more than it brings. */
  longest: { bike: number; run: number };
  /** How long the longest ride and run have to get: [with some luck, with confidence]. */
  needs: { bike: [number, number]; run: [number, number] };
  /** How the time is split between the sports. */
  share: { swim: number; bike: number; run: number };
  /** Volume in the weeks between the last big one and the week of the event, as a share of the big ones. */
  taper: number[];
  /** Power on the bike on the day, in percent of FTP, and how long the parts take roughly, in minutes. */
  race: { percent: number; parts: { swim: number; bike: number; run: number } };
}

/**
 * Hours: 184 recreational Ironman finishers trained 13.9 h a week on average (Rüst and others, 2011),
 * another group 12.9 h (Esteve-Lanao and others, 2017). The shorter distances follow common coaching ranges.
 */
export const GOALS: Goal[] = [
  {
    id: 'sprint',
    name: 'Sprint triathlon',
    group: 'Triathlon',
    about: '750 m swim, 20 km ride, 5 km run',
    event: true,
    hours: { tight: 3, good: 4.5, most: 9 },
    longest: { bike: 90, run: 50 },
    needs: { bike: [35, 45], run: [20, 30] },
    share: { swim: 0.22, bike: 0.43, run: 0.35 },
    taper: [0.65],
    race: { percent: 97, parts: { swim: 17, bike: 38, run: 28 } },
  },
  {
    id: 'olympic',
    name: 'Olympic triathlon',
    group: 'Triathlon',
    about: '1.5 km swim, 40 km ride, 10 km run',
    event: true,
    hours: { tight: 4, good: 6, most: 12 },
    longest: { bike: 150, run: 80 },
    needs: { bike: [70, 90], run: [40, 55] },
    share: { swim: 0.2, bike: 0.45, run: 0.35 },
    taper: [0.6],
    race: { percent: 90, parts: { swim: 33, bike: 75, run: 56 } },
  },
  {
    id: 'half',
    name: 'Half Ironman',
    group: 'Triathlon',
    about: '1.9 km swim, 90 km ride, 21 km run',
    event: true,
    hours: { tight: 6.5, good: 9, most: 15 },
    longest: { bike: 240, run: 120 },
    needs: { bike: [130, 165], run: [65, 85] },
    share: { swim: 0.18, bike: 0.5, run: 0.32 },
    taper: [0.6],
    race: { percent: 80, parts: { swim: 42, bike: 180, run: 125 } },
  },
  {
    id: 'ironman',
    name: 'Ironman',
    group: 'Triathlon',
    about: '3.8 km swim, 180 km ride, 42 km run',
    event: true,
    hours: { tight: 9, good: 12, most: 20 },
    longest: { bike: 330, run: 150 },
    needs: { bike: [180, 240], run: [80, 110] },
    share: { swim: 0.17, bike: 0.53, run: 0.3 },
    taper: [0.75, 0.55],
    race: { percent: 70, parts: { swim: 78, bike: 370, run: 285 } },
  },
  {
    id: 'longride',
    name: 'Long ride or gran fondo',
    group: 'Cycling',
    about: 'A big day on the bike',
    event: true,
    hours: { tight: 4, good: 6, most: 14 },
    longest: { bike: 270, run: 0 },
    needs: { bike: [150, 190], run: [0, 0] },
    share: { swim: 0, bike: 1, run: 0 },
    taper: [0.6],
    race: { percent: 72, parts: { swim: 0, bike: 360, run: 0 } },
  },
  {
    id: 'ftp',
    name: 'Raise my FTP',
    group: 'Cycling',
    about: 'More power for long efforts, measured with a test at the end',
    event: false,
    hours: { tight: 2.5, good: 4, most: 12 },
    longest: { bike: 150, run: 0 },
    needs: { bike: [0, 0], run: [0, 0] },
    share: { swim: 0, bike: 1, run: 0 },
    taper: [],
    race: { percent: 100, parts: { swim: 0, bike: 60, run: 0 } },
  },
  {
    id: 'fitness',
    name: 'Get fit and stay fit',
    group: 'Cycling',
    about: 'Regular rides that build up gently',
    event: false,
    hours: { tight: 1.5, good: 2.5, most: 8 },
    longest: { bike: 105, run: 0 },
    needs: { bike: [0, 0], run: [0, 0] },
    share: { swim: 0, bike: 1, run: 0 },
    taper: [],
    race: { percent: 68, parts: { swim: 0, bike: 60, run: 0 } },
  },
];

/** A goal, with the long ride event stretched to its distance. */
export function goalOf(input: Pick<PlanInput, 'goal' | 'km'>): Goal {
  const g = GOALS.find((x) => x.id === input.goal)!;
  if (g.id !== 'longride') return g;
  const km = input.km ?? 150;
  const day = (km / 26) * 60;
  const longest = Math.round((Math.min(330, day * 0.72) / 15)) * 15;
  const k = longest / 270;
  return {
    ...g,
    about: `${km} km in one day`,
    hours: { tight: round(4 * (0.55 + 0.45 * k)), good: round(6 * (0.55 + 0.45 * k)), most: 14 },
    longest: { ...g.longest, bike: longest },
    needs: { ...g.needs, bike: [five(longest * 0.55), five(longest * 0.7)] },
    race: { percent: km > 170 ? 68 : km > 120 ? 72 : 76, parts: { swim: 0, bike: Math.round(day), run: 0 } },
  };
}

const round = (h: number) => Math.round(h * 2) / 2;
const five = (m: number) => Math.round(m / 5) * 5;

export const isTriathlon = (g: Goal) => g.group === 'Triathlon';

export interface Style {
  id: StyleId;
  name: string;
  about: string;
}

export const STYLES: Style[] = [
  { id: 'steady', name: 'Steady', about: 'Mostly easy riding, some tempo and threshold work, a little that is really hard.' },
  { id: 'polarized', name: 'Easy or hard', about: 'Easy days stay easy, and two days a week are very hard. Hardly anything in between.' },
  { id: 'compact', name: 'Short and sharp', about: 'Fewer hours and more intervals, for weeks with little time.' },
];

export const styleOf = (id: StyleId) => STYLES.find((s) => s.id === id)!;

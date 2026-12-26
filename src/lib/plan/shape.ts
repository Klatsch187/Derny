import { addDays } from '../metrics/form';
import { tryParse } from '../workout/parse';
import type { Segment } from '../workout/types';
import type { Goal } from './goals';
import { zoneFrom } from './land';
import { isLegs } from './strength';
import type { Muscles, Role, Session } from './types';

/** Trainings and seasons in the shape the velodrome draws: blocks with a length, a height and a zone. */

/** Percent of FTP that stands for each zone when there is no power. */
const HEIGHT = [0, 48, 68, 84, 100, 118, 140];

const block = (list: Segment[], minutes: number, percent: number, line = 0): void => {
  const start = list.at(-1)?.end ?? 0;
  const duration = Math.max(1, Math.round(minutes * 60));
  const load = { unit: 'ftp', from: percent, to: percent } as const;
  list.push({ index: list.length, start, end: start + duration, duration, load, line, step: { kind: 'step', duration, load } });
};

export type Drawn = Pick<Session, 'sport' | 'name' | 'minutes' | 'easy' | 'effort' | 'zone' | 'text'> & { role?: Role; muscles?: Muscles };

/**
 * Swims, runs and strength: easy at both ends, with as many blocks in between as the name says.
 * The day of the event looks like its goal.
 */
export function sessionShape(s: Drawn, goal?: Goal): Segment[] {
  if (s.text) return tryParse(s.text).segments;
  if (s.sport === 'race' && goal) return goalShape(goal);
  const out: Segment[] = [];
  const hard = s.minutes - s.easy;
  const easy = HEIGHT[Math.min(2, s.zone)]!;
  if (s.sport === 'strength') {
    // Sets and breaks. As high as it is hard for the legs.
    const high = isLegs(s) ? HEIGHT[Math.max(2, s.zone)]! : HEIGHT[1]!;
    for (let i = 0; i < 9; i++) block(out, (s.minutes / 9) * (i % 2 ? 0.8 : 1.16), i % 2 ? 36 : high);
    return out;
  }
  if (hard < 3) {
    if (/walk/.test(s.name)) {
      for (let i = 0; i < 6; i++) block(out, s.minutes / 6, i % 2 ? HEIGHT[2]! : HEIGHT[1]!);
      return out;
    }
    block(out, s.minutes * 0.15, HEIGHT[1]!);
    block(out, s.minutes * 0.7, easy);
    block(out, s.minutes * 0.15, HEIGHT[1]!);
    return out;
  }
  const n = Math.min(12, Number(/(\d+) x /.exec(s.name)?.[1] ?? 1));
  const between = n > 1 ? (s.easy * 0.4) / (n - 1) : 0;
  block(out, s.easy * (n > 1 ? 0.36 : 0.7), HEIGHT[2]!);
  for (let i = 0; i < n; i++) {
    if (i) block(out, between, HEIGHT[1]!);
    block(out, hard / n, HEIGHT[zoneFrom(s.effort)]!);
  }
  block(out, s.easy * (n > 1 ? 0.24 : 0.3), HEIGHT[1]!);
  return out;
}

/** The day itself: swim, ride and run after each other, as long as they roughly take. */
export function goalShape(g: Goal): Segment[] {
  const out: Segment[] = [];
  const { swim, bike, run } = g.race.parts;
  if (!g.event) {
    // No event, so it shows what the training is about instead.
    if (g.id === 'ftp') for (let i = 0; i < 4; i++) block(out, 8, 105), block(out, 4, 50);
    else for (const p of [55, 70, 80, 70, 88, 60]) block(out, 10, p);
    return out;
  }
  const p = g.race.percent;
  // The swim and the change are drawn a little longer than they are, or nobody would see them.
  if (swim) block(out, Math.max(swim, (bike + run) * 0.12), p), block(out, (bike + run) * 0.02, 20);
  block(out, bike, p);
  if (run) block(out, (bike + run) * 0.02, 20), block(out, run, p);
  return out;
}

export interface SeasonWeek {
  start: string;
  load: number;
  minutes: number;
  /** Minutes per zone, 1 to 6. Everything easy counts as endurance. */
  zones: number[];
  /** What the hard trainings are about; 1 for a light week without any. */
  zone: number;
}

export function seasonWeeks(weeks: { start: string; rest: boolean }[], sessions: Omit<Session, 'id'>[]): SeasonWeek[] {
  return weeks.map(({ start, rest }) => {
    // Strength training comes on top of the hours.
    const list = sessions.filter((s) => s.date >= start && s.date < addDays(start, 7) && s.sport !== 'race' && s.sport !== 'strength');
    const zones = [0, 0, 0, 0, 0, 0];
    for (const s of list) {
      zones[s.effort <= 2 ? 0 : 1]! += s.easy;
      zones[Math.max(1, s.zone - 1)]! += s.minutes - s.easy;
    }
    const hard = (sport: string) => list.filter((s) => s.sport === sport && s.role.includes('hard') && s.effort >= 5 && !s.test).map((s) => s.zone);
    const about = [hard('bike'), hard('run')].find((x) => x.length) ?? [];
    return { start, load: list.reduce((n, s) => n + s.load, 0), minutes: list.reduce((n, s) => n + s.minutes, 0), zones, zone: about.length ? Math.max(...about) : rest ? 1 : 2 };
  });
}

/** The zone a whole plan is about: the one most of its hard weeks are about. */
export function seasonZone(weeks: SeasonWeek[]): number {
  const count = new Map<number, number>();
  for (const w of weeks) if (w.zone > 2) count.set(w.zone, (count.get(w.zone) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 2;
}

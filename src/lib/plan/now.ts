import type { Workout } from '../workout/types';
import { easyRide, hardRide, longRide, openers, recoveryRide, type Family, type Ride } from './bike';
import { GOALS } from './goals';

/**
 * Rides that Derny suggests on the spot. Their id says how they are made, like `now:threshold:3:45` for the fourth
 * step of the threshold intervals in 45 minutes. So nothing has to be stored, and each can be found and ridden again.
 */
export const NOW = 'now:';

const EASY = ['spin', 'easy', 'long', 'openers'] as const;
const HARD = ['tempo', 'sweetspot', 'threshold', 'vo2', 'micro', 'overunder'] as const satisfies Family[];

export interface Made {
  kind: (typeof EASY)[number] | (typeof HARD)[number];
  /** The rung for intervals; for easy rides the flavour. */
  level: number;
  minutes: number;
}

export const nowId = (m: Made) => `${NOW}${m.kind}:${m.level}:${m.minutes}`;

export function madeOf(id: string | null): Made | null {
  const m = /^now:([a-z0-9]+):(\d+):(\d+)$/.exec(id ?? '');
  const kind = m && ([...EASY, ...HARD] as string[]).includes(m[1]!) ? (m[1] as Made['kind']) : null;
  return kind && { kind, level: Number(m![2]), minutes: Number(m![3]) };
}

export const isIntervals = (kind: Made['kind']): kind is (typeof HARD)[number] => (HARD as readonly string[]).includes(kind);

const goal = GOALS.find((g) => g.id === 'fitness')!;

export function make({ kind, level, minutes }: Made): Ride {
  if (isIntervals(kind)) return hardRide({ family: kind, level, most: minutes, goal, fill: true });
  if (kind === 'spin') return recoveryRide(minutes);
  if (kind === 'openers') return openers(minutes);
  return kind === 'long' ? longRide(minutes, 'base', goal, 'steady') : easyRide(minutes, level, 'steady');
}

export function nowWorkout(id: string): Workout | null {
  const m = madeOf(id);
  if (!m || m.minutes < 10 || m.minutes > 600) return null;
  const r = make(m);
  return { id, name: r.name, description: r.why, text: r.text!, builtin: true, createdAt: 0, updatedAt: 0 };
}

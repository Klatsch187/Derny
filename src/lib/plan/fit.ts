import { easyRide, hardRide, longRide, openers, recoveryRide, rungFrom, sharpener } from './bike';
import { goalOf } from './goals';
import { brickRun, easyRun, hardRun, longRun, swim } from './land';
import type { Content, Plan, Session } from './types';

/** The same training in another length. */

const five = (x: number) => Math.round(x / 5) * 5;

/** The shortest that still makes sense, in minutes. */
const LEAST = { bike: 20, run: 20, swim: 25 };

/** How much longer than planned a training may get: easy ones by half, long ones by a little, as from one week to the next. */
const longer = (s: Session, minutes: number) => (s.role.startsWith('long') ? Math.min(minutes, s.minutes + Math.min(30, Math.max(15, five(s.minutes * 0.12)))) : Math.min(minutes, Math.max(s.minutes + 30, five(s.minutes * 1.5))));

/**
 * A training of the plan for the time there is, or null if it only comes in one length. Intervals keep their watts
 * and lose repetitions, because it is the intensity that keeps a rider fit when there is less time (Spiering and
 * others, 2021).
 */
export function fitted(s: Session, minutes: number, p: Pick<Plan, 'input' | 'style' | 'weeks'>): Content | null {
  if (s.sport === 'race' || s.sport === 'strength' || s.test || minutes < LEAST[s.sport]) return null;
  const { input, style } = p;
  const goal = goalOf(input);
  const week = p.weeks.findLast((w) => w.start <= s.date);
  const phase = !week || week.rest ? 'base' : week.phase;
  const walk = week?.walk ?? null;
  const m = Math.round(minutes > s.minutes ? longer(s, minutes) : minutes);
  const long = s.role.startsWith('long');
  const part = (): Omit<Content, 'rung'> | null => {
    if (s.sport === 'swim') return swim(input, m, /^Technique/.test(s.name) ? 'technique' : /^Endurance/.test(s.name) ? 'endurance' : 'intervals', 1, goal);
    if (s.sport === 'run') {
      const kind = /^run-(threshold|fast|race):(\d+)/.exec(s.rung ?? '');
      if (kind) return m >= 28 ? hardRun(input, m, Number(kind[2]), kind[1] as 'fast') : easyRun(input, m, walk, false);
      if (long) return longRun(input, m, walk, phase, goal);
      return s.role === 'brick' ? brickRun(input, m) : easyRun(input, m, walk, /strides/.test(s.name));
    }
    if (long) return m >= 45 ? longRide(m, phase, goal, style, 0, s.course) : easyRide(m, 0, style);
    if (s.name === 'Openers') return openers(m);
    const rung = s.rung ? (s.rung.split(':') as [NonNullable<ReturnType<typeof rungFrom>>[0], string]) : rungFrom(s.name);
    if (rung?.[0] === 'race' && !s.rung) return m >= 25 ? sharpener(m, goal) : openers(m);
    if (rung) return hardRide({ family: rung[0], level: Number(rung[1]), most: m, goal, fill: m > s.minutes });
    if (s.name === 'Easy spin') return recoveryRide(m);
    return easyRide(m, /fast legs/.test(s.name) ? 1 : /building/.test(s.name) ? 2 : 0, style);
  };
  const c = part();
  // The same intervals with less around them are still the same rung.
  return c && s.rung && c.name === s.name ? { ...c, rung: s.rung } : c;
}

/** Minutes above easy that are left of a training, as a share. What a shorter one is still worth depends on it. */
export const intensityLeft = (s: Pick<Session, 'minutes' | 'easy'>, c: Pick<Content, 'minutes' | 'easy'>) => Math.min(1, (c.minutes - c.easy) / Math.max(1, s.minutes - s.easy));

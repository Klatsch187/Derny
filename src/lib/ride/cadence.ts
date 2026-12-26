import { percentOfFtp } from '../workout/plan';
import type { Range, Segment } from '../workout/types';
import type { Ride } from './types';

/**
 * While the trainer holds the watts, the only thing the legs decide is how fast they turn: slower means pushing
 * harder, faster means pushing less. So that is what the rider has to keep an eye on.
 *
 * In studies no prescribed cadence was clearly better than the one riders choose by themselves (Hansen and
 * Rønnestad, 2017). So the range is wide and sits around the rider's own cadence. Its lower end matters more:
 * below it the trainer pushes back harder and harder, until the legs give up.
 */

/** Until Derny has seen enough riding to know better. The numbers in its own workouts are written for this rider. */
export const TYPICAL = 88;
const LEAST = 55;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const DAY = 86_400_000;

/** How fast the rider usually turns the pedals, from the steady parts of the last weeks. Null without enough of them. */
export function usualCadence(rides: Ride[], now = Date.now()): number | null {
  const parts = rides
    .filter((r) => now - r.startedAt < 70 * DAY)
    .flatMap((r) => r.laps)
    // Short steps are often drills, and in the hardest and easiest ones the cadence is all over the place.
    .filter((l) => l.zone >= 2 && l.zone <= 4 && l.end - l.start >= 180 && l.cadence !== null && l.cadence >= 55 && l.cadence <= 115)
    .map((l) => ({ rpm: l.cadence!, s: l.end - l.start }))
    .sort((a, b) => a.rpm - b.rpm);
  const total = parts.reduce((a, p) => a + p.s, 0);
  if (total < 1200) return null;
  let sum = 0;
  const middle = parts.find((p) => (sum += p.s) >= total / 2)!;
  return clamp(Math.round(middle.rpm), 70, 100);
}

/**
 * The range for a step, in turns per minute. In the rider's own workouts a number means just that, give or take five.
 * In Derny's (`ours`) it is meant for a typical rider and moves along with the one on the bike.
 */
export function aimFor(s: Segment | null, ftp: number, own: number, ours: boolean): Range {
  const range = (middle: number, down: number, up: number) => ({ from: Math.max(LEAST, Math.round(middle - down)), to: Math.round(middle + up) });
  if (s?.cadence) {
    const { from, to } = s.cadence;
    if (!ours) return from === to ? range(from, 5, 5) : { from, to };
    // Drills are about speed, everything else only leans a little towards faster or slower legs.
    const middle = (from + to) / 2;
    const half = (to - from) / 2;
    return range(own + (middle - TYPICAL) * (middle > 100 ? 1 : 0.6), Math.max(6, half), Math.max(8, half));
  }
  const percent = s && s.load.unit !== 'free' ? (percentOfFtp(s.load, 0, ftp)! + percentOfFtp(s.load, 1, ftp)!) / 2 : 50;
  return percent >= 88 ? range(own, 6, 10) : percent >= 60 ? range(own, 9, 12) : range(own, 14, 14);
}

export type Pace = 'slow' | 'right' | 'fast';

/** Steps shorter than this are over before a hint would help. */
export const TOO_SHORT = 20;
/** Seconds the legs get at the start of a step and after a break. */
export const SETTLE = 8;

/** Tells legs that are too slow or too fast from a moment's wobble. Wants one reading per second. */
export class Pacer {
  pace: Pace = 'right';
  private recent: number[] = [];
  private quiet = SETTLE;
  private out = 0;

  /** A new step or a fresh start. */
  settle() {
    this.pace = 'right';
    this.recent = [];
    this.quiet = SETTLE;
    this.out = 0;
  }

  second(rpm: number | null, aim: Range | null): Pace {
    if (rpm === null || !aim) {
      this.settle();
      return this.pace;
    }
    this.recent = [...this.recent, rpm].slice(-3);
    if (this.quiet > 0) {
      this.quiet--;
      return this.pace;
    }
    const mean = this.recent.reduce((a, b) => a + b, 0) / this.recent.length;
    const side: Pace = mean < aim.from - 0.5 ? 'slow' : mean > aim.to + 0.5 ? 'fast' : 'right';
    if (side === 'right' || side === this.pace) this.out = 0;
    if (side === 'right') this.pace = side;
    else if (side !== this.pace && ++this.out >= (side === 'slow' ? 2 : 4)) (this.pace = side), (this.out = 0);
    return this.pace;
  }
}

/** Share of the seconds with a range in which the legs kept to it, or null if there were hardly any. */
export function cadenceHeld(laps: { start: number; end: number; aim?: Range }[], cadence: (number | null)[], target: (number | null)[]): number | null {
  let held = 0;
  let n = 0;
  for (const l of laps) {
    if (!l.aim || l.end - l.start < TOO_SHORT) continue;
    for (let i = l.start + SETTLE; i < l.end; i++) {
      const rpm = cadence[i];
      if (rpm === null || rpm === undefined || target[i] == null) continue;
      n++;
      if (rpm >= l.aim.from - 1 && rpm <= l.aim.to + 1) held++;
    }
  }
  return n >= 60 ? held / n : null;
}

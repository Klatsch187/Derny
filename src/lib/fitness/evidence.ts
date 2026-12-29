import { fillGaps, rolling } from '../metrics/power';
import type { Pause, Streams } from '../ride/engine';

/** What a ride says about the rider's fitness, boiled down to a few numbers that are kept with it. */
export interface Evidence {
  /** Steady parts: watts, heart rate, and the minute they were at. */
  heartAt: [watts: number, bpm: number, minute: number][];
  /** How much it takes out of a rider: the minutes at FTP that would be as tiring. */
  strain: number;
  /** Seconds in hard steps in which the legs couldn't follow the trainer. */
  gaveWay: number;
  /** The highest heart rate that lasted for some seconds, so that a slipping strap doesn't count. */
  top: number | null;
}

const LAG = 45; // s until the heart has caught up with the legs by two thirds
const SETTLE = 150; // s of steady power before the heart rate means something
const FIRST = 300; // s; before that the body is still waking up
const LAST = 75 * 60; // s; after that the heart drifts too much
const PIECE = 600; // s

/** Where a watch counted the pedal strokes instead of the heartbeats for most of the minute before or after. */
function strokes({ heart, cadence }: Streams): boolean[] {
  const n = heart.length;
  const out = new Array<boolean>(n).fill(false);
  for (const step of [1, -1]) {
    let share = 0;
    for (let i = step > 0 ? 0 : n - 1; i >= 0 && i < n; i += step) {
      share += (+(!!heart[i] && Math.abs(heart[i]! - (cadence[i] ?? 0)) <= 4) - share) / 60;
      if (share >= 0.5) out[i] = true;
    }
  }
  return out;
}

/** Heart rate against power, from the parts in which both were steady. */
export function heartAt(s: Streams, ftp: number): Evidence['heartAt'] {
  const watts = fillGaps(s.power);
  const calm = rolling(watts, 30);
  const counted = strokes(s);
  const long = new Float64Array(watts.length + 1);
  watts.forEach((w, i) => (long[i + 1] = long[i]! + w));
  const between = (a: number, b: number) => (long[b]! - long[a]!) / Math.max(1, b - a);
  const out: Evidence['heartAt'] = [];
  let follow = watts[0] ?? 0; // the power that the heart is answering to
  let from = -1;
  let sum = [0, 0];
  const close = (i: number) => {
    if (from >= 0 && i - from >= 60) out.push([Math.round(sum[0]! / (i - from)), Math.round((sum[1]! / (i - from)) * 10) / 10, Math.round((from + i) / 120)]);
    from = -1;
    sum = [0, 0];
  };
  const end = Math.min(watts.length, LAST);
  for (let i = 0; i < end; i++) {
    follow += (watts[i]! - follow) / LAG;
    let steady = i >= FIRST && !!s.heart[i] && (s.cadence[i] ?? 60) > 40 && !counted[i];
    if (steady) {
      let lo = Infinity;
      let hi = 0;
      for (let k = i - SETTLE; k <= i; k += 10) (lo = Math.min(lo, calm[k]!)), (hi = Math.max(hi, calm[k]!));
      // After something hard the heart takes its time to come down.
      steady = hi - lo <= 0.07 * ftp && between(Math.max(0, i - 480), i - SETTLE) <= follow + 0.1 * ftp;
    }
    if (!steady || i - from >= PIECE) close(i);
    if (!steady) continue;
    if (from < 0) from = i;
    sum[0]! += follow;
    sum[1]! += s.heart[i]!;
  }
  close(end);
  return out;
}

/** The harder, the more a minute costs: at 90% of FTP less than half of one at FTP, at 110% twice as much. */
const COST = 8;

export function strain(power: Streams['power'], ftp: number): number {
  let sum = 0;
  for (const w of rolling(fillGaps(power), 30)) {
    const x = (w / ftp) ** 2;
    sum += x * x * x * x; // to the power of COST
  }
  return Math.round(sum / 6) / 10;
}

/**
 * Seconds in which the power stayed well below a hard target for longer than a moment. After a pause the trainer builds
 * up again, which takes as long as after a new target. Legs that stand still or a gap in the recording say nothing.
 */
export function gaveWay(s: Streams, ftp: number, pauses: Pick<Pause, 'at'>[] = []): number {
  const watts = rolling(fillGaps(s.power), 5);
  const back = new Set(pauses.map((p) => p.at));
  let since = 0;
  let run = 0;
  let sum = 0;
  for (let i = 0; i < watts.length; i++) {
    const t = s.target[i];
    const before = s.target[i - 1];
    since = t == null || before == null || Math.abs(t - before) > 8 || back.has(i) ? 0 : since + 1;
    const turning = s.power[i] != null && (s.cadence[i] ?? 60) >= 30;
    const short = turning && t != null && t >= 0.85 * ftp && since >= 10 && watts[i]! < 0.88 * t;
    run = short ? run + 1 : 0;
    if (run === 8) sum += 8;
    else if (run > 8) sum++;
  }
  return sum;
}

const HELD = 10; // s

export function topHeart(heart: Streams['heart']): number | null {
  let top: number | null = null;
  for (let i = HELD - 1; i < heart.length; i++) {
    let low = Infinity;
    for (let k = i - HELD + 1; k <= i; k++) low = Math.min(low, heart[k] || 0);
    if (low > (top ?? 0)) top = low;
  }
  return top;
}

export const evidenceOf = (s: Streams, ftp: number, pauses: Pick<Pause, 'at'>[] = []): Evidence => ({ heartAt: heartAt(s, ftp), strain: strain(s.power, ftp), gaveWay: gaveWay(s, ftp, pauses), top: topHeart(s.heart) });

/** How much harder a ride feels when its strain is e times (2.7 times) as high, in points from 1 to 10. */
const FEEL = 1.65;

/**
 * How hard a ride feels on average, from 1 to 10. `share` is the FTP it was planned with as a share of the real one:
 * for somebody with less FTP than they think, everything is harder than it should be.
 */
export const expectedEffort = (strained: number, share = 1) => Math.min(9.5, Math.max(1.5, 2 + FEEL * Math.log(Math.max(0.05, strained * share ** COST))));

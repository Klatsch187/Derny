import { HEART_ZONES, POWER_ZONES, heartZone, powerZone } from './zones';

/** One value per second. `null` marks a second without a reading. */
export type Stream = (number | null)[];

/** Bridges short gaps with the last value and longer ones with zero, so sums stay honest. */
export function fillGaps(s: Stream, bridge = 5): number[] {
  const out = new Array<number>(s.length);
  let last = 0;
  let missing = Infinity;
  for (let i = 0; i < s.length; i++) {
    const v = s[i];
    if (v !== null && v !== undefined) {
      last = v;
      missing = 0;
      out[i] = v;
    } else {
      missing++;
      out[i] = missing <= bridge ? last : 0;
    }
  }
  return out;
}

export const mean = (xs: ArrayLike<number>) => {
  if (!xs.length) return 0;
  let sum = 0;
  for (let i = 0; i < xs.length; i++) sum += xs[i]!;
  return sum / xs.length;
};

/** Mean of the seconds that have a reading, or null if none do. */
export function meanOf(s: Stream): number | null {
  let sum = 0;
  let n = 0;
  for (const v of s) if (v !== null && v !== undefined) (sum += v), n++;
  return n ? sum / n : null;
}

export function maxOf(s: Stream): number | null {
  let max: number | null = null;
  for (const v of s) if (v !== null && v !== undefined && (max === null || v > max)) max = v;
  return max;
}

/** Trailing moving average. */
export function rolling(xs: number[], window: number): number[] {
  const out = new Array<number>(xs.length);
  let sum = 0;
  for (let i = 0; i < xs.length; i++) {
    sum += xs[i]!;
    if (i >= window) sum -= xs[i - window]!;
    out[i] = sum / Math.min(i + 1, window);
  }
  return out;
}

/** Fourth-power mean of the 30-second rolling average. */
export function normalizedPower(watts: number[]): number {
  if (!watts.length) return 0;
  const r = rolling(watts, 30);
  // The first 30 seconds don't have a full window yet; skip them when there is enough ride left.
  const from = r.length > 60 ? 29 : 0;
  let sum = 0;
  for (let i = from; i < r.length; i++) sum += r[i]! ** 4;
  return (sum / (r.length - from)) ** 0.25;
}

/** Training load: 100 is one hour at FTP. */
export const trainingLoad = (seconds: number, np: number, ftp: number) => (ftp > 0 ? (seconds * np * np) / (ftp * ftp * 36) : 0);

/** Mechanical work in kJ. */
export const workKj = (watts: number[]) => watts.reduce((a, b) => a + b, 0) / 1000;

/** Food energy for that work, at a gross efficiency of 24%. */
export const kcalFromKj = (kj: number) => kj / 4.184 / 0.24;

export function powerZoneSeconds(watts: Stream, ftp: number): number[] {
  const out = new Array<number>(POWER_ZONES.length).fill(0);
  for (const w of watts) if (w !== null && w !== undefined) out[powerZone(w, ftp) - 1]!++;
  return out;
}

export function heartZoneSeconds(bpm: Stream, maxHr: number): number[] {
  const out = new Array<number>(HEART_ZONES.length).fill(0);
  for (const b of bpm) if (b) out[heartZone(b, maxHr) - 1]!++;
  return out;
}

export const PEAK_DURATIONS = [5, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600] as const;

/** Best average power for each duration. Durations longer than the ride are left out. */
export function bestEfforts(watts: number[], durations: readonly number[] = PEAK_DURATIONS): Record<number, number> {
  const sum = new Float64Array(watts.length + 1);
  for (let i = 0; i < watts.length; i++) sum[i + 1] = sum[i]! + watts[i]!;
  const out: Record<number, number> = {};
  for (const d of durations) {
    if (d > watts.length) continue;
    let best = 0;
    for (let i = d; i <= watts.length; i++) best = Math.max(best, sum[i]! - sum[i - d]!);
    out[d] = Math.round(best / d);
  }
  return out;
}

/** Speed on a flat road for a given power, in m/s. Keeps distance meaningful when gears don't move the flywheel. */
export function virtualSpeed(watts: number, riderKg: number): number {
  if (watts <= 0) return 0;
  const mass = riderKg + 9;
  const rolling = 0.004 * mass * 9.81;
  const air = 0.5 * 1.2 * 0.32;
  const p = watts * 0.975;
  let v = Math.cbrt(p / air);
  for (let i = 0; i < 8; i++) v -= (air * v ** 3 + rolling * v - p) / (3 * air * v * v + rolling);
  return Math.max(0, v);
}

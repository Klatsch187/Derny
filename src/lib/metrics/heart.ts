import { fillGaps, mean, type Stream } from './power';

/**
 * Drops beats that can't be right: outside 300–2000 ms, or more than 20% away from
 * the median of their neighbours (missed or extra beats).
 */
export function cleanRr(rr: number[]): { rr: number[]; kept: number } {
  const plausible = rr.filter((x) => x >= 300 && x <= 2000);
  const ok = plausible.filter((x, i) => {
    const window = plausible.slice(Math.max(0, i - 3), i + 4).sort((a, b) => a - b);
    const median = window[Math.floor(window.length / 2)]!;
    return Math.abs(x - median) <= 0.2 * median;
  });
  return { rr: ok, kept: rr.length ? ok.length / rr.length : 0 };
}

/** Root mean square of successive differences, in ms: the usual short-term HRV number. */
export function rmssd(rr: number[]): number | null {
  if (rr.length < 20) return null;
  let sum = 0;
  for (let i = 1; i < rr.length; i++) sum += (rr[i]! - rr[i - 1]!) ** 2;
  return Math.sqrt(sum / (rr.length - 1));
}

/**
 * Heart rate drift: how much power per heartbeat falls from the first half to the second.
 * Null for rides that are too short to say anything.
 */
export function drift(power: number[], heart: Stream): number | null {
  const n = Math.min(power.length, heart.length);
  if (n < 1200) return null;
  const half = Math.floor(n / 2);
  const ratio = (a: number, b: number) => {
    let p = 0;
    let h = 0;
    let k = 0;
    for (let i = a; i < b; i++) {
      const bpm = heart[i];
      if (!bpm) continue;
      p += power[i]!;
      h += bpm;
      k++;
    }
    return k > (b - a) * 0.6 && h > 0 ? p / h : null;
  };
  const first = ratio(0, half);
  const second = ratio(half, n);
  if (!first || !second) return null;
  return ((first - second) / first) * 100;
}

/** Largest drop in heart rate within 60 seconds after an effort ends. */
export function heartRateRecovery(heart: Stream, effortEnds: number[]): number | null {
  let best: number | null = null;
  const around = (t: number) => {
    const xs = heart.slice(Math.max(0, t - 2), t + 3).filter((x): x is number => !!x);
    return xs.length ? mean(xs) : null;
  };
  for (const end of effortEnds) {
    // Heart rate keeps climbing for a few seconds after the effort, so start from the local peak.
    let peakAt = end;
    for (let t = end; t <= Math.min(end + 15, heart.length - 1); t++) if ((heart[t] ?? 0) > (heart[peakAt] ?? 0)) peakAt = t;
    const a = around(peakAt);
    const b = peakAt + 60 < heart.length ? around(peakAt + 60) : null;
    if (a !== null && b !== null && (best === null || a - b > best)) best = a - b;
  }
  return best === null ? null : Math.round(best);
}

/** Tanaka, Monahan and Seals (2001). */
export const estimateMaxHr = (age: number) => Math.round(208 - 0.7 * age);

/** Sitko and others (2021): VO2max from the best five minutes, in ml/kg/min. */
export const estimateVo2max = (fiveMinuteWatts: number, kg: number) => 16.6 + 8.87 * (fiveMinuteWatts / kg);

/** Seconds until the heart has answered to other watts by two thirds: a quick heart and a slow one. */
const [QUICK, SLOW] = [30, 75];
/** Seconds after which it has come down from something harder. */
const REST = 300;
/** Beats per minute below what was seen before that can't be right, and those that can't either right next to them. */
const [FAR, NEAR] = [20, 8];
/** Later in a ride the heart is faster anyway: by so much, and by so much more every minute. */
const [LATER, DRIFT] = [15, 0.15];

/**
 * Heart rate without the stretches that can't be right, and how many seconds they have. A watch may count the pedal
 * strokes instead of the heartbeats, and a strap may slip. Then the heart seems slower than the same ride has shown it
 * at less power, which would pass for fitness. `pauses` say at which second the ride was paused, and for how long.
 */
export function believable({ power, heart, cadence }: { power: Stream; heart: Stream; cadence: Stream }, pauses: { at: number; ms: number }[] = []): { heart: Stream; lost: number } {
  const n = heart.length;
  const watts = fillGaps(power, n);
  /** What the heart answers to at the very least, and at most. */
  const low = new Float64Array(n);
  const high = new Float64Array(n);
  const paused = new Map(pauses.map((p) => [p.at, p.ms / 1000]));
  for (let i = 0; i < n; i++) {
    const rest = paused.get(i) ?? 0;
    const w = watts[i] ?? 0;
    const a = (low[i - 1] ?? 0) * Math.exp(-rest / QUICK);
    const b = (high[i - 1] ?? 0) * Math.exp(-rest / SLOW);
    low[i] = a + (w - a) / (w > a ? SLOW : QUICK);
    high[i] = b + (w - b) / (w > b ? QUICK : SLOW);
  }
  const bpm = new Float64Array(n); // over 15 s, 0 if there is none
  for (let i = 0; i < n; i++) bpm[i] = mean(heart.slice(Math.max(0, i - 7), i + 8).filter((x): x is number => !!x));
  /** The most or the least of some seconds, looking at every 15th. */
  const among = (xs: Float64Array, from: number, to: number, pick: (...x: number[]) => number) => {
    let out = xs[from]!;
    for (let k = from; k <= to; k += 15) out = pick(out, xs[k]!);
    return out;
  };

  /** What the heart rate should be at least, by everything on one side of a second. */
  const least = new Float64Array(n);
  const look = (from: number, step: 1 | -1, off: number, drift: number) => {
    const seen = new Float64Array(300); // the highest heart rate that has lasted, up to every power in steps of 10 W
    for (let i = from; i >= 0 && i < n; i += step) {
      least[i] = Math.max(least[i]!, seen[Math.min(299, Math.floor(low[i]! / 10 + 1.5))]! - off + drift * i);
      const lasting = i < 60 || i >= n - 60 ? 0 : among(bpm, i - 60, i + 60, Math.min) - drift * i;
      for (let b = Math.ceil(among(high, Math.max(0, i - REST), i, Math.max) / 10); b < 300 && seen[b]! < lasting; b++) seen[b] = lasting;
    }
  };
  look(0, 1, 0, 0);
  look(n - 1, -1, LATER, DRIFT / 60);

  const out = heart.slice();
  let lost = 0;
  for (let i = 0; i < n; i++) {
    let end = i;
    let far = 0;
    for (; end < n && (!bpm[end] || least[end]! - bpm[end]! >= NEAR); end++) {
      if (bpm[end] && (least[end]! - bpm[end]! >= FAR || Math.abs(bpm[end]! - (cadence[end] ?? 0)) <= 3)) far++;
    }
    if (far >= 20) {
      // It goes wrong within seconds, and takes longer to find the way back.
      for (let k = Math.max(0, i - 15); k < Math.min(n, end + 30); k++) if (out[k]) (out[k] = null), lost++;
    }
    i = Math.max(i, end);
  }
  // Which part is right can only be told if most of it is.
  return lost * 2 > heart.filter((x) => x).length ? { heart, lost: 0 } : { heart: out, lost };
}

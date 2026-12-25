import { mean, type Stream } from './power';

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

/** Sitko and others (2021): VO₂max from the best five minutes, in ml/kg/min. */
export const estimateVo2max = (fiveMinuteWatts: number, kg: number) => 16.6 + 8.87 * (fiveMinuteWatts / kg);

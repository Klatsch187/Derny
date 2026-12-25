import { kcalFromKj, normalizedPower, trainingLoad, workKj } from '../metrics/power';
import { POWER_ZONES, powerZone, zoneName } from '../metrics/zones';
import type { Load, Segment } from './types';

/** Free riding is counted as easy endurance when estimating a plan. */
const FREE_ESTIMATE = 60;

/** Target at a point inside a step (0–1), in watts. Null for free riding. */
export function targetWatts(load: Load, fraction: number, ftp: number): number | null {
  if (load.unit === 'free') return null;
  const v = load.from + (load.to - load.from) * Math.min(1, Math.max(0, fraction));
  return load.unit === 'ftp' ? (v / 100) * ftp : v;
}

export const percentOfFtp = (load: Load, fraction: number, ftp: number): number | null => {
  const w = targetWatts(load, fraction, ftp);
  return w === null ? null : (w / ftp) * 100;
};

export function segmentZone(s: Segment, ftp: number): number {
  if (s.load.unit === 'free') return 0;
  return powerZone((targetWatts(s.load, 0, ftp)! + targetWatts(s.load, 1, ftp)!) / 2, ftp);
}

export function segmentName(s: Segment, segments: Segment[], ftp: number): string {
  if (s.load.unit === 'free') return 'Free ride';
  const rising = s.load.to > s.load.from;
  const falling = s.load.to < s.load.from;
  if (rising && s.index === 0) return 'Warm-up';
  if (falling && s.index === segments.length - 1) return 'Cool-down';
  if (rising) return 'Ramp up';
  if (falling) return 'Ramp down';
  return zoneName(segmentZone(s, ftp));
}

export interface PlanStats {
  seconds: number;
  np: number;
  intensity: number; // np / ftp
  load: number;
  kj: number;
  kcal: number;
  zoneSeconds: number[]; // per power zone
  zone: number; // the zone the workout is about
}

export function planStats(segments: Segment[], ftp: number): PlanStats {
  const watts: number[] = [];
  const zoneSeconds = new Array<number>(POWER_ZONES.length).fill(0);
  for (const s of segments) {
    for (let t = 0; t < s.duration; t++) {
      const w = targetWatts(s.load, t / s.duration, ftp) ?? (FREE_ESTIMATE / 100) * ftp;
      watts.push(w);
      zoneSeconds[powerZone(w, ftp) - 1]!++;
    }
  }
  const np = normalizedPower(watts);
  const seconds = watts.length;
  const kj = workKj(watts);
  return { seconds, np, intensity: np / ftp, load: trainingLoad(seconds, np, ftp), kj, kcal: kcalFromKj(kj), zoneSeconds, zone: keyZone(zoneSeconds) };
}

/** The hardest zone with a meaningful amount of time in it. */
export function keyZone(zoneSeconds: number[]): number {
  const total = zoneSeconds.reduce((a, b) => a + b, 0);
  if (!total) return 1;
  for (let z = 6; z >= 2; z--) {
    const need = z >= 5 ? Math.max(60, total * 0.03) : total * 0.12;
    if (zoneSeconds[z - 1]! >= need) return z;
  }
  return 1;
}

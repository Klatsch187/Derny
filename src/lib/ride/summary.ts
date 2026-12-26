import { evidenceOf } from '../fitness/evidence';
import { drift, heartRateRecovery } from '../metrics/heart';
import {
  bestEfforts,
  fillGaps,
  heartZoneSeconds,
  kcalFromKj,
  maxOf,
  meanOf,
  mean,
  normalizedPower,
  powerZoneSeconds,
  rolling,
  trainingLoad,
  virtualSpeed,
  workKj,
  type Stream,
} from '../metrics/power';
import { keyZone, segmentName, segmentZone } from '../workout/plan';
import type { Range, Segment } from '../workout/types';
import { cadenceHeld } from './cadence';
import type { Lap, Streams } from './engine';
import type { RideLap, RideSummary } from './types';

export const TRACE_POINTS = 180;

/** Averages a stream down to a fixed number of points. */
export function resample(xs: number[], points: number): number[] {
  if (xs.length <= points) return xs.map(Math.round);
  return Array.from({ length: points }, (_, i) => {
    const a = Math.floor((i * xs.length) / points);
    const b = Math.max(a + 1, Math.floor(((i + 1) * xs.length) / points));
    return Math.round(mean(xs.slice(a, b)));
  });
}

/** Share of the seconds with a target that were held within 5% or 10 W. */
export function onTarget(watts: number[], target: Stream): number | null {
  const smooth = rolling(watts, 3);
  let held = 0;
  let n = 0;
  let since = 0; // seconds since the target last jumped; the trainer needs a moment to follow
  for (let i = 0; i < target.length; i++) {
    const t = target[i];
    if (t === null || t === undefined) {
      since = 0;
      continue;
    }
    const prev = target[i - 1];
    since = prev === null || prev === undefined || Math.abs(t - prev) > 8 ? 0 : since + 1;
    if (since < 5) continue;
    n++;
    if (Math.abs(smooth[i]! - t) <= Math.max(10, t * 0.05)) held++;
  }
  return n >= 30 ? held / n : null;
}

const round = (v: number | null) => (v === null ? null : Math.round(v));

export function summarizeLaps(laps: Lap[], segments: Segment[], streams: Streams, ftp: number, aims: Range[] = []): RideLap[] {
  return laps.map((l) => {
    const seg = l.segment === null ? null : (segments[l.segment] ?? null);
    const aim = l.segment === null ? undefined : aims[l.segment];
    const part = (s: Stream) => round(meanOf(s.slice(l.start, l.end)));
    return {
      name: seg ? segmentName(seg, segments, ftp) : 'Extra time',
      zone: seg ? segmentZone(seg, ftp) : 1,
      start: l.start,
      end: l.end,
      target: part(streams.target),
      power: part(streams.power),
      cadence: part(streams.cadence),
      heart: part(streams.heart),
      ...(aim ? { aim } : {}),
    };
  });
}

/** What the ride was about: its plan where it followed one, otherwise the power itself. */
function rideZone(laps: RideLap[], powerZones: number[]): number {
  const planned = new Array<number>(powerZones.length).fill(0);
  let covered = 0;
  for (const l of laps) {
    if (l.target === null || !l.zone) continue;
    planned[l.zone - 1]! += l.end - l.start;
    covered += l.end - l.start;
  }
  const total = powerZones.reduce((a, b) => a + b, 0);
  return keyZone(covered >= total * 0.6 ? planned : powerZones);
}

export function summarize(streams: Streams, laps: RideLap[], who: { ftp: number; maxHr: number; weight: number }): RideSummary {
  const watts = fillGaps(streams.power);
  const seconds = watts.length;
  const np = normalizedPower(watts);
  const kj = workKj(watts);
  const hasHeart = streams.heart.some((h) => h);
  const powerZones = powerZoneSeconds(streams.power, who.ftp);
  // An effort is a tempo-or-harder block of at least 30 s followed by something easier.
  const efforts = laps.filter((l, i) => l.zone >= 3 && l.end - l.start >= 30 && laps[i + 1] && (laps[i + 1]!.power ?? 0) < (l.power ?? 0) * 0.8);
  let distance = 0;
  for (const w of watts) distance += virtualSpeed(w, who.weight);
  return {
    seconds,
    power: Math.round(mean(watts)),
    maxPower: maxOf(streams.power) ?? 0,
    np: Math.round(np),
    intensity: np / who.ftp,
    load: Math.round(trainingLoad(seconds, np, who.ftp)),
    kj: Math.round(kj),
    kcal: Math.round(kcalFromKj(kj)),
    distance: Math.round(distance),
    // Coasting seconds would drag cadence down without meaning anything.
    cadence: round(meanOf(streams.cadence.map((c) => (c ? c : null)))),
    heart: round(meanOf(streams.heart)),
    maxHeart: maxOf(streams.heart),
    powerZones,
    heartZones: hasHeart ? heartZoneSeconds(streams.heart, who.maxHr) : null,
    peaks: bestEfforts(watts),
    onTarget: onTarget(watts, streams.target),
    cadenceHeld: cadenceHeld(laps, streams.cadence, streams.target),
    drift: hasHeart ? drift(watts, streams.heart) : null,
    recovery: hasHeart ? heartRateRecovery(streams.heart, efforts.map((l) => l.end - 1)) : null,
    zone: rideZone(laps, powerZones),
    trace: resample(watts, TRACE_POINTS),
    evidence: evidenceOf(streams, who.ftp),
  };
}

/** What a finished test says about FTP, or null when it wasn't long enough. */
export function ftpFromTest(test: 'ramp' | '20min', summary: RideSummary): { ftp: number; basis: string } | null {
  if (test === 'ramp') {
    const best = summary.peaks[60];
    return best && summary.seconds > 300 ? { ftp: Math.round(best * 0.75), basis: `75% of your best minute, ${best} W` } : null;
  }
  const best = summary.peaks[1200];
  return best ? { ftp: Math.round(best * 0.95), basis: `95% of your best 20 minutes, ${best} W` } : null;
}

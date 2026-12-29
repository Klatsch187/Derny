import { evidenceOf } from '../fitness/evidence';
import { believable, drift, heartRateRecovery } from '../metrics/heart';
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
import { roadOf, slopeName } from '../route/rides';
import type { Course, Range, Segment } from '../workout/types';
import { cadenceHeld } from './cadence';
import type { Lap, Pause, Streams } from './engine';
import type { Ride, RideLap, RideSummary } from './types';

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
const average = (s: Stream, l: { start: number; end: number }) => round(meanOf(s.slice(l.start, l.end)));

/** What the numbers are made from: the ride without heart rate that can't be right. What was recorded stays as it is. */
export function trusted(streams: Streams, pauses: Pause[]): { streams: Streams; lost: number } {
  const { heart, lost } = believable(streams, pauses);
  return { streams: { ...streams, heart }, lost };
}

export function summarizeLaps(laps: Lap[], segments: Segment[], streams: Streams, ftp: number, aims: Range[] = [], course?: Course): RideLap[] {
  const road = roadOf(course, segments.length);
  return laps.map((l) => {
    const seg = l.segment === null ? null : (segments[l.segment] ?? null);
    const aim = l.segment === null ? undefined : aims[l.segment];
    const leg = seg && road?.legs[seg.index];
    const at = (position: number) => Math.round((leg![0] + (leg![1] - leg![0]) * Math.min(1, Math.max(0, position - seg!.start) / seg!.duration)) * 1000) / 1000;
    return {
      name: leg ? slopeName(road!.route, leg) : seg ? segmentName(seg, segments, ftp) : 'Extra time',
      zone: seg ? segmentZone(seg, ftp) : 1,
      start: l.start,
      end: l.end,
      target: average(streams.target, l),
      power: average(streams.power, l),
      cadence: average(streams.cadence, l),
      heart: average(streams.heart, l),
      ...(aim ? { aim } : {}),
      ...(leg ? { road: [at(l.place?.[0] ?? seg.start), at(l.place?.[1] ?? seg.end)] as [number, number] } : {}),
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

/** Goes up when Derny learns to read rides better, so that older ones are read again. 2: a pause isn't tired legs. */
export const READ = 2;

/** Everything that says something about the rider's fitness. */
function pulse(streams: Streams, laps: RideLap[], who: { ftp: number; maxHr: number }, pauses: Pause[]) {
  const { heart } = streams;
  const any = heart.some((h) => h);
  // An effort is a tempo-or-harder block of at least 30 s followed by something easier.
  const efforts = laps.filter((l, i) => l.zone >= 3 && l.end - l.start >= 30 && laps[i + 1] && (laps[i + 1]!.power ?? 0) < (l.power ?? 0) * 0.8);
  return {
    heart: round(meanOf(heart)),
    maxHeart: maxOf(heart),
    heartZones: any ? heartZoneSeconds(heart, who.maxHr) : null,
    drift: any ? drift(fillGaps(streams.power), heart) : null,
    recovery: any ? heartRateRecovery(heart, efforts.map((l) => l.end - 1)) : null,
    evidence: evidenceOf(streams, who.ftp, pauses),
    read: READ,
  };
}

/** Reads a ride again that an older version has read. */
export function reread(ride: Ride, recorded: Streams): Ride {
  const { streams, lost } = trusted(recorded, ride.pauses);
  const laps = ride.laps.map((l) => ({ ...l, heart: average(streams.heart, l) }));
  return { ...ride, laps, summary: { ...ride.summary, ...pulse(streams, laps, ride, ride.pauses), lost } };
}

/** Metres in every second: on a road as fast as it went there, everywhere else as fast as it would go on the flat. */
export function speedsOf(laps: Pick<RideLap, 'start' | 'end' | 'road'>[], watts: Stream, kg: number): number[] {
  const speeds = watts.map((w) => virtualSpeed(w ?? 0, kg));
  for (const l of laps) if (l.road && l.end > l.start) speeds.fill(((l.road[1] - l.road[0]) * 1000) / (l.end - l.start), l.start, l.end);
  return speeds;
}

export function summarize(streams: Streams, laps: RideLap[], who: { ftp: number; maxHr: number; weight: number }, pauses: Pause[] = []): RideSummary {
  const watts = fillGaps(streams.power);
  const seconds = watts.length;
  const np = normalizedPower(watts);
  const kj = workKj(watts);
  const powerZones = powerZoneSeconds(streams.power, who.ftp);
  const distance = speedsOf(laps, watts, who.weight).reduce((a, v) => a + v, 0);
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
    powerZones,
    peaks: bestEfforts(watts),
    onTarget: onTarget(watts, streams.target),
    cadenceHeld: cadenceHeld(laps, streams.cadence, streams.target),
    zone: rideZone(laps, powerZones),
    trace: resample(watts, TRACE_POINTS),
    ...pulse(streams, laps, who, pauses),
  };
}

/** What a finished test says about FTP, or null when it wasn't long enough. */
export function ftpFromTest(test: 'ramp' | '20min', summary: RideSummary): { ftp: number; basis: string } | null {
  if (test === 'ramp') {
    const best = summary.peaks[60];
    return best && summary.seconds > 300 ? { ftp: Math.round(best * 0.75), basis: `75% of ${best} W, your best minute` } : null;
  }
  const best = summary.peaks[1200];
  return best ? { ftp: Math.round(best * 0.95), basis: `95% of ${best} W, your best 20 min` } : null;
}

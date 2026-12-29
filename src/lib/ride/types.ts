import type { Evidence } from '../fitness/evidence';
import type { Course, Range, TestKind } from '../workout/types';
import type { Pause, Streams } from './engine';

export interface RideLap {
  name: string;
  zone: number; // 0 for free riding
  start: number;
  end: number;
  target: number | null;
  power: number | null;
  cadence: number | null;
  heart: number | null;
  /** The cadence that was asked for. */
  aim?: Range;
  /** The part of the road that was ridden, in km. */
  road?: [from: number, to: number];
}

export interface RideSummary {
  seconds: number;
  power: number; // average
  maxPower: number;
  np: number;
  intensity: number; // np / ftp
  load: number;
  kj: number;
  kcal: number;
  distance: number; // m, on the road or on a flat virtual one
  cadence: number | null;
  heart: number | null;
  maxHeart: number | null;
  powerZones: number[]; // seconds
  heartZones: number[] | null; // seconds
  peaks: Record<number, number>; // best average power by duration
  onTarget: number | null; // share of targeted seconds held, 0–1
  cadenceHeld?: number | null; // share of the seconds in which the cadence was in its range, 0–1
  drift: number | null; // %
  recovery: number | null; // bpm lost in the first minute after an effort
  zone: number;
  trace: number[]; // power, resampled for thumbnails
  /** What the ride says about the rider's fitness. Missing in rides from before version 1.6 until Derny has caught up. */
  evidence?: Evidence;
  /** The way in which Derny has read all this. Missing in rides from before version 1.9.1 until Derny has caught up. */
  read?: number;
  /** Seconds of heart rate that are left out because they can't be right. Missing in the same way before version 1.9. */
  lost?: number;
}

/** Everything about a ride except its second-by-second data. */
export interface Ride {
  id: string;
  startedAt: number;
  name: string;
  workoutId: string | null;
  workoutText: string | null;
  test?: TestKind;
  /** The road the workout follows. How much of it was ridden is in the laps. */
  course?: Course;
  ftp: number;
  maxHr: number;
  weight: number;
  demo: boolean;
  laps: RideLap[];
  pauses: Pause[];
  summary: RideSummary;
  effort?: number; // 1–10, how hard it felt
  note?: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface RideData {
  id: string;
  streams: Streams;
  /** Beat-to-beat intervals in ms, and how many of them fall into each second. */
  rr?: number[];
  rrCount?: number[];
}

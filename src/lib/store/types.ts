import type { Position, RaceId } from '../fitness/race';

export interface FtpEntry {
  date: string;
  ftp: number;
  /** Where it comes from. Without this the rider has typed it in. */
  by?: 'test' | 'rides';
  /** The ride that moved it, and what it was before. */
  ride?: string;
  from?: number;
  /** Typed in as a guess, or measured in a test somewhere else. */
  guess?: boolean;
  at?: number; // ms, missing in entries from before version 1.6
}

/** What race predictions need to know on top of the fitness, and the times the rider is after. */
export interface RaceSetup {
  id?: RaceId;
  position?: Position;
  /** Seconds for 10 km on foot and for 400 m in the water. */
  run10k?: number;
  swim400?: number;
  /** Length and climbing of the rider's own courses. */
  courses?: Partial<Record<RaceId, { km?: number; climb?: number }>>;
  /** Roads that Derny knows, by the race. Null if the rider's race is another one. */
  roads?: Partial<Record<RaceId, string | null>>;
  /** Finishing times to aim for, in seconds. */
  goals?: Partial<Record<RaceId, number | undefined>>;
  /** An FTP to aim for. */
  ftp?: number | undefined;
}

/** Numbers about the rider that training is based on. Synced. */
export interface Profile {
  ftp: number;
  weight: number;
  maxHr: number;
  restingHr: number;
  /** The cadence the rider is comfortable with, if they have said so. Otherwise their rides tell. */
  cadence?: number;
  /** False until the rider has confirmed the numbers above. */
  set: boolean;
  ftpHistory: FtpEntry[];
  /** False if the rider doesn't want their rides to adjust the FTP. */
  learn?: boolean;
  race?: RaceSetup;
  updatedAt: number;
}

/** How this device behaves. Not synced. */
export interface Prefs {
  sound: boolean;
  voice: boolean;
  autoPause: boolean;
  /** Turn the infield dark when the legs are too slow, and white when they are too fast. */
  cadenceLight: boolean;
  /** Point phones to the Android app, until it is waved off. */
  appHint: boolean;
  /** Suggest making a training plan, until it is waved off. */
  planHint: boolean;
  /** How many minutes the rider had when they last said so. */
  minutes: number | null;
  /** Which of Derny's workouts are open: roads or intervals. */
  shelf: 'routes' | 'intervals';
}

/** One day's body numbers. All optional. */
export interface BodyEntry {
  date: string; // YYYY-MM-DD
  weight?: number; // kg
  restingHr?: number; // bpm
  hrv?: number; // RMSSD in ms
  sleep?: number; // hours
  updatedAt: number;
  deleted?: boolean;
}

export interface Backup {
  app: 'derny';
  version: 1;
  exportedAt: string;
  profile: Profile;
  workouts: import('../workout/types').Workout[];
  body: BodyEntry[];
  plan?: import('../plan/types').Plan | null;
  activities?: import('../plan/types').Activity[];
  rides: { ride: import('../ride/types').Ride; data: import('../ride/types').RideData | null }[];
}

export const DEFAULT_PROFILE: Profile = { ftp: 200, weight: 75, maxHr: 190, restingHr: 60, set: false, ftpHistory: [], updatedAt: 0 };
export const DEFAULT_PREFS: Prefs = { sound: true, voice: false, autoPause: true, cadenceLight: true, minutes: null, appHint: true, planHint: true, shelf: 'routes' };

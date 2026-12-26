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
  ftpHistory: { date: string; ftp: number }[];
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
  lastWorkout: string | null;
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
export const DEFAULT_PREFS: Prefs = { sound: true, voice: false, autoPause: true, cadenceLight: true, lastWorkout: null, appHint: true, planHint: true };

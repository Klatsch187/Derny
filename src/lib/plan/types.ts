import type { TestKind } from '../workout/types';

export type Sport = 'bike' | 'run' | 'swim' | 'strength' | 'race';
export type GoalId = 'sprint' | 'olympic' | 'half' | 'ironman' | 'longride' | 'ftp' | 'fitness';
export type StyleId = 'steady' | 'polarized' | 'compact';
export type Phase = 'base' | 'build' | 'peak' | 'taper';

/** What a rider tells Derny before it makes a plan. */
export interface PlanInput {
  goal: GoalId;
  /** The day of the event, or the last day of a plan without one. */
  date: string;
  /** What the event is called. */
  event?: string;
  /** Length of a long ride event in km. */
  km?: number;
  /** Minutes free for training, Monday to Sunday. */
  days: number[];
  /** Hours trained per week lately, all sports together. */
  hours: number;
  /** Longest ride and run of the last month, in minutes. */
  longRide: number;
  longRun: number;
  /** Metres swum without a break. */
  swim: number;
  /** Whether this distance was done before. */
  before: 'never' | 'once' | 'often';
  running: 'yes' | 'easy' | 'no';
  strength: boolean;
  /** Seconds for 10 km on foot and for 400 m in the water, for pace targets. */
  run10k?: number;
  swim400?: number;
  /** False if the FTP is only a guess, so the plan starts with a test. */
  ftpKnown: boolean;
  /** Set when a running plan is adjusted, so that it goes on from where the rider has got to. */
  progress?: { walk: number | null; levels: Record<string, number> };
}

export type Role =
  | 'long-ride'
  | 'long-run'
  | 'bike-hard'
  | 'bike-hard-2'
  | 'bike-easy'
  | 'bike-easy-2'
  | 'bike-easy-3'
  | 'run-hard'
  | 'run-easy'
  | 'run-easy-2'
  | 'brick'
  | 'swim-1'
  | 'swim-2'
  | 'swim-3'
  | 'strength-1'
  | 'strength-2'
  | 'race';

/** One planned training. */
export interface Session {
  id: string;
  date: string;
  sport: Sport;
  role: Role;
  name: string;
  minutes: number;
  load: number;
  /** How hard it should feel, 1 to 10. */
  effort: number;
  /** The zone it is about, 1 to 6. */
  zone: number;
  /** Minutes of it that are easy. */
  easy: number;
  why: string;
  /** Rides: the workout, in Derny's workout language. */
  text?: string;
  test?: TestKind;
  /** Everything else: what to do, line by line. */
  steps?: string[];
  /** Which intervals these are and how far up their ladder, like `threshold:4`. */
  rung?: string;
  /** A ride that wasn't started from the plan but counts for this session. */
  rideId?: string;
  skipped?: boolean;
  /** Where the plan had it, after the rider moved it. */
  was?: string;
  /** What the plan had here, after the rider made it easier. */
  full?: Content;
}

/** What a training consists of. */
export type Content = Pick<Session, 'name' | 'minutes' | 'load' | 'effort' | 'zone' | 'easy' | 'why' | 'text' | 'test' | 'steps' | 'rung'>;

export interface PlanWeek {
  start: string; // Monday
  phase: Phase;
  /** Lighter on purpose. */
  rest: boolean;
  /** New runners walk in between: how far they have got with that, or null once they run through. */
  walk: number | null;
}

export interface Plan {
  id: string;
  input: PlanInput;
  style: StyleId;
  weeks: PlanWeek[];
  sessions: Session[];
  createdAt: number;
  updatedAt: number;
  /** The first day after the last adjustment. What was missed before that no longer matters. */
  from: string;
  /** The rider doesn't want to hear about missed trainings before this day. */
  quietUntil?: string;
  /** Ended by the rider. Kept so that other devices learn about it. */
  ended?: boolean;
}

/** A training that wasn't ridden with Derny: a swim, a run, strength, or a ride outside. */
export interface Activity {
  id: string;
  date: string;
  sport: Sport;
  name: string;
  minutes: number;
  effort: number;
  load: number;
  sessionId?: string;
  updatedAt: number;
  deleted?: boolean;
}

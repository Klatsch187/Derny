import type { Who } from '../route/pace';
import type { Course, TestKind } from '../workout/types';

export type Sport = 'bike' | 'run' | 'swim' | 'strength' | 'race';
export type GoalId = 'sprint' | 'olympic' | 'half' | 'ironman' | 'longride' | 'ftp' | 'fitness';
export type StyleId = 'steady' | 'polarized' | 'compact';
export type Phase = 'base' | 'build' | 'peak' | 'taper';

/** What a strength session trains. For riding, only the legs matter. */
export type Muscles = 'legs' | 'other';

/** The rider's own strength training, see strength.ts. */
export interface Strength {
  /** Sessions a week that tire the legs, and sessions for all other muscles. */
  legs: number;
  other: number;
  /** Minutes one of them takes. They come on top of the time in `days`. */
  minutes: number;
  /** Whether a ride, run or swim on the same day is fine. */
  sameDay: boolean;
  /** Monday to Sunday, if the days are always the same. Then these count, not the two numbers. */
  fixed?: (Muscles | null)[];
}

/** What a rider tells Derny before it makes a plan. */
export interface PlanInput {
  goal: GoalId;
  /** The day of the event, or the last day of a plan without one. */
  date: string;
  /** What the event is called. */
  event?: string;
  /** Length of a long ride event in km. */
  km?: number;
  /** Minutes free for riding, running and swimming, Monday to Sunday. */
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
  /** Before version 1.3 this was a yes or a no. */
  strength: Strength | boolean;
  /** Seconds for 10 km on foot and for 400 m in the water, for pace targets. */
  run10k?: number;
  swim400?: number;
  /** False if the FTP is only a guess, so the plan starts with a test. */
  ftpKnown: boolean;
  /** The road of the race, and the rider that its watts and times are worked out for. */
  course?: { route: string; who: Who };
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
  | `legs-${number}`
  | `upper-${number}`
  /** Before version 1.3. */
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
  /** Rides: the workout, in Derny's workout language, and the road it follows. */
  text?: string;
  course?: Course;
  test?: TestKind;
  /** Everything else: what to do, line by line. */
  steps?: string[];
  /** Which intervals these are and how far up their ladder, like `threshold:4`. */
  rung?: string;
  /** A ride that wasn't started from the plan but counts for this session. */
  rideId?: string;
  skipped?: boolean;
  /** Left out for something else in the same week, so it isn't missing. */
  instead?: boolean;
  /** Where the plan had it, after the rider moved it. */
  was?: string;
  /** What the plan had here, after the rider made it easier, shorter or longer. */
  full?: Content;
  /** What the plan had here, after Derny has adjusted it to how earlier ones went. */
  base?: Content;
}

/** What a training consists of. */
export type Content = Pick<Session, 'name' | 'minutes' | 'load' | 'effort' | 'zone' | 'easy' | 'why' | 'text' | 'course' | 'test' | 'steps' | 'rung'>;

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
  /** The rider has said that their race is none of those whose road Derny knows. */
  elsewhere?: boolean;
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
  /** Strength only. */
  muscles?: Muscles;
  sessionId?: string;
  updatedAt: number;
  deleted?: boolean;
}

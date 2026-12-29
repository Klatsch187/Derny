/** A power prescription. `from === to` for steady steps, different for ramps. */
export type Load =
  | { unit: 'ftp'; from: number; to: number } // percent of FTP
  | { unit: 'watt'; from: number; to: number }
  | { unit: 'free' };

export interface Range {
  from: number;
  to: number;
}

export interface Step {
  kind: 'step';
  duration: number; // seconds
  load: Load;
  cadence?: Range;
  note?: string;
}

export interface Repeat {
  kind: 'repeat';
  count: number;
  items: Node[];
}

export type Node = Step | Repeat;

export type Line =
  | { kind: 'blank' }
  | { kind: 'comment'; text: string }
  | { kind: 'seq'; items: Node[]; comment?: string };

/** The parsed form of a workout's text. One entry per line, so edits map back to the text. */
export interface Program {
  lines: Line[];
}

/** One step on the timeline, after repeats are unrolled. */
export interface Segment {
  index: number;
  start: number;
  end: number;
  duration: number;
  load: Load;
  cadence?: Range;
  note?: string;
  step: Step; // the program step this came from (shared between repetitions)
  line: number;
  rep?: number; // 1-based, innermost repeat
  reps?: number;
  set?: number; // 1-based, enclosing repeat
  sets?: number;
}

export type TestKind = 'ramp' | '20min';

/** The road that a workout follows. */
export interface Course {
  route: string;
  /** For every step of the timeline the part of the road, in km. Null for steps beside it, like the warm-up. */
  legs: ([from: number, to: number] | null)[];
  /** The steps last as long as they say, however hard they are ridden. Otherwise each ends where its part of the road does. */
  timed?: boolean;
}

export interface Workout {
  id: string;
  name: string;
  description: string;
  text: string;
  builtin?: boolean;
  test?: TestKind;
  course?: Course;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

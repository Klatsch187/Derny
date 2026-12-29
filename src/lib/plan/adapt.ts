import type { Ride } from '../ride/types';
import { expand, parseProgram } from '../workout/parse';
import { segmentZone, targetWatts } from '../workout/plan';
import type { Course, Segment } from '../workout/types';
import { hardRide, type Family } from './bike';
import { goalOf } from './goals';
import { hardRun } from './land';
import type { Content, Plan, PlanInput, Session } from './types';

/**
 * Adjusts the hard trainings that are still to come to how the last ones went.
 *
 * Every kind of intervals has a ladder, and the plan climbs it one rung at a time. Whether that is too fast or too
 * slow shows in the rides: what was too hard, left out or cut short by something else comes again before it gets longer,
 * what couldn't be finished goes one rung down, and what was much too easy lets the rider skip one. In a study with 30 runners, those whose plan was
 * adjusted twice a week to how they were doing got 6.2% faster over 10 km, the others with a fixed plan 2.9%
 * (Nuuttila and others, 2022).
 *
 * The watts are another matter: they follow the FTP, which learns from the same rides. So that nothing is counted
 * twice, a ride that has moved the FTP moves the ladder by less.
 */

/** `less`: the rider took something easier or shorter in its place. `short`: something came up before the end. */
export type Outcome = 'failed' | 'hard' | 'right' | 'easy' | 'missed' | 'less' | 'short';

/** How a finished training went. */
export interface Went {
  outcome: Outcome;
  /** Rungs the later ones move by, compared with the plan. */
  shift: number;
}

export interface Report {
  /** Done as a share of what was planned: work in the hard parts, or time. */
  share: number;
  /** The same for as much of it as there was. Less than 1 if the watts were turned down. */
  held?: number;
  /** How hard it felt, 1 to 10, if the rider has said so. */
  effort?: number;
  /** Seconds in which the legs couldn't follow the trainer. */
  gaveWay: number;
  /** Which way this ride has moved the FTP. */
  ftp: number;
}

/** The share of the work from which on a training counts as finished, and as done in full. */
const FINISHED = 0.88;
const FULL = 0.96;

export function judgeSession(planned: number, r: Report): Went {
  const more = r.effort === undefined ? 0 : r.effort - planned;
  const gave = r.gaveWay >= 20;
  // As far as it went, it went as it should, with all the watts and no harder than the whole of it: it wasn't the legs.
  const short = r.share < FINISHED && (r.held ?? 1) >= FULL && !gave && r.effort !== undefined && more <= 0;
  if (short) return { outcome: 'short', shift: -1 };
  if (r.share < FINISHED || gave || more >= 3) return { outcome: 'failed', shift: r.ftp < 0 ? -1 : -2 };
  // Whoever turned the watts down a little found it too hard, whatever they say afterwards.
  if (more >= 2 || r.effort === 10 || r.share < FULL) return { outcome: 'hard', shift: -1 };
  if (more <= -2 && r.share >= 0.97) return { outcome: 'easy', shift: r.ftp > 0 ? 0 : 1 };
  return { outcome: 'right', shift: 0 };
}

/**
 * The same on a road. There a part takes longer with fewer watts, so that the work comes out the same however hard it
 * was ridden. What counts is how much of the road was ridden, and with which share of the watts.
 */
function roadDone(ride: Pick<Ride, 'ftp' | 'laps'>, course: Course, steps: Segment[]): Required<Pick<Report, 'share' | 'held'>> {
  let all = 0;
  let sofar = 0;
  let done = 0;
  steps.forEach((g, i) => {
    const leg = course.legs[i];
    if (!leg || segmentZone(g, ride.ftp) < 3) return;
    const watts = targetWatts(g.load, 0.5, ride.ftp) ?? 0;
    const work = watts * g.duration;
    all += work;
    for (const l of ride.laps) {
      if (!l.road || l.road[0] < leg[0] - 0.002 || l.road[1] > leg[1] + 0.002) continue;
      const part = (work * (l.road[1] - l.road[0])) / (leg[1] - leg[0]);
      sofar += part;
      done += part * Math.min(1.05, (l.power ?? 0) / Math.max(1, watts));
    }
  });
  return { share: all ? done / all : 1, held: sofar ? done / sofar : 1 };
}

/** How much of the work in the hard parts was done. Going over the target doesn't make up for what is missing. */
export function workDone(ride: Pick<Ride, 'ftp' | 'laps' | 'course'>, text: string): Required<Pick<Report, 'share' | 'held'>> {
  const steps = expand(parseProgram(text));
  if (ride.course && !ride.course.timed && ride.course.legs.length === steps.length) return roadDone(ride, ride.course, steps);
  const hard = steps.filter((g) => segmentZone(g, ride.ftp) >= 3);
  /** The work that the plan has for the first seconds of the hard parts. */
  const asked = (seconds: number) =>
    hard.reduce((a, g) => {
      const t = Math.min(seconds, g.duration);
      seconds -= t;
      return a + ((targetWatts(g.load, 0, ride.ftp) ?? 0) + (targetWatts(g.load, 1, ride.ftp) ?? 0)) * 0.5 * t;
    }, 0);
  const all = asked(Infinity);
  const laps = ride.laps.filter((l) => l.zone >= 3);
  const done = laps.reduce((a, l) => a + Math.min(l.power ?? 0, 1.05 * (l.target ?? Infinity)) * (l.end - l.start), 0);
  const sofar = asked(laps.reduce((a, l) => a + l.end - l.start, 0));
  return { share: all ? done / all : 1, held: sofar ? done / sofar : 1 };
}

export const rungOf = (s: Pick<Session, 'rung'>): [family: string, level: number] | null => {
  if (!s.rung) return null;
  const [family, level] = s.rung.split(':') as [string, string];
  return [family, Number(level)];
};

const CONTENT = ['name', 'minutes', 'load', 'effort', 'zone', 'easy', 'why', 'text', 'course', 'test', 'steps', 'rung'] as const satisfies (keyof Content)[];

export const contentOf = (s: Session): Content => Object.fromEntries(CONTENT.flatMap((k) => (s[k] === undefined ? [] : [[k, s[k]]]))) as unknown as Content;

/** The same training with other content. Everything that belongs to its place in the plan stays. */
export function withContent(s: Session, c: Content): Session {
  const rest = { ...s };
  for (const k of CONTENT) delete (rest as Partial<Session>)[k];
  return { ...rest, ...c };
}

/** What a training says about its ladder. An easier or a shorter one in its place has left the rung out. */
function told(s: Session, went: (s: Session) => Went | null): Went | null {
  const w = went(s);
  return w && !s.rung ? (s.full?.rung ? { outcome: 'less', shift: -1 } : null) : w;
}

/** The highest rung that makes sense. Above it the time of the day sets the limit anyway. */
const TOP = 12;

function rebuilt(family: string, level: number, input: PlanInput, most: number): Content {
  const rung = `${family}:${level}`;
  if (family.startsWith('run-')) return { ...hardRun(input, most, level, family.slice(4) as 'threshold'), rung };
  return { ...hardRide({ family: family as Family, level, most, goal: goalOf(input) }), rung };
}

/**
 * The plan with its open hard trainings on the rung where the rider has got to. `went` tells how a training of the
 * plan went, or null if it is still open or wasn't judged. Returns the same plan if nothing changes.
 */
export function adapted(p: Plan, today: string, went: (s: Session) => Went | null, open: (s: Session) => boolean): Plan {
  const moved = new Map<string, number>();
  let changed = false;
  const sessions = p.sessions.map((s) => {
    const rung = rungOf(s.base ?? s.full ?? s);
    if (!rung) return s;
    const [family, level] = rung;
    // What was done before the last adjustment is part of the plan already.
    const w = s.date >= p.from ? told(s, went) : null;
    if (w) {
      moved.set(family, (moved.get(family) ?? 0) + w.shift);
      return s;
    }
    // Trainings that the rider has changed stay as they are.
    if (s.date < today || s.full || !open(s)) return s;
    const want = Math.min(Math.max(level, TOP), Math.max(0, level + (moved.get(family) ?? 0)));
    if (rungOf(s)![1] === want) return s;
    changed = true;
    const { base = contentOf(s), ...rest } = s;
    if (want === level) return withContent(rest, base);
    // A longer one may take ten minutes more, if the day has them.
    const most = want > level ? Math.max(base.minutes, Math.min(base.minutes + 10, p.input.days[weekdayOf(s.date)] ?? base.minutes)) : base.minutes;
    return { ...withContent(rest, rebuilt(family, want, p.input, most)), base };
  });
  return changed ? { ...p, sessions, updatedAt: Date.now() } : p;
}

const weekdayOf = (key: string) => {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
};

/** Why a training isn't what the plan had there at first, or null if it is. */
export function reasonFor(p: Plan, s: Session, went: (s: Session) => Went | null): { up: boolean; was: string; after: Session; outcome: Outcome } | null {
  const [first, now] = [s.base && rungOf(s.base), rungOf(s)];
  if (!s.base || !first || !now || first[1] === now[1]) return null;
  const up = now[1] > first[1];
  for (const x of p.sessions.filter((x) => x.date <= s.date && x.date >= p.from && (x.rung ?? x.full?.rung)?.startsWith(`${now[0]}:`)).reverse()) {
    const w = told(x, went);
    if (w && (up ? w.shift > 0 : w.shift < 0)) return { up, was: s.base.name, after: x, outcome: w.outcome };
  }
  return null;
}

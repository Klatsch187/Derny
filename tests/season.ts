import { addDays } from '../src/lib/metrics/form';
import { option } from '../src/lib/plan/advise';
import type { Activity, Plan, PlanInput, Session } from '../src/lib/plan/types';
import { summarize, summarizeLaps } from '../src/lib/ride/summary';
import type { Ride, RideData } from '../src/lib/ride/types';
import { DEFAULT_PROFILE, type Backup } from '../src/lib/store/types';
import { expand, parseProgram } from '../src/lib/workout/parse';
import { random, rideOf, type Body } from './unit/riders';

/** A backup of somebody who has followed a plan for some weeks, for the tests in the browser. */

export const INPUT: PlanInput = { goal: 'olympic', date: '2027-04-17', days: [60, 75, 60, 75, 60, 180, 90], hours: 5, longRide: 90, longRun: 45, swim: 800, before: 'once', running: 'yes', strength: { legs: 0, other: 0, minutes: 60, sameDay: true }, ftpKnown: true };

const at = (day: string, hour = 17) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).getTime();

export function ridden(id: string, day: string, name: string, text: string, ftp: number, body: Body, shift = 0, extra: Partial<Ride> = {}): { ride: Ride; data: RideData } {
  const streams = rideOf(text, ftp, body, shift, random(id.length * 31 + day.charCodeAt(9) + day.charCodeAt(8) * 7));
  const segments = expand(parseProgram(text));
  const who = { ftp, maxHr: 186, weight: 74 };
  const laps = summarizeLaps(segments.map((g, segment) => ({ start: g.start, end: g.end, segment })), segments, streams, ftp);
  const ride: Ride = { id, startedAt: at(day), name, workoutId: null, workoutText: text, ...who, demo: false, laps, pauses: [], summary: summarize(streams, laps, who), updatedAt: at(day, 19), ...extra };
  return { ride, data: { id, streams } };
}

/** Everything from the start of the plan up to the last hard ride, which isn't rated yet. */
export function backup(today: string, weeks: number, body: Body): { file: Backup; last: { ride: Ride; session: Session } } {
  const start = addDays(today, -7 * weeks);
  const o = option(INPUT, 'steady', start);
  const plan: Plan = { id: 'p', input: INPUT, style: 'steady', weeks: o.outline.weeks.map(({ start, phase, rest, walk }) => ({ start, phase, rest, walk })), sessions: o.sessions.map((s, i) => ({ ...s, id: `s${i}` })), createdAt: at(start, 8), updatedAt: at(start, 8), from: o.outline.start };
  const past = plan.sessions.filter((s) => s.date < today);
  const hard = past.findLast((s) => s.rung && s.sport === 'bike')!;
  const rides: Backup['rides'] = [];
  const activities: Activity[] = [];
  for (const s of past) {
    if (s.date > hard.date) continue;
    if (s.sport === 'bike') rides.push(ridden(`r${s.id}`, s.date, s.name, s.text!, 210, body, 0, { workoutId: `plan:${s.id}`, ...(s === hard ? {} : { effort: s.effort }) }));
    else activities.push({ id: `a${s.id}`, date: s.date, sport: s.sport, name: s.name, minutes: s.minutes, effort: s.effort, load: s.load, sessionId: s.id, updatedAt: at(s.date, 19) });
  }
  // The first ones come from an older version, which didn't write down what a ride says about the fitness.
  for (const r of rides.slice(0, 3)) (delete r.ride.summary.evidence, delete r.ride.summary.read);
  const profile = { ...DEFAULT_PROFILE, ftp: 210, weight: 74, maxHr: 186, restingHr: 54, set: true, ftpHistory: [{ date: start, ftp: 210, at: at(start, 7) }], updatedAt: at(start, 7) };
  return { file: { app: 'derny', version: 1, exportedAt: new Date(at(today, 8)).toISOString(), profile, workouts: [], body: [], plan, activities, rides }, last: { ride: rides.at(-1)!.ride, session: hard } };
}

import type { GoalId } from '../plan/types';
import { routeOf, type Route } from './road';

/** Races whose road Derny knows, with their day. */
export interface Event {
  goal: GoalId;
  name: string;
  /** What to call it where there is little room. */
  short: string;
  date: string;
  route: string;
  laps: number;
}

export const EVENTS: Event[] = [{ goal: 'ironman', name: 'Ironman Switzerland Thun', short: 'Thun 2027', date: '2027-07-04', route: 'thun', laps: 2 }];

export const roadOfEvent = (e: Event): Route => routeOf(e.route)!;
/** The race that a road belongs to. */
export const eventOn = (route: string | undefined) => EVENTS.find((e) => e.route === route);
/** The next race for a goal. */
export const nextEvent = (goal: GoalId, today: string) => EVENTS.filter((e) => e.goal === goal && e.date > today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];

import { addDays, weekStart } from '../metrics/form';
import { fill, firstDay, outline, type Outline } from './build';
import { goalOf, isTriathlon, type Goal } from './goals';
import { anyStrength, openDays, strengthOf } from './strength';
import type { GoalId, PlanInput, Session, StyleId } from './types';

/** Which plan suits the rider, whether the goal fits their time, and what would help if it doesn't. */

export type Fit = 'good' | 'tight' | 'short';

/** What holds a plan back: too little time in the week, or too few weeks. */
interface Limit {
  what: 'hours' | 'ride' | 'run';
  fit: Fit;
  /** The week has no room for more, however long the plan is. */
  week: boolean;
}

const rate = (x: number, good: number, tight: number): Fit => (x >= good ? 'good' : x >= tight ? 'tight' : 'short');
const WORST: Fit[] = ['good', 'tight', 'short'];
const worst = (list: Fit[]) => WORST[Math.max(0, ...list.map((f) => WORST.indexOf(f)))]!;

function limits(input: PlanInput, o: Outline): Limit[] {
  const { goal, room } = o;
  const out: Limit[] = [{ what: 'hours', fit: rate(o.most / 60, goal.hours.good * 0.93, goal.hours.tight * 0.95), week: room.week / 60 < goal.hours.good * 0.93 }];
  if (goal.event) {
    const { bike, run } = goal.needs;
    out.push({ what: 'ride', fit: rate(o.ride, bike[1], bike[0]), week: room.ride < bike[1] });
    if (isTriathlon(goal) && input.running !== 'no') out.push({ what: 'run', fit: rate(o.run, run[1], run[0]), week: room.run < run[1] });
  }
  return out;
}

/** 95 → "1 h 35", 240 → "4 h", 45 → "45 min" */
export const spell = (m: number) => {
  const x = Math.round(m);
  if (x < 60) return `${x} min`;
  return x % 60 ? `${Math.floor(x / 60)} h ${x % 60}` : `${x / 60} h`;
};
const about = (m: number) => spell(Math.round(m / 15) * 15);
const A: Record<GoalId, string> = { sprint: 'A sprint triathlon', olympic: 'An Olympic triathlon', half: 'A half Ironman', ironman: 'An Ironman', longride: 'This ride', ftp: 'A higher FTP', fitness: 'Getting fit' };
export const withArticle = (g: GoalId) => A[g];

/** Strength training keeps some days for itself, on which there would be time for riding. */
const ownDays = (i: PlanInput) => {
  const s = strengthOf(i);
  return anyStrength(s) && !s.sameDay;
};

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const inWords = (words: string[]) => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** What comes right after a leg day although it shouldn't: something hard, or a long session. */
function clash(o: Outline): 'hard' | 'ride' | 'run' | null {
  const after = o.slots.filter((s) => s.sport !== 'swim' && o.slots.some((l) => l.kind === 'legs' && (l.day + 1) % 7 === s.day));
  return after.some((s) => s.kind === 'hard') ? 'hard' : after.some((s) => s.role === 'long-ride') ? 'ride' : after.some((s) => s.role === 'long-run') ? 'run' : null;
}

/** How the leg days fit into the week, and what would help if they don't. */
function strengthReason(input: PlanInput, style: StyleId, today: string, o: Outline): string | null {
  const gym = strengthOf(input);
  if (!gym.legs) return null;
  const what = clash(o);
  const many = gym.legs > 1;
  if (!what) return many ? 'After each leg day there is an easy day, a swim or a day off.' : 'After your leg day there is an easy day, a swim or a day off.';
  const problem = `${what === 'hard' ? 'Something hard' : what === 'ride' ? 'The long ride' : 'The long run'} comes right after a leg day, because your week leaves no better place.`;
  const better = (patch: Partial<typeof gym>) => outline({ ...input, strength: { ...gym, ...patch } }, style, today);
  if (gym.fixed) {
    const { fixed: _, ...loose } = gym;
    const free = outline({ ...input, strength: loose }, style, today);
    const days = free.slots.filter((s) => s.kind === 'legs').map((s) => s.day);
    if (!clash(free) && days.length) return `${problem} ${inWords(days.sort((a, b) => a - b).map((d) => DAYS[d]!))} would suit your legs better.`;
  }
  if (!gym.sameDay && !clash(better({ sameDay: true }))) return `${problem} That would go away if a ride on the same day were fine.`;
  if (gym.legs > 2 && !gym.fixed && !clash(better({ legs: 2 }))) return `${problem} With two leg days a week it would work out.`;
  return problem;
}

export interface Verdict {
  fit: Fit;
  headline: string;
  reasons: string[];
  /** A smaller goal that fits well. */
  instead?: GoalId;
  /** The first day on which the goal would fit better, if only the time until the event is short. */
  later?: { date: string; fit: Fit };
}

export function judge(input: PlanInput, style: StyleId, today: string, o = outline(input, style, today)): Verdict {
  const { goal } = o;
  const all = limits(input, o);
  const noRun = isTriathlon(goal) && input.running === 'no';
  const fit = noRun ? 'short' : worst(all.map((l) => l.fit));
  const weeks = o.weeks.length;
  const reasons: string[] = [];
  if (noRun) reasons.push('Without running you can’t prepare for the last part of a triathlon. Until your legs are ready, this plan keeps you fit on the bike and in the water.');
  for (const l of all) {
    if (l.fit === 'good') continue;
    if (l.what === 'hours') {
      reasons.push(
        l.week
          ? `${A[goal.id]} usually takes ${goal.hours.good} hours or more ${goal.event ? 'in the big weeks' : 'a week'}. Your week has room for ${about(o.most)}${ownDays(input) ? ', because strength training has days of its own' : ''}.`
          : `From ${input.hours ? `${input.hours} hours a week` : 'where you are'} now, the plan can safely get to ${about(o.most)} by then. ${goal.hours.good} hours or more would be better.`,
      );
    } else if (l.what === 'ride') {
      const need = spell(goal.needs.bike[1]);
      reasons.push(l.week ? `Your long rides end at ${spell(o.ride)}, because no day has room for more. ${need} or longer would be better.` : `Your long ride can grow to ${spell(o.ride)} by then. ${need} or longer would be better.`);
    } else {
      const need = spell(goal.needs.run[1]);
      reasons.push(l.week ? `Your long runs end at ${spell(o.run)}, because the day for them has no more room. ${need} or longer would be better.` : `Your long run can grow to ${spell(o.run)} by then, a tenth at a time to spare your legs. ${need} or longer would be better.`);
    }
  }
  if (!reasons.length) {
    reasons.push(goal.event ? `${weeks} ${weeks === 1 ? 'week is' : 'weeks are'} enough to build up from where you are, and your week has room for the long sessions.` : `Your week has room for it, and ${weeks} weeks are enough to see a difference.`);
  }

  const strong = strengthReason(input, style, today, o);
  if (strong) reasons.push(strong);

  const v: Verdict = {
    fit,
    headline: fit === 'good' ? 'This fits.' : fit === 'tight' ? 'Possible, but tight.' : noRun ? 'Not without running.' : goal.event ? 'Too much for the time you have.' : 'Very little time for this.',
    reasons,
  };
  if (fit !== 'good' && !noRun && goal.event) {
    const order: GoalId[] = ['ironman', 'half', 'olympic', 'sprint'];
    const at = order.indexOf(goal.id);
    if (at >= 0) v.instead = order.slice(at + 1).find((g) => worst(limits({ ...input, goal: g }, outline({ ...input, goal: g }, style, today)).map((l) => l.fit)) === 'good');
    if (!all.some((l) => l.fit !== 'good' && l.week)) {
      const wanted: Fit = fit === 'short' ? 'tight' : 'good';
      for (let k = 1; k <= 60; k++) {
        const date = addDays(input.date, 7 * k);
        const next = { ...input, date };
        const f = worst(limits(next, outline(next, style, today)).map((l) => l.fit));
        if (WORST.indexOf(f) <= WORST.indexOf(wanted)) {
          v.later = { date, fit: f };
          break;
        }
      }
    }
  }
  return v;
}

/** The style that suits the rider best, and why. */
export function recommend(input: PlanInput): { style: StyleId; because: string } {
  const goal = goalOf(input);
  const hours = Math.min(goal.hours.most, openDays(input).reduce((a, b) => a + b, 0) / 60);
  const little = goal.id === 'fitness' ? 0 : isTriathlon(goal) ? goal.hours.good * 0.8 : 5;
  if (hours < little) return { style: 'compact', because: `You have ${about(hours * 60)} a week. With so little time, intervals bring more than easy hours.` };
  if (input.before === 'often' && input.hours >= Math.max(6, goal.hours.good * 0.6) && goal.id !== 'fitness') return { style: 'polarized', because: 'You already train a lot. In studies, trained athletes gained a little more by keeping easy days easy and hard days hard.' };
  return { style: 'steady', because: 'In studies, hobby athletes gained a little more from a broad mix with some tempo in it, and it is kinder to your legs than many intervals.' };
}

export interface Facts {
  /** Minutes in the first full week and in the biggest one. */
  from: number;
  to: number;
  /** Trainings, and hard ones, in a normal week. */
  sessions: number;
  hard: number;
  /** Share of the time that is easy, 0 to 1. */
  easy: number;
  ride: number;
  run: number;
  /** Training load per week in the biggest week. */
  load: number;
}

export const isHard = (s: Pick<Session, 'role' | 'effort'>) => s.role.includes('hard') && s.effort >= 6;

export function facts(o: Outline, everything: Omit<Session, 'id'>[]): Facts {
  // Strength training is the same in every plan, and comes on top.
  const sessions = everything.filter((s) => s.sport !== 'strength');
  const weeks = o.weeks.filter((w) => w.kind === 'load').map((w) => sessions.filter((s) => s.date >= w.start && s.date < addDays(w.start, 7)));
  const full = o.start === o.weeks[0]!.start ? weeks : weeks.slice(1);
  const list = full.length ? full : weeks;
  const sum = (w: Omit<Session, 'id'>[], f: (s: Omit<Session, 'id'>) => number) => w.reduce((a, s) => a + f(s), 0);
  const all = sessions.filter((s) => s.sport !== 'race');
  const mid = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : 0);
  return {
    from: list.length ? sum(list[0]!, (s) => s.minutes) : 0,
    to: Math.max(0, ...list.map((w) => sum(w, (s) => s.minutes))),
    sessions: mid(list.map((w) => w.length)),
    hard: mid(list.map((w) => w.filter(isHard).length)),
    easy: sum(all, (s) => s.easy) / Math.max(1, sum(all, (s) => s.minutes)),
    ride: Math.max(0, ...sessions.filter((s) => s.role === 'long-ride').map((s) => s.minutes)),
    run: Math.max(0, ...sessions.filter((s) => s.role === 'long-run').map((s) => s.minutes)),
    load: Math.max(0, ...list.map((w) => sum(w, (s) => s.load))),
  };
}

export interface Option {
  style: StyleId;
  outline: Outline;
  sessions: Omit<Session, 'id'>[];
  facts: Facts;
}

export function option(input: PlanInput, style: StyleId, today: string): Option {
  const o = outline(input, style, today);
  const sessions = fill(input, style, o);
  return { style, outline: o, sessions, facts: facts(o, sessions) };
}

/** Weeks a goal usually takes. */
export const USUAL: Record<GoalId, number> = { sprint: 12, olympic: 16, half: 20, ironman: 28, longride: 16, ftp: 8, fitness: 12 };

/** The Monday a plan made today would start with. */
export const firstMonday = (today: string) => weekStart(firstDay(today, addDays(today, 60)));

/** The last day of a plan with this many weeks. */
export const lastDay = (weeks: number, today: string) => addDays(firstMonday(today), 7 * weeks - 1);

/** A day to start from: the Sunday after as many weeks as the goal usually takes. */
export const suggestDate = (goal: Goal, today: string) => lastDay(USUAL[goal.id] + (goal.event ? 1 : 0), today);

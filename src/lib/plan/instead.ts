import { addDays, weekStart } from '../metrics/form';
import { contentOf, withContent } from './adapt';
import { isHard } from './advise';
import { easyRide } from './bike';
import { weekday } from './build';
import { fitted, intensityLeft } from './fit';
import { goalOf } from './goals';
import { easyRun, swim } from './land';
import { isLegs, strengthOf } from './strength';
import type { Content, Plan, Session, Sport } from './types';
import { dayAfterLegs, nextDay, perDay, twoDaysAfterLegs, withLegs } from './week';

/**
 * What to do instead when a training falls out: another day, other changes in the same week, or less of it.
 *
 * Every way is priced by the rules that plans are made by: hard days apart, fresh legs for the long ones, a day off.
 * On top comes what is lost. Hard and long trainings are worth the most, because fitness lasts for weeks with half the
 * time, as long as the intensity stays (Spiering and others, 2021). If nothing is better than leaving it out, it says so.
 */

export type Kind = 'long' | 'hard' | 'easy' | 'legs' | 'upper' | 'test' | 'race';

/** A training as the body remembers it. */
export interface Item {
  sport: Sport;
  kind: Kind;
  minutes: number;
}

export function kindOf(s: Pick<Session, 'sport' | 'role' | 'effort' | 'test'>): Kind {
  if (s.sport === 'race') return 'race';
  if (s.sport === 'strength') return isLegs(s) ? 'legs' : 'upper';
  if (s.test) return 'test';
  return isHard(s) ? 'hard' : s.role.startsWith('long') ? 'long' : 'easy';
}

/** Hard, long or for the legs: what the day before and the day after should be easy for. */
export const demanding = (x: { kind: Kind }) => x.kind !== 'easy' && x.kind !== 'upper';

export interface Change {
  /** Null for a training that is new. */
  before: Session | null;
  /** Null for one that is left out. */
  after: Session | null;
}

export interface Instead {
  kind: 'move' | 'week' | 'spread' | 'short';
  changes: Change[];
  /** The sessions of the whole plan with these changes. */
  sessions: Session[];
  /** Minutes and load of the week with these changes. */
  minutes: number;
  load: number;
  cost: number;
}

export interface Around {
  today: string;
  /** Too late for anything today. */
  late?: boolean;
  /** Trainings of the plan that are still to come. */
  open: (s: Session) => boolean;
  /** What was done on a day, planned or not. */
  done: (day: string) => Item[];
  id: () => string;
}

/** What a training is worth in its week, on the scale of the prices for days that don't go together. */
const worth = (s: Session) => ({ long: 9, hard: s.role === 'bike-hard-2' ? 6 : 8, legs: 6, test: 5, easy: s.sport === 'swim' ? 3 : 2.5, upper: 1.5, race: 99 })[kindOf(s)];

/** Every change is one more thing to keep in mind, a little more or less on the same day hardly one. */
const CHANGE = 0.8;
const LENGTH = 0.4;
/** The week after has its own trainings. */
const NEXT_WEEK = 2.5;
/** What a change may cost at most, as a share of what the training is worth. Above that, leaving it out is as good. */
const WORTHWHILE = 0.92;
/** The same for something that nobody has asked for. It has to go well with the days around. */
const GOOD = 0.7;
/** What the run right after a long ride is worth. */
const BRICK = 1;

/** A ramp test has only a few hard minutes, so the day after it is less of a problem than after intervals. */
const SHORT_TEST = 0.4;

/** How well the trainings of some days in a row go together. Lower is better. */
function price(days: string[], items: Item[][]): number {
  let sum = 0;
  const endurance = items.map((l) => l.filter((x) => x.sport !== 'strength').map((x) => ({ sport: x.sport === 'race' ? ('bike' as const) : x.sport, kind: x.kind === 'test' ? ('hard' as const) : x.kind === 'race' ? ('long' as const) : (x.kind as 'hard' | 'long' | 'easy'), after: x.kind === 'test' ? SHORT_TEST : 1 })));
  const legs = items.map((l) => l.some((x) => x.kind === 'legs'));
  items.forEach((list, d) => {
    const today = endurance[d]!;
    const next = endurance[d + 1] ?? [];
    for (let i = 0; i < today.length; i++) {
      for (let k = i + 1; k < today.length; k++) {
        const [a, b] = [today[i]!, today[k]!];
        sum += 0.8 + (a.sport === b.sport ? 9 : 0) + (a.kind !== 'easy' && b.kind !== 'easy' ? 7 : a.kind === 'long' || b.kind === 'long' ? 1.2 : 0);
      }
      for (const y of next) {
        const x = today[i]!;
        // A plan may have to live with two hard rides in a row. Nobody has to put them there by hand.
        const twice = x.after === 1 && x.kind === 'hard' && y.kind === 'hard' && x.sport === y.sport ? 2 : 1;
        sum += nextDay(x, y) * x.after * twice;
      }
    }
    if (legs[d]) {
      for (const x of today) sum += withLegs(x);
      for (const x of next) sum += dayAfterLegs(x);
      for (const x of endurance[d + 2] ?? []) sum += twoDaysAfterLegs(x);
      sum += (legs[d + 1] ? 10 : 0) + (legs[d + 2] ? 1.2 : 0);
    }
    // Before a test and before the day itself the legs have to be fresh.
    if (list.some((x) => x.kind === 'test')) sum += ((items[d - 1] ?? []).some(demanding) ? 4 : 0) + (legs[d - 2] ? 3 : 0);
    if (list.some((x) => x.kind === 'race')) [30, 20, 8, 4].forEach((c, n) => (sum += (items[d - 1 - n] ?? []).some(demanding) ? c : 0));
  });
  // Three demanding days in a row are one too many.
  const tough = items.map((l) => l.some(demanding));
  for (let d = 2; d < days.length; d++) if (tough[d] && tough[d - 1] && tough[d - 2]) sum += 2.5;
  // A day off in every week.
  for (let d = 0; d + 6 < days.length; d++) {
    if (weekday(days[d]!) !== 0) continue;
    const week = items.slice(d, d + 7);
    if (week.every((l) => l.some((x) => x.kind !== 'upper'))) sum += week.some((l) => l.some((x) => x.kind === 'legs')) ? 80 : 20;
  }
  return sum;
}

const five = (x: number) => Math.round(x / 5) * 5;

/** The same training with other content, which remembers what the plan had there. */
const changed = (s: Session, c: Content): Session => ({ ...withContent(s, c), full: s.full ?? contentOf(s) });
const moved = (s: Session, date: string): Session => {
  const { was = s.date, skipped: _, instead: __, ...rest } = s;
  return { ...rest, date, ...(was === date ? {} : { was }) };
};

const span = (from: string, to: string) => {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
};

/** The days around a training, what was done on them, and what else is still to come. */
function around(p: Plan, s: Session, a: Around) {
  const week = weekStart(s.date < a.today ? a.today : s.date);
  const frame = span(addDays(week, -2), addDays(week, 16));
  const at = new Map(frame.map((d, i) => [d, i]));
  const past = frame.map((d) => (d <= a.today ? a.done(d) : []));
  const others = p.sessions.filter((x) => x.id !== s.id && at.has(x.date) && x.date >= a.today && !x.skipped && a.open(x));
  const item = (x: Session): Item => ({ sport: x.sport, kind: kindOf(x), minutes: x.minutes });
  /** What the days cost with these trainings still to come. */
  const cost = (list: Session[]) => {
    const items = past.map((l) => [...l]);
    for (const x of list) items[at.get(x.date)!]?.push(item(x));
    return price(frame, items);
  };
  return { week, at, past, others, item, cost };
}

/** Whether a training that was left out goes together with the days around, if it is done today. */
export function goodToday(p: Plan, s: Session, a: Around): boolean {
  const { others, cost } = around(p, s, a);
  return cost([...others, moved(s, a.today)]) - cost(others) + CHANGE < worth(s) * GOOD;
}

const isBrick = (x: Pick<Session, 'role'>) => x.role === 'brick';

/** The run right after a long ride, which goes where the ride goes. */
export const brickOf = (s: Session, list: Session[]) => (s.sport === 'bike' && s.role.startsWith('long') ? list.find((x) => isBrick(x) && x.date === s.date) : undefined);

const bother = (changes: Change[]) => changes.reduce((n, { before, after }) => n + (before && isBrick(before) ? 0 : before && before.date === after?.date ? LENGTH : CHANGE), 0);

/** The ways out for a training that falls out, the best first. Empty if there is nothing better than leaving it out. */
export function instead(p: Plan, s: Session, a: Around): Instead[] {
  // A run off the bike makes no sense without the ride.
  if (isBrick(s)) return [];
  const { input } = p;
  const gym = strengthOf(input);
  const goal = goalOf(input);
  const { week, at, past, others, item, cost } = around(p, s, a);
  const last = addDays(p.weeks.at(-1)!.start, 6);
  const end = [addDays(week, 6), last].sort()[0]!;
  const first = [week, a.late ? addDays(a.today, 1) : a.today].sort()[1]!;
  const race = p.sessions.find((x) => x.sport === 'race');
  const possible = (d: string) => d !== s.date && d !== race?.date;
  let days = span(first, end).filter(possible);
  // At the end of the week only the next one is left.
  if (!days.length) days = span(addDays(end, 1), [addDays(end, 3), last].sort()[0]!).filter(possible);
  const base = cost(others);

  const time = (d: string) => input.days[weekday(d)]!;
  const there = (d: string, list: Session[]) => [...past[at.get(d)!]!, ...list.filter((x) => x.date === d).map(item)].filter((x) => x.sport !== 'strength');
  /** Minutes a day has left next to these, */
  const room = (d: string, list: Session[]) => time(d) - there(d, list).reduce((n, x) => n + x.minutes, 0);
  /** and what of it one more training can have. */
  const left = (d: string, list: Session[]) => (there(d, list).length + 1 > perDay(time(d)) ? 0 : room(d, list));
  /** The training on another day, cut to the time there is, or null if there is none. */
  const on = (x: Session, d: string, list: Session[]): Session | null => {
    const strength = list.some((y) => y.date === d && y.sport === 'strength');
    if (x.sport === 'strength') return strength || (!gym.sameDay && list.some((y) => y.date === d)) ? null : moved(x, d);
    if (strength && !gym.sameDay) return null;
    // Some plans have two rides on one day, but never two hard ones.
    if (demanding(item(x)) && [...past[at.get(d)!]!, ...list.filter((y) => y.date === d).map(item)].some((y) => y.sport === x.sport && demanding(y))) return null;
    const free = left(d, list);
    if (free >= x.minutes - 5) return moved(x, d);
    if (free < Math.max(25, x.role.startsWith('long') ? x.minutes * 0.5 : 0)) return null;
    const c = fitted(x, free, p);
    return c && changed(moved(x, d), c);
  };
  /** The share of a training that is lost with another content. */
  const lost = (x: Session, y: Session) => {
    if (x.text === y.text && x.minutes === y.minutes) return 0;
    const share = Math.min(1, y.minutes / x.minutes);
    if (kindOf(x) !== 'hard') return worth(x) * (1 - share);
    return worth(x) * (1 - (y.effort >= 5 && y.minutes > y.easy ? 0.4 + 0.6 * intensityLeft(x, y) : 0.3 * share));
  };

  const inWeek = (x: Session) => x.date >= week && x.date <= addDays(week, 6) && x.sport !== 'race' && x.sport !== 'strength';
  const late = (d: string) => (d > end ? NEXT_WEEK : 0);
  /** A week on the way to a better one: what has changed, what there is to do, and what is lost. */
  interface Try {
    changes: Change[];
    list: Session[];
    lost: number;
    /** By how much some of the changes would make the week better anyway. */
    anyway: number;
  }
  /** Making the rest of the week better than it was is no reason to change it now, and doesn't make up for anything. */
  const total = (t: Try) => {
    const sum = cost(t.list);
    const rest = cost(t.list.filter((x) => x.id !== s.id));
    return Math.max(sum - rest + Math.max(0, rest - base), sum - base + t.anyway) + t.lost + bother(t.changes);
  };
  const alones = new Map<string, number>();
  /** By how much the week gets better if only this one is changed. */
  const better = (u: Session, y: Session | null) => {
    const key = `${u.id} ${y?.date} ${y?.minutes}`;
    const known = alones.get(key);
    if (known !== undefined) return known;
    const rest = others.filter((x) => x !== u);
    const value = Math.max(0, base - cost(y ? [...rest, y] : rest));
    alones.set(key, value);
    return value;
  };
  const offer = (kind: Instead['kind'], changes: Change[], sum: number): Instead => {
    const to = new Map(changes.flatMap(({ before, after }) => (before ? [[before.id, after ?? { ...before, skipped: true, instead: true }]] : [])));
    const sessions = [...p.sessions.map((x) => to.get(x.id) ?? x), ...changes.flatMap(({ before, after }) => (before ? [] : [after!]))].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    const list = sessions.filter((x) => inWeek(x) && !x.skipped && (x.date >= a.today || !a.open(x)));
    return { kind, changes, sessions, minutes: list.reduce((n, x) => n + x.minutes, 0), load: list.reduce((n, x) => n + x.load, 0), cost: sum };
  };
  const out: Instead[] = [];
  const planned = weekWith(p, s, a).load;
  const add = (o: Instead) => {
    if (o.cost < worth(s) * WORTHWHILE && o.load <= planned + 2) out.push(o);
  };

  const brick = brickOf(s, others);
  const put = (t: Try, d: string): Try[] => {
    const rest = t.list.filter((x) => x !== brick);
    const x = on(s, d, rest);
    if (!x) return [];
    const list = [...rest, x];
    const run = brick && room(d, list) >= brick.minutes - 5 && !list.some((y) => y.date === d && y.sport === 'run') ? moved(brick, d) : null;
    return [
      {
        changes: [{ before: s, after: x }, ...(brick ? [{ before: brick, after: run }] : []), ...t.changes],
        list: run ? [...list, run] : list,
        lost: t.lost + lost(s, x) + (brick && !run ? BRICK : 0) + late(d),
        anyway: t.anyway,
      },
    ];
  };
  const loose = others.filter((x) => !['race', 'test'].includes(kindOf(x)) && !isBrick(x) && !brickOf(x, others) && !(x.sport === 'strength' && gym.fixed) && x.date >= week && x.date <= end);
  /** Everything that one more training could do to help: go to another day, or make way for something more important. */
  const further = (t: Try): Try[] =>
    loose
      .filter((u) => t.list.includes(u))
      .flatMap((u) => {
        const list = t.list.filter((x) => x !== u);
        const more = days.flatMap((d): Try[] => {
          const y = d === u.date ? null : on(u, d, list);
          return y ? [{ changes: [...t.changes, { before: u, after: y }], list: [...list, y], lost: t.lost + lost(u, y) + late(d), anyway: t.anyway + better(u, y) }] : [];
        });
        return worth(u) < worth(s) - 2 ? [...more, { changes: [...t.changes, { before: u, after: null }], list, lost: t.lost + worth(u), anyway: t.anyway + better(u, null) }] : more;
      });
  const ranked = (list: Try[]) => list.map((t) => ({ t, sum: total(t) })).sort((x, y) => x.sum - y.sum);

  // Another day.
  const start: Try = { changes: [], list: others, lost: 0, anyway: 0 };
  const alone = ranked(days.flatMap((d) => put(start, d)))[0];
  if (alone) add(offer('move', alone.t.changes, alone.sum));
  const elsewhere = out.length > 0;

  // Another day, and something else makes room for it. Only if every one of the changes helps.
  const pairs = ranked(further(start).flatMap((t) => days.flatMap((d) => put(t, d))));
  const triples = ranked(pairs.slice(0, 8).flatMap(({ t }) => further(t)));
  const both = [pairs[0], triples[0]].filter((x) => x !== undefined).reduce<(typeof pairs)[number] | undefined>((x, y) => (!x || y.sum < x.sum - 0.5 ? y : x), undefined);
  if (both && (!alone || both.sum < alone.sum)) add(offer('week', both.t.changes, both.sum));

  // A little more of the others, and maybe one that is new.
  const hard = kindOf(s) === 'hard';
  const spread = (): Instead | null => {
    if (s.sport === 'strength' || s.test) return null;
    const changes: Change[] = [];
    let list = others.filter((x) => x !== brick);
    // The minutes of an easy spin are worth less than those of other rides.
    let missing = Math.min(s.minutes, s.load / 0.65);
    let gone = 0;
    let easy: Session | undefined;
    if (hard) {
      // The intensity goes into a short one of its own, on a day with room for it or in the place of an easy one.
      const c = fitted(s, 30, p);
      if (!c) return null;
      const tries = days.flatMap((d): { x: Session; easy?: Session; list: Session[] }[] => {
        if (!gym.sameDay && others.some((x) => x.date === d && x.sport === 'strength')) return [];
        const x = changed(moved(s, d), c);
        if (left(d, others) >= 25) return [{ x, list: [...others, x] }];
        const y = loose.find((z) => z.date === d && z.sport === s.sport && kindOf(z) === 'easy');
        const rest = others.filter((z) => z !== y);
        return y && left(d, rest) >= 25 ? [{ x, easy: y, list: [...rest, x] }] : [];
      });
      const sum = (t: (typeof tries)[number]) => cost(t.list) + (t.easy ? worth(t.easy) + CHANGE : 0);
      const [first] = tries.sort((x, y) => sum(x) - sum(y));
      if (!first) return null;
      ({ easy, list } = first);
      changes.push({ before: s, after: first.x }, ...(easy ? [{ before: easy, after: null }] : []));
      missing += (easy?.minutes ?? 0) - first.x.minutes;
      gone = lost(s, first.x) + late(first.x.date);
    }
    const more = list.filter((x) => x.sport === s.sport && ['easy', 'long'].includes(kindOf(x)) && !isBrick(x) && x.id !== s.id && x.date <= end && x.date !== s.date && x.date >= first);
    const before = missing;
    for (const x of more) {
      // Runs grow slowly.
      const most = s.sport === 'run' ? Math.max(5, five(x.minutes * 0.1)) : Math.min(30, five(x.minutes * 0.4));
      const extra = five(Math.min(missing, room(x.date, list), most) - 2);
      if (extra < (s.sport === 'run' ? 5 : 10)) continue;
      const c = fitted(x, x.minutes + extra, p);
      if (!c || c.minutes <= x.minutes + 4) continue;
      const y = changed(x, c);
      changes.push({ before: x, after: y });
      list = list.map((z) => (z === x ? y : z));
      missing -= c.minutes - x.minutes;
    }
    const make = (d: string): Session | null => {
      const free = left(d, list);
      if (free < 25 || list.some((x) => x.date === d && x.sport !== 'strength') || (list.some((x) => x.date === d) && !gym.sameDay)) return null;
      const m = five(Math.min(free, Math.max(25, missing), s.sport === 'run' ? 30 : 60));
      const walk = p.weeks.findLast((w) => w.start <= d)?.walk ?? null;
      const c: Content = s.sport === 'bike' ? easyRide(m, 0, p.style) : s.sport === 'run' ? easyRun(input, m, walk, false) : swim(input, m, 'technique', 1, goal);
      return { id: a.id(), date: d, sport: s.sport, role: s.sport === 'bike' ? 'bike-easy-3' : s.sport === 'run' ? 'run-easy-2' : 'swim-3', ...c };
    };
    // A new one is only needed if this one has no place on another day.
    for (let n = 0; n < 2 && !hard && !elsewhere && missing >= 20; n++) {
      const x = days.filter((d) => d <= end).map(make).reduce<Session | null>((m, y) => (y && (!m || cost([...list, y]) < cost([...list, m])) ? y : m), null);
      if (!x) break;
      changes.push({ before: null, after: x });
      list = [...list, x];
      missing -= x.minutes;
    }
    const back = before - Math.max(0, missing);
    if (easy) gone += worth(easy) * (1 - 0.85 * Math.min(1, back / easy.minutes));
    // Many short ones are not quite one long one.
    if (!hard) gone = worth(s) * (1 - (back / s.minutes) * (kindOf(s) === 'long' ? 0.6 : 0.85));
    // What it takes to leave out the one that falls out doesn't count, because that is what the rider wants anyway.
    const sum = cost(list) - base + gone + bother(changes);
    if (!hard) return changes.length ? offer('spread', [...changes, { before: s, after: null }, ...(brick ? [{ before: brick, after: null }] : [])], sum) : null;
    return offer(changes.length > 1 ? 'spread' : 'move', changes, sum);
  };
  const more = spread();
  // Thirty minutes of it on another day are no use if there is one with time for more than that.
  if (more && !(hard && elsewhere && (more.kind === 'move' || more.changes[0]!.after!.date === alone!.t.changes[0]!.after!.date))) add(more);

  // The same day, but less of it.
  if (s.date >= a.today && s.sport !== 'strength') {
    const long = s.role.startsWith('long');
    const m = !long ? 30 : s.sport === 'run' ? Math.max(30, five(s.minutes * 0.5)) : s.minutes < 75 ? 30 : Math.max(45, five(s.minutes * 0.4));
    const c = s.minutes >= m * 1.4 ? fitted(s, m, p) : null;
    if (c) {
      const changes = [{ before: s, after: changed(s, c) }];
      const x = changes[0]!.after;
      add(offer('short', changes, cost([...others, x]) - base - Math.max(0, cost([...others, s]) - base) + lost(s, x) + bother(changes)));
    }
  }

  // Whether there is any time on that day, only the rider knows. So that one comes last.
  return out.sort((x, y) => Number(x.kind === 'short') - Number(y.kind === 'short') || x.cost - y.cost);
}

/** Minutes and load of a week as planned, for comparison: what is done or still to come, and the one that falls out. */
export function weekWith(p: Plan, s: Session, a: Pick<Around, 'today' | 'open'>, without = false): { minutes: number; load: number } {
  const week = weekStart(s.date < a.today ? a.today : s.date);
  const there = p.sessions.filter((x) => x.date >= week && x.date < addDays(week, 7) && x.sport !== 'race' && x.sport !== 'strength' && (x.id === s.id || (!x.skipped && (x.date >= a.today || !a.open(x)))));
  const brick = brickOf(s, there);
  const list = without ? there.filter((x) => x.id !== s.id && x !== brick) : there;
  return { minutes: list.reduce((n, x) => n + x.minutes, 0), load: list.reduce((n, x) => n + x.load, 0) };
}

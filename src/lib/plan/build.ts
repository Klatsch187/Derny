import { addDays, weekStart } from '../metrics/form';
import { easyRide, ftpTest, hardRide, longRide, openers, recoveryRide, sharpener, type Family, type Ride } from './bike';
import { goalOf, isTriathlon, type Goal } from './goals';
import { brickRun, easyRun, firstWalk, hardRun, longRun, nextWalk, raceDay, swim, WALK_MINUTES, type Part } from './land';
import { legDay, strengthOf, upperBody } from './strength';
import type { Phase, PlanInput, PlanWeek, Role, Session, Sport, StyleId } from './types';
import { place, roster, type Placed } from './week';

/**
 * Makes a plan in two steps. The outline decides how the weeks grow: hours, long ride and long run.
 * Filling then turns every week into trainings. The rules:
 *
 * - Hours start where the rider is now and grow by about a tenth per week at most.
 * - Every fourth week is lighter, counted back from the event.
 * - The long run never gets more than a tenth longer than the longest one of the last 30 days.
 * - Before the event the hours come down by about half while the hard efforts stay.
 *
 * What the rider's own strength training changes is in strength.ts.
 */

const toUtc = (key: string) => {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};
export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
/** 0 is Monday. */
export const weekday = (key: string) => (new Date(toUtc(key)).getUTCDay() + 6) % 7;

export interface WeekOutline extends PlanWeek {
  kind: 'load' | 'rest' | 'taper' | 'event';
  /** Planned minutes: all trainings, the long ride, the long run. */
  minutes: number;
  ride: number;
  run: number;
}

export interface Outline {
  goal: Goal;
  start: string;
  weeks: WeekOutline[];
  slots: Placed[];
  /** Minutes the calendar has room for: in the week, for the long ride, for the long run. */
  room: { week: number; ride: number; run: number };
  /** Minutes in the biggest week, and the longest ride and run before the event. */
  most: number;
  ride: number;
  run: number;
}

/** Minutes a week that anybody who may train can start with. */
export const LEAST = 180;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const five = (x: number) => Math.round(x / 5) * 5;

/** The first day of a plan made today: right away until Thursday, otherwise next Monday. */
export function firstDay(today: string, event: string): string {
  if (weekday(today) <= 3) return today;
  const monday = addDays(weekStart(today), 7);
  return event < addDays(monday, 6) ? today : monday;
}

/**
 * The next long run: `due`, but at most a tenth more than the longest one lately. In steps of five minutes,
 * or of one while they are so short that five would be more than a tenth.
 */
export function nextRun(due: number, longest: number): number {
  const most = Math.floor(longest * 1.1 + 1e-9);
  const want = Math.min(due, most);
  if (most < longest + 5) return Math.max(longest, Math.floor(want));
  return Math.max(longest, Math.floor(want / 5) * 5);
}

/** Grows from `from` to `to` in `steps` equal ratios, but never faster than `limit` allows. */
function* climb(from: number, to: number, steps: number, limit: (x: number) => number) {
  let x = from;
  const ratio = steps > 0 && from > 0 ? (to / from) ** (1 / steps) : 1;
  while (true) {
    yield x;
    x = Math.min(to, limit(x), Math.max(x, x * ratio));
  }
}

export function outline(input: PlanInput, style: StyleId, today: string): Outline {
  const goal = goalOf(input);
  const start = firstDay(today, input.date);
  const first = weekStart(start);
  const n = Math.max(1, daysBetween(first, weekStart(input.date)) / 7 + 1);
  const slots = place(roster(input, goal, style), input.days, strengthOf(input).sameDay);

  // What the calendar allows: the time on days with training, as far as the trainings there can use it.
  const free = Math.min(goal.hours.most * 60, input.days.reduce((a, m, d) => a + Math.min(m, slots.reduce((b, s) => b + (s.day === d ? s.want : 0), 0)), 0));
  // The short plan leaves some of it unused, if there is enough.
  const ceiling = style === 'compact' ? Math.min(free, Math.max(goal.hours.good * 48, free * 0.8)) : free;
  const dayOf = (role: Role) => slots.find((s) => s.role === role)?.day;
  // With a single long day in the week, ride and run share it.
  const shared = dayOf('long-ride') !== undefined && dayOf('long-ride') === dayOf('long-run');
  const roomFor = (role: Role, part: number) => five((dayOf(role) === undefined ? 0 : input.days[dayOf(role)!]!) * (shared ? part : 1));
  const room = { week: free, ride: roomFor('long-ride', 0.7), run: roomFor('long-run', 0.3) };

  const tapers = goal.event && n > 1 ? goal.taper.slice(-Math.min(goal.taper.length, Math.max(1, Math.floor((n - 1) / 3)))) : [];
  const training = n - 1 - tapers.length; // weeks before the taper
  const blocks = Math.ceil(training / 4);
  const builds = blocks <= 1 ? 0 : Math.max(1, Math.round((blocks - 1) * 0.45));
  const shape = Array.from({ length: n }, (_, i): Pick<WeekOutline, 'kind' | 'phase' | 'rest'> => {
    if (i === n - 1) return goal.event ? { kind: 'event', phase: 'taper', rest: false } : { kind: 'rest', phase: 'taper', rest: true };
    if (i >= training) return { kind: 'taper', phase: 'taper', rest: false };
    const back = training - 1 - i;
    // Nobody needs a rest after one week, so there the light week comes one later.
    const rest = i >= 2 && (back % 4 === 3 || (i === 2 && back % 4 === 2 && training > 3));
    // A light week closes the block before it.
    const block = Math.floor((back + (rest ? 1 : 0)) / 4);
    const phase: Phase = blocks <= 1 ? (back >= 2 ? 'build' : 'peak') : block === 0 ? 'peak' : block <= builds ? 'build' : 'base';
    return { kind: rest ? 'rest' : 'load', phase, rest };
  });
  const loads = shape.filter((w) => w.kind === 'load').length;
  const steps = Math.max(1, loads - (loads > 6 ? 2 : 1));

  const from = clamp(input.hours * 60, Math.min(ceiling, clamp(ceiling * 0.25, 120, LEAST)), ceiling);
  const hours = climb(from, ceiling, steps, (x) => Math.max(x * 1.1, x + 25));

  const rideTop = Math.min(goal.longest.bike * (style === 'compact' ? 0.8 : 1), room.ride);
  const rides = climb(clamp(input.longRide, Math.min(45, rideTop), rideTop || 0), rideTop, steps, (x) => x + clamp(x * 0.12, 15, 30));

  const runTop = Math.min(goal.longest.run * (input.running === 'easy' ? 0.7 : 1), room.run);
  // Whoever hasn't run for weeks starts with walking breaks again.
  let walk = input.progress?.walk ?? firstWalk(input.longRun);
  const runStart = Math.min(walk === null ? input.longRun : WALK_MINUTES, runTop);
  const runRatio = runTop > runStart ? Math.min(input.running === 'easy' ? 1.06 : 1.1, (runTop / runStart) ** (1 / steps)) : 1;
  let ran = 0; // weeks of running without walks

  /** What fits into a week with these long sessions: other days end when their trainings do. */
  const fits = (long: number, longRun: number) =>
    input.days.reduce((a, m, d) => a + Math.min(m, slots.reduce((b, s) => b + (s.day !== d ? 0 : s.role === 'long-ride' ? long + (longRun >= 25 ? 30 : 0) : s.role === 'long-run' ? longRun : Math.max(s.want, s.sport === 'bike' && s.kind === 'easy' ? 105 : 0)), 0)), 0);

  const weeks: WeekOutline[] = [];
  let v = 0;
  let r = 0;
  let run = 0;
  let loaded = 0;
  shape.forEach((w, i) => {
    const week = { start: addDays(first, 7 * i), phase: w.phase, rest: w.rest, kind: w.kind };
    if (w.kind === 'load') {
      v = hours.next().value!;
      r = rides.next().value!;
      if (loaded) walk = nextWalk(walk);
      if (loaded && walk === null) ran++;
      if (runTop > 0) run = ran && loaded ? nextRun(Math.min(runTop, runStart * runRatio ** ran), run) : Math.round(runStart);
      loaded++;
      // The long ride stays around half of the week, the long run well below.
      const ride = five(Math.min(r, Math.max(45, v * (isTriathlon(goal) ? 0.52 : 0.6))));
      run = Math.min(run, Math.max(30, Math.round(v * 0.4)));
      weeks.push({ ...week, minutes: five(Math.min(v, fits(ride, run))), ride, run, walk });
      return;
    }
    if (!loaded) {
      // An event so close that there is no time to build anything.
      v = from;
      r = clamp(input.longRide, Math.min(45, rideTop), rideTop || 0);
      run = Math.round(runStart);
    }
    const last = weeks.findLast((x) => x.kind === 'load');
    const big = last?.minutes ?? v;
    const ride = last?.ride ?? r;
    const longRun = last?.run ?? run;
    // Someone who trains two hours a week hardly needs a break, someone who trains ten does.
    const lighter = 0.6 + 0.25 * clamp((300 - big) / 150, 0, 1);
    const share = w.kind === 'rest' ? lighter - (i === n - 1 ? 0.1 : 0) : w.kind === 'taper' ? tapers[i - training]! : 0.4;
    const long = w.kind === 'rest' ? lighter + 0.05 : share * 0.95;
    const keep = walk !== null && w.kind === 'rest';
    weeks.push({ ...week, minutes: five(big * share), ride: ride ? Math.max(Math.min(40, ride), five(ride * long)) : 0, run: longRun ? (keep ? longRun : Math.max(Math.min(20, longRun), Math.round(longRun * long))) : 0, walk });
  });

  const before = weeks.filter((w) => w.kind !== 'event');
  return { goal, start, weeks, slots, room, most: Math.max(...before.map((w) => w.minutes), 0), ride: Math.max(...before.map((w) => w.ride), 0), run: Math.max(...before.map((w) => w.run), 0) };
}

/* ---------- filling the weeks ---------- */

/** What the hard rides of a phase are about: the first and the second of the week. */
function families(style: StyleId, phase: Phase, goal: Goal, turn: number): [Family, Family] {
  if (goal.id === 'fitness' && style === 'steady') return phase === 'base' ? ['tempo', 'tempo'] : phase === 'build' ? ['sweetspot', 'tempo'] : ['threshold', 'sweetspot'];
  const short = goal.race.percent >= 87;
  if (phase === 'taper') return ['race', 'race'];
  // Where the day itself is slow, the long rides cover its effort, and the hard ones keep the power up.
  const specific: Family = goal.id === 'ftp' ? 'vo2' : goal.id === 'fitness' ? 'threshold' : goal.race.percent < 78 ? (turn % 3 === 1 ? 'race' : 'sweetspot') : 'race';
  const second: Family = goal.event && short ? 'vo2' : 'threshold';
  if (style === 'polarized') return phase === 'base' ? ['micro', 'threshold'] : phase === 'build' ? ['vo2', 'micro'] : [goal.event ? 'race' : 'vo2', goal.event ? 'vo2' : 'threshold'];
  if (style === 'compact') return phase === 'base' ? ['sweetspot', 'vo2'] : phase === 'build' ? [turn % 3 === 2 ? 'overunder' : 'threshold', 'micro'] : [specific, second];
  return phase === 'base' ? ['sweetspot', 'tempo'] : phase === 'build' ? [turn % 3 === 2 ? 'vo2' : 'threshold', 'sweetspot'] : [specific, second];
}

type Draft = (Ride | Part) & { role: Role; sport: Sport; date: string; rung?: string };

/** Minutes a day needs to be free before a run is added to the long ride. */
const BRICK_ROOM = 75;

/** Leg days end this many days before an event. What they brought lasts for weeks. */
const LAST_LEGS = 10;

export function fill(input: PlanInput, style: StyleId, o: Outline): Omit<Session, 'id'>[] {
  const { goal } = o;
  const slots = o.slots.filter((s) => s.sport !== 'strength');
  const gym = o.slots.filter((s) => s.sport === 'strength');
  const lift = strengthOf(input).minutes;
  /** Days with training for the legs so far. */
  const legs = new Set<string>();
  const tri = isTriathlon(goal);
  const runs = tri && input.running !== 'no';
  const out: Draft[] = [];
  const level = new Map<string, number>(Object.entries(input.progress?.levels ?? {}));
  const entry = input.hours < 3 ? 0 : Math.min(2, (input.hours >= 8 ? 2 : input.hours >= 4.5 ? 1 : 0) + (input.before === 'often' ? 1 : 0));
  const at = (f: string) => level.get(f) ?? entry;
  const turns = new Map<string, number>();
  const turn = (k: string) => {
    const t = turns.get(k) ?? 0;
    turns.set(k, t + 1);
    return t;
  };
  let needTest = !input.ftpKnown;
  let rests = input.ftpKnown ? 1 : 0;
  let loads = 0;

  for (const w of o.weeks) {
    if (w.kind === 'event') continue;
    const final = w === o.weeks.at(-1); // the last week of a plan without an event
    const left = [...input.days];
    const day = (s: Placed) => addDays(w.start, s.day);
    // The first week may start in the middle, and the last six days before an event have their own rules.
    const now = (s: Placed) => day(s) >= o.start && (!goal.event || day(s) < addDays(input.date, -6));
    const mine = slots.filter(now);
    const light = w.kind !== 'load';
    // In light weeks and close to the event one leg day is enough.
    const peak = !!goal.event && w.phase === 'peak';
    const lifts = gym.filter((s) => now(s) && (s.kind === 'upper' || ((s.role === 'legs-1' || !(light || peak)) && (!goal.event || day(s) < addDays(input.date, -LAST_LEGS)))));
    for (const s of lifts) if (s.kind === 'legs') legs.add(day(s));
    if (!mine.length && !lifts.length) continue;
    const time = (list: Placed[]) => [...new Set(list.map((s) => s.day))].reduce((a, d) => a + input.days[d]!, 0);
    let budget = mine.length ? five((w.minutes * time(mine)) / time(slots)) : 0;
    const drafts: (Draft & { slot: Placed })[] = [];
    const running = w.walk === null; // no walking breaks any more
    const add = (slot: Placed, part: (Ride | Part) & { rung?: string }, role: Role = slot.role, sport: Sport = slot.sport) => {
      drafts.push({ ...part, role, sport, date: day(slot), slot });
      left[slot.day]! -= part.minutes;
      budget -= part.minutes;
    };
    if (w.kind === 'rest') rests++;
    const testing = w.kind === 'rest' && !final && rests % 2 === 1 && rests > 1;
    // Two gentle weeks for everybody who hasn't trained much lately.
    const [one, two]: [Family, Family] = input.hours < 3 && loads < 2 && w.phase !== 'taper' ? ['tempo', 'tempo'] : families(style, w.phase, goal, loads);
    /** Easy trainings get their final length at the end, when it's clear how much time is left. */
    const open: { slot: Placed; minutes: number; most: number }[] = [];
    const longDay = slots.find((s) => s.role === 'long-ride')?.day;

    for (const s of mine) {
      const free = left[s.day]!;
      const top = s.role.startsWith('long') || budget >= s.min * 0.85;
      if (!top || free < (s.kind === 'hard' ? s.min : Math.min(s.min, 25))) continue;
      switch (s.role) {
        case 'long-ride': {
          if (final) {
            add(s, ftpTest(), 'bike-hard');
            break;
          }
          const brick = runs && running && w.phase !== 'base' && w.kind === 'load' && w.run >= 25 && free >= BRICK_ROOM && w.ride >= 60 && budget >= w.ride + w.run + 15 ? clamp(five(w.run * 0.3), 15, 30) : 0;
          const minutes = Math.min(w.ride, free - brick);
          add(s, longRide(minutes, w.kind === 'rest' ? 'base' : w.phase, goal, style, o.weeks.indexOf(w)));
          if (brick && !slots.some((x) => x.day === s.day && x.sport === 'run')) add(s, brickRun(input, brick), 'brick', 'run');
          break;
        }
        case 'long-run':
          add(s, longRun(input, Math.min(w.run, free), w.walk, w.kind === 'rest' ? 'base' : w.phase, goal));
          break;
        case 'bike-hard':
        case 'bike-hard-2': {
          if (s.role === 'bike-hard-2' && light && !final) break;
          if (needTest || (testing && s.role === 'bike-hard')) {
            needTest = false;
            add(s, ftpTest());
            break;
          }
          if (final) {
            open.push({ slot: s, minutes: 30, most: Math.min(45, free) });
            break;
          }
          const f = s.role === 'bike-hard' ? one : two;
          const most = Math.min(free, light ? clamp(w.minutes * 0.22, 38, 60) : 95, Math.max(s.min, budget));
          const ride = hardRide({ family: f, level: light ? Math.max(0, at(f) - 2) : at(f), most, goal });
          add(s, light ? ride : { ...ride, rung: `${f}:${at(f)}` });
          if (!light) level.set(f, at(f) + 1);
          break;
        }
        case 'run-hard': {
          // Fast running on sore legs is how runners get hurt.
          const sore = legs.has(addDays(day(s), -1));
          const fit = running && w.run >= 35 && !light && !sore && !(w.phase === 'base' && input.before === 'never');
          if (!fit) {
            open.push({ slot: s, minutes: Math.min(s.min, w.run || 20, free), most: Math.min(free, 45, w.run) });
            break;
          }
          const short = goal.race.percent >= 87;
          const kind = w.phase === 'peak' ? (short ? 'threshold' : 'race') : style === 'polarized' || (w.phase === 'build' && short) ? 'fast' : 'threshold';
          const f = `run-${kind}`;
          add(s, { ...hardRun(input, Math.min(free, 75, w.run), at(f), kind), rung: `${f}:${at(f)}` });
          level.set(f, at(f) + 1);
          break;
        }
        default: {
          const most = s.sport === 'swim' ? s.want : s.sport === 'run' ? Math.min(60, w.run) : style === 'compact' ? 75 : 105;
          open.push({ slot: s, minutes: Math.min(s.min, free, s.sport === 'run' ? w.run || 20 : s.min), most: Math.min(free, light ? most * 0.7 : most) });
        }
      }
      const last = open.at(-1);
      if (last?.slot === s) {
        left[s.day]! -= last.minutes;
        budget -= last.minutes;
      }
    }

    // Hand out what is left of the week, five minutes at a time, to the sport that is furthest behind.
    const total: Record<string, number> = { bike: 0, run: 0, swim: 0 };
    for (const d of drafts) if (d.sport in total) total[d.sport]! += d.minutes;
    for (const e of open) total[e.slot.sport]! += e.minutes;
    while (budget >= 5) {
      const can = open.filter((e) => e.minutes + 5 <= e.most && left[e.slot.day]! >= 5);
      if (!can.length) break;
      const behind = (e: (typeof open)[number]) => (goal.share[e.slot.sport as 'bike'] ?? 0) * w.minutes - total[e.slot.sport]! - e.minutes * 0.02;
      const e = can.reduce((a, b) => (behind(b) > behind(a) ? b : a));
      e.minutes += 5;
      total[e.slot.sport]! += 5;
      left[e.slot.day]! -= 5;
      budget -= 5;
    }

    for (const { slot, minutes } of open) {
      const { role, sport } = slot;
      let part: Ride | Part;
      if (sport === 'swim') {
        const kind = role === 'swim-1' ? 'technique' : role === 'swim-2' ? (w.phase === 'base' && w.kind === 'load' ? (turn('swim-mix') % 2 ? 'intervals' : 'endurance') : 'intervals') : 'endurance';
        part = swim(input, minutes, kind, turn(`swim-${kind}`), goal);
      } else if (sport === 'run') {
        const brick = slot.day === longDay;
        part = brick && running ? brickRun(input, minutes) : easyRun(input, minutes, w.walk, input.running === 'yes' && running && minutes >= 30 && turn('run') % 2 === 0);
      } else part = light && minutes <= 45 ? recoveryRide(minutes) : easyRide(minutes, turn('easy'), style);
      const easy = role.includes('hard') ? (`${sport}-easy` as Role) : role;
      drafts.push({ ...part, role: sport === 'run' && slot.day === longDay ? 'brick' : easy, sport, date: day(slot), slot });
    }
    // The rider's own strength training, on top of all that.
    for (const s of lifts) {
      const part = s.kind === 'upper' ? upperBody(lift) : legDay(lift, { light: w.kind === 'taper' ? 'taper' : light ? 'rest' : null, peak, first: turn('legs') < 2 });
      drafts.push({ ...part, role: s.role, sport: s.sport, date: day(s), slot: s });
    }

    if (w.kind === 'load') loads++;
    // In the order of the day: whatever is hard first, the run off the bike right after the ride. Legs go before an easy ride.
    const fresh = new Set(drafts.filter((d) => d.sport !== 'strength' && rank(d) === 0).map((d) => d.date));
    const order = (d: Draft) => (d.sport === 'strength' ? (fresh.has(d.date) ? 4 : -1) : rank(d));
    drafts.sort((a, b) => (a.date === b.date ? order(a) - order(b) : a.date < b.date ? -1 : 1));
    for (const { slot: _, ...d } of drafts) out.push(d);
  }

  if (goal.event) {
    const last = lastDays(input, goal, o);
    // The week before may already be full. There the least important ones stay out, so that a day off remains.
    for (const w of o.weeks) {
      const mine = (list: Draft[]) => list.filter((d) => d.date >= w.start && d.date < addDays(w.start, 7) && !d.role.startsWith('upper'));
      while (new Set([...mine(out), ...mine(last)].map((d) => d.date)).size > 6) {
        const least = mine(last).filter((d) => d.sport !== 'race').sort((a, b) => a.load - b.load)[0];
        if (!least) break;
        last.splice(last.indexOf(least), 1);
      }
    }
    out.push(...last);
  }
  // A test only tells the truth with fresh legs.
  const tests = out.flatMap((d) => ('test' in d && d.test ? [d.date] : []));
  return out.filter((d) => !(d.role.startsWith('legs') && tests.some((t) => t > d.date && t <= addDays(d.date, 2))));
}

const rank = (d: { role: Role }) => (d.role === 'brick' ? 3 : d.role.startsWith('long') || d.role.includes('hard') ? 0 : 1);

/** The six days before the event, and the day itself. */
function lastDays(input: PlanInput, goal: Goal, o: Outline): Draft[] {
  const { date } = input;
  const tri = isTriathlon(goal);
  const runs = tri && input.running !== 'no';
  const walk = o.weeks.at(-1)!.walk;
  const short = Math.min(35, Math.max(20, o.run));
  /** The most important first, each with the days before the event it could be on. */
  const plan: [number[], Role, Sport, number, (m: number) => Ride | Part][] = tri
    ? [
        [[1, 2], 'bike-easy', 'bike', 25, (m) => openers(m)],
        [[5, 4], 'bike-hard', 'bike', 45, (m) => sharpener(m, goal)],
        [[6, 5, 3], 'swim-1', 'swim', 40, (m) => swim(input, m, 'endurance', 0, goal)],
        runs ? [[4, 3], 'run-easy', 'run', short, (m) => easyRun(input, m, walk, false)] : [[4, 3], 'bike-easy-2', 'bike', 40, (m) => recoveryRide(m)],
        [[3], 'swim-2', 'swim', 30, (m) => swim(input, m, 'technique', 1, goal)],
      ]
    : [
        [[1, 2], 'bike-easy', 'bike', 30, (m) => openers(m)],
        [[5, 4], 'bike-hard', 'bike', 50, (m) => sharpener(m, goal)],
        [[3], 'bike-easy-2', 'bike', 40, (m) => recoveryRide(m)],
        [[6], 'bike-easy-3', 'bike', 60, (m) => easyRide(m, 0, 'steady')],
      ];
  const out: Draft[] = [];
  for (const [before, role, sport, want, make] of plan) {
    const day = before.map((n) => addDays(date, -n)).find((d) => d >= o.start && input.days[weekday(d)]! >= (role === 'bike-hard' ? 25 : 20) && !out.some((x) => x.date === d));
    if (day) out.push({ ...make(Math.min(want, input.days[weekday(day)]!)), role, sport, date: day });
  }
  out.sort((a, b) => (a.date < b.date ? -1 : 1));
  out.push({ ...raceDay(input, goal), role: 'race', sport: 'race', date });
  return out;
}

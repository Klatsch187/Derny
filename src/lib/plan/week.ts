import type { Goal } from './goals';
import { strengthOf } from './strength';
import type { PlanInput, Role, Sport, Strength, StyleId } from './types';

/** Which trainings a week has, and which day each of them gets. */

export interface Slot {
  role: Role;
  sport: Exclude<Sport, 'race'>;
  kind: 'long' | 'hard' | 'easy' | 'legs' | 'upper';
  /** Minutes it needs at least, and would like to have in a big week. Strength comes on top and needs none. */
  min: number;
  want: number;
  /** The day the rider has chosen for it. */
  fixed?: number;
}

export interface Placed extends Slot {
  day: number; // 0 is Monday
}

const TRI: Record<StyleId, Role[]> = {
  steady: ['long-ride', 'long-run', 'swim-1', 'bike-hard', 'run-hard', 'swim-2', 'bike-easy', 'run-easy', 'swim-3', 'bike-hard-2', 'run-easy-2', 'bike-easy-2'],
  polarized: ['long-ride', 'long-run', 'swim-1', 'bike-hard', 'run-hard', 'swim-2', 'bike-easy', 'run-easy', 'swim-3', 'bike-easy-2', 'run-easy-2', 'bike-hard-2'],
  compact: ['long-ride', 'long-run', 'bike-hard', 'swim-1', 'bike-hard-2', 'run-hard', 'swim-2', 'run-easy', 'bike-easy'],
};
const TRI_NO_RUN: Record<StyleId, Role[]> = {
  steady: ['long-ride', 'swim-1', 'bike-hard', 'bike-easy', 'swim-2', 'bike-hard-2', 'swim-3', 'bike-easy-2'],
  polarized: ['long-ride', 'swim-1', 'bike-hard', 'bike-easy', 'swim-2', 'bike-hard-2', 'swim-3', 'bike-easy-2'],
  compact: ['long-ride', 'bike-hard', 'swim-1', 'bike-hard-2', 'swim-2', 'bike-easy', 'swim-3'],
};
const BIKE: Record<StyleId, Role[]> = {
  steady: ['long-ride', 'bike-hard', 'bike-easy', 'bike-hard-2', 'bike-easy-2', 'bike-easy-3'],
  polarized: ['long-ride', 'bike-hard', 'bike-easy', 'bike-hard-2', 'bike-easy-2', 'bike-easy-3'],
  compact: ['bike-hard', 'long-ride', 'bike-hard-2', 'bike-easy', 'bike-easy-2'],
};

const SPORT = (r: Role): Slot['sport'] => (r.startsWith('swim') ? 'swim' : r.includes('run') ? 'run' : 'bike');
const KIND = (r: Role): 'long' | 'hard' | 'easy' => (r.startsWith('long') ? 'long' : r.includes('hard') ? 'hard' : 'easy');

/** Hard rides, hard runs and leg days a week can take, besides the long ones. */
const HARD_DAYS = 4;

/** The trainings of a big week, the most important ones first, then the rider's strength training. */
export function roster(input: PlanInput, goal: Goal, style: StyleId): Slot[] {
  const tri = goal.group === 'Triathlon';
  const gym = strengthOf(input);
  let roles = !tri ? BIKE[style] : input.running === 'no' ? TRI_NO_RUN[style] : TRI[style];
  if (input.running === 'easy') roles = roles.filter((r) => r !== 'run-hard' && r !== 'run-easy-2');
  let hard = Math.max(1, HARD_DAYS - gym.legs);
  roles = roles.filter((r) => KIND(r) !== 'hard' || hard-- > 0);
  const work = roles.map((role): Slot => {
    const sport = SPORT(role);
    const kind = KIND(role);
    const [min, want] =
      role === 'long-ride'
        ? [45, goal.longest.bike]
        : role === 'long-run'
          ? [20, input.running === 'easy' ? goal.longest.run * 0.7 : goal.longest.run]
          : sport === 'swim'
            ? // The way to the pool has to be worth it.
              [goal.id === 'sprint' ? 30 : 40, goal.id === 'ironman' ? 65 : goal.id === 'half' ? 55 : 45]
            : sport === 'run'
              ? [kind === 'hard' ? 30 : 20, kind === 'hard' ? 55 : 45]
              : [kind === 'hard' ? 35 : 30, kind === 'hard' ? 70 : 75];
    return { role, sport, kind, min, want };
  });
  return [...work, ...strengthSlots(gym)];
}

function strengthSlots(gym: Strength): Slot[] {
  const slot = (kind: 'legs' | 'upper', n: number, fixed?: number): Slot => ({ role: `${kind}-${n}`, sport: 'strength', kind, min: 0, want: 0, ...(fixed === undefined ? {} : { fixed }) });
  if (gym.fixed) {
    const n = { legs: 0, upper: 0 };
    return gym.fixed.flatMap((m, d) => {
      if (!m) return [];
      const kind = m === 'legs' ? 'legs' : 'upper';
      return [slot(kind, ++n[kind], d)];
    });
  }
  return [...Array.from({ length: gym.legs }, (_, i) => slot('legs', i + 1)), ...Array.from({ length: gym.other }, (_, i) => slot('upper', i + 1))];
}

/** A second training on the same day needs some room between the two. */
export const perDay = (minutes: number) => (minutes < 25 ? 0 : minutes < 75 ? 1 : 2);

/** What it costs to leave a training out, by its place in the roster. Strength is the rider's own, so it always stays. */
const MISSING = [60, 40, 24, 22, 15, 11, 8, 6, 5, 4];

/** What a training costs the day after a leg day, and two days after. The legs are sore for up to two days, less so in riders who are used to it. */
export const dayAfterLegs = (s: Kind) => (s.sport === 'swim' ? 0 : s.kind === 'hard' ? 6 : s.kind === 'long' ? (s.sport === 'run' ? 3.5 : 2.5) : s.sport === 'run' ? 0.4 : 0);
export const twoDaysAfterLegs = (s: Kind) => (s.sport === 'swim' ? 0 : s.kind === 'hard' ? 0.7 : s.kind === 'long' ? 0.2 : 0);

type Kind = Pick<Slot, 'sport' | 'kind'>;

/** What it costs to have `y` on the day after `x`: two hard days in a row, or no fresh legs for the long one. */
export function nextDay(x: Kind, y: Kind): number {
  const same = x.sport === y.sport;
  let sum = 0;
  if (x.kind === 'hard' && y.kind === 'hard') sum += same ? 5 : 2.6;
  else if (x.kind === 'long' && y.kind === 'hard') sum += same ? 3.2 : 1.8;
  else if (x.kind === 'hard' && y.kind === 'long') sum += same ? 3 : 1.5;
  else if (x.kind === 'long' && y.kind === 'long') sum += 1.6;
  if (x.sport === 'run' && y.sport === 'run') sum += 1.1;
  if (x.sport === 'swim' && y.sport === 'swim') sum += 0.6;
  return sum;
}

/** What a leg day costs together with a training on the same day. A hard ride and a leg day on one day leave the days after for resting. */
export const withLegs = (s: Kind) => (s.kind === 'long' ? 5 : s.kind === 'hard' ? 0.2 : 0.3);

// Used again and again, because the search prices thousands of weeks.
const week: Slot[][] = Array.from({ length: 7 }, () => []);
const gym: (Slot | undefined)[] = Array(7);

/** Good days take away this much at most. */
const BONUS = 1.2;

/** How far a week is from ideal. Lower is better, Infinity is impossible, or surely worse than `limit`. */
function cost(slots: Slot[], at: number[], days: number[], sameDay: boolean, limit = Infinity): number {
  for (let d = 0; d < 7; d++) (week[d]!.length = 0), (gym[d] = undefined);
  let sum = 0;
  let lifts = false;
  let legs = false;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i]!;
    const d = at[i]!;
    if (d < 0) sum += s.sport === 'strength' ? 1000 : (MISSING[i] ?? 3);
    else if (s.sport !== 'strength') week[d]!.push(s);
    else if (gym[d]) return Infinity;
    else (gym[d] = s), (lifts = true), (legs ||= s.kind === 'legs');
  }
  let used = 0; // days with something for the legs or the lungs
  let busy = 0; // days with anything at all
  let demanding = 0;
  const longest = Math.max(...days);
  for (let d = 0; d < 7; d++) {
    if (sum > limit + BONUS) return Infinity;
    const today = week[d]!;
    const next = week[(d + 1) % 7]!;
    const g = gym[d];
    let min = 0;
    let want = 0;
    let longs = 0;
    let hards = 0;
    for (const s of today) {
      min += s.min;
      want += s.want;
      if (s.kind === 'long') longs++;
      else if (s.kind === 'hard') hards++;
    }
    if (today.length || g?.kind === 'legs') used++;
    if (today.length || g) busy++;
    if (g?.kind === 'legs' || longs || hards) demanding++;
    if (g) {
      if (today.length && !sameDay) return Infinity;
      if (g.kind === 'legs') {
        for (const s of today) sum += withLegs(s);
        for (const s of next) sum += dayAfterLegs(s);
        for (const s of week[(d + 2) % 7]!) sum += twoDaysAfterLegs(s);
        if (gym[(d + 1) % 7]?.kind === 'legs') sum += 10;
        if (gym[(d + 2) % 7]?.kind === 'legs') sum += 1.2;
      } else {
        for (const s of today) sum += s.kind === 'long' ? 0.7 : s.kind === 'hard' ? 0.15 : 0.1;
        if (gym[(d + 1) % 7]) sum += 0.25;
      }
    }
    if (!today.length) {
      if (days[d]! >= 25 && !g) sum += [0, 0.4, 0.3, 0.4, 0.1, 1, 0.8][d]!; // Monday and Friday are good days off
      continue;
    }
    if (today.length > perDay(days[d]!) || min > days[d]!) return Infinity;
    // Too little time hurts long sessions most.
    if (want > days[d]!) sum += ((want - days[d]!) / want) * (longs ? 30 * longs : 5);

    const [a, b] = today as [Slot, Slot | undefined];
    if (b) {
      sum += 0.8;
      if (a.sport === b.sport) sum += 9;
      // Strength training takes places away. That is no reason to put the intervals next to the long ride.
      if (longs + hards === 2) sum += lifts && a.sport === b.sport ? 30 : 7;
      else if (longs) sum += 1.2;
    }

    for (const x of today) {
      // The long ride belongs on the day with the most time.
      if (x.role === 'long-ride') sum += (1 - Math.min(days[d]!, x.want) / Math.min(longest, x.want)) * 40 - (d === 5 ? 0.4 : d === 6 ? 0.3 : 0);
      if (x.role === 'long-run') sum -= d === 6 ? 0.3 : d === 5 ? 0.2 : 0;
      if (x.kind === 'hard') sum -= d === 1 ? 0.15 : d === 3 ? 0.1 : 0;
      for (const y of next) sum += nextDay(x, y);
    }
  }
  // Everybody gets at least one day off, and tired legs need it most. Training the arms doesn't spoil it, though a day without anything is better still.
  if (used === 7) sum += legs ? 80 : 20;
  else if (busy === 7) sum += 3;
  if (legs && demanding > 4) sum += 1.5 * (demanding - 4);
  return sum;
}

type Price = (limit?: number) => number;
/** Whether a training could be on a day at all, if it had the day to itself. */
type Fits = (i: number, d: number) => boolean;

/** Gives the trainings a day, one after the other in the given order. */
function begin(at: number[], order: number[], price: Price, fits: Fits) {
  for (const i of order) {
    let best = Infinity;
    let where = -1;
    for (let d = 0; d < 7; d++) {
      if (!fits(i, d)) continue;
      at[i] = d;
      const c = price(best);
      if (c < best) (best = c), (where = d);
    }
    at[i] = -1;
    if (price() > best) at[i] = where;
  }
}

/** Improves a week by moving and swapping: always the best change of all or, much quicker, any that helps. */
function improve(slots: Slot[], at: number[], free: number[], price: Price, fits: Fits, quick: boolean): number {
  let now = price();
  for (let round = 0; round < 40; round++) {
    let best = now;
    let change: (() => void) | null = null;
    const better = (c: number, how: () => void) => {
      if (c >= best - 1e-9) return;
      best = c;
      change = how;
    };
    for (const i of free) {
      const old = at[i]!;
      for (let d = -1; d < 7; d++) {
        if (d === old || !fits(i, d)) continue;
        at[i] = d;
        better(price(best), () => void (at[i] = d));
      }
      at[i] = old;
      for (const j of free) {
        if (j <= i) continue;
        const other = at[j]!;
        if (other === old || !fits(i, other) || !fits(j, old) || (slots[i]!.sport === 'strength' && slots[i]!.kind === slots[j]!.kind)) continue;
        at[i] = other;
        at[j] = old;
        better(price(best), () => void ((at[i] = other), (at[j] = old)));
        at[i] = old;
        at[j] = other;
      }
      if (quick && change) {
        (change as () => void)();
        change = null;
      }
    }
    if (change) (change as () => void)();
    if (best >= now - 1e-9) break;
    now = best;
  }
  return now;
}

const known = new Map<string, Placed[]>();

export function place(slots: Slot[], days: number[], sameDay = true): Placed[] {
  // Looking for a better date asks for the same week again and again.
  const key = `${sameDay} ${days} ${slots.map((s) => `${s.role} ${s.want} ${s.fixed ?? ''}`)}`;
  const found = known.get(key) ?? arrange(slots, days, sameDay);
  if (known.size > 40) known.clear();
  known.set(key, found);
  return found;
}

/** With strength training there are many more ways to arrange a week, and the search gets stuck. So it starts several times, then shakes the best week a little and goes on from there. */
const STARTS = 24;
const SHAKES = 12;

function arrange(slots: Slot[], days: number[], sameDay: boolean): Placed[] {
  let at = slots.map((s) => s.fixed ?? -1);
  const price: Price = (limit) => cost(slots, at, days, sameDay, limit);
  const fits: Fits = (i, d) => d < 0 || slots[i]!.min <= days[d]!;
  const free = slots.flatMap((s, i) => (s.fixed === undefined ? [i] : []));
  begin(at, free, price, fits);
  let best = { at, cost: improve(slots, at, free, price, fits, false) };
  if (slots.some((s) => s.sport === 'strength')) {
    const attempt = () => {
      const c = improve(slots, at, free, price, fits, true);
      if (c < best.cost - 1e-9) best = { at, cost: c };
    };
    // The same numbers every time, so that the same answers make the same plan.
    let k = 7;
    const roll = (n: number) => ((k = (k * 1103515245 + 12345) & 0x7fffffff) / 0x80000000) * n;
    for (let n = 0; n < STARTS; n++) {
      at = slots.map((s) => s.fixed ?? -1);
      // Every other time the strength training chooses its days first.
      const turn = new Map(free.map((i) => [i, roll(1) + (n % 2 && slots[i]!.sport !== 'strength' ? 1 : 0)]));
      begin(at, [...free].sort((a, b) => turn.get(a)! - turn.get(b)!), price, fits);
      attempt();
    }
    for (let n = 0; n < SHAKES; n++) {
      at = [...best.at];
      for (let m = 0; m < 4; m++) at[free[Math.floor(roll(free.length))]!] = Math.floor(roll(8)) - 1;
      attempt();
    }
  }
  const placed = slots.flatMap((s, i): Placed[] => (best.at[i]! < 0 ? [] : [{ ...s, day: best.at[i]! }]));
  // In weeks with a single leg day it should be the one that is least in the way.
  const on = (d: number) => placed.filter((s) => s.day === d % 7);
  const burden = (s: Placed) => on(s.day + 1).reduce((a, x) => a + dayAfterLegs(x), 0) + on(s.day + 2).reduce((a, x) => a + twoDaysAfterLegs(x), 0) + (on(s.day).some((x) => x.kind === 'long') ? 5 : 0);
  placed
    .filter((s) => s.kind === 'legs')
    .sort((a, b) => burden(a) - burden(b))
    .forEach((s, i) => (s.role = `legs-${i + 1}`));
  return placed;
}

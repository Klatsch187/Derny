import type { Goal } from './goals';
import type { PlanInput, Role, Sport, StyleId } from './types';

/** Which trainings a week has, and which day each of them gets. */

export interface Slot {
  role: Role;
  sport: Exclude<Sport, 'race'>;
  kind: 'long' | 'hard' | 'easy' | 'strength';
  /** Minutes it needs at least, and would like to have in a big week. */
  min: number;
  want: number;
}

export interface Placed extends Slot {
  day: number; // 0 is Monday
}

const TRI: Record<StyleId, Role[]> = {
  steady: ['long-ride', 'long-run', 'swim-1', 'bike-hard', 'run-hard', 'swim-2', 'strength-1', 'bike-easy', 'run-easy', 'swim-3', 'bike-hard-2', 'run-easy-2', 'bike-easy-2', 'strength-2'],
  polarized: ['long-ride', 'long-run', 'swim-1', 'bike-hard', 'run-hard', 'swim-2', 'strength-1', 'bike-easy', 'run-easy', 'swim-3', 'bike-easy-2', 'run-easy-2', 'bike-hard-2', 'strength-2'],
  compact: ['long-ride', 'long-run', 'bike-hard', 'swim-1', 'bike-hard-2', 'run-hard', 'swim-2', 'strength-1', 'run-easy', 'bike-easy'],
};
const TRI_NO_RUN: Record<StyleId, Role[]> = {
  steady: ['long-ride', 'swim-1', 'bike-hard', 'bike-easy', 'swim-2', 'strength-1', 'bike-hard-2', 'swim-3', 'bike-easy-2', 'strength-2'],
  polarized: ['long-ride', 'swim-1', 'bike-hard', 'bike-easy', 'swim-2', 'bike-hard-2', 'strength-1', 'swim-3', 'bike-easy-2', 'strength-2'],
  compact: ['long-ride', 'bike-hard', 'swim-1', 'bike-hard-2', 'swim-2', 'strength-1', 'bike-easy', 'swim-3'],
};
const BIKE: Record<StyleId, Role[]> = {
  steady: ['long-ride', 'bike-hard', 'bike-easy', 'bike-hard-2', 'strength-1', 'bike-easy-2', 'bike-easy-3', 'strength-2'],
  polarized: ['long-ride', 'bike-hard', 'bike-easy', 'bike-hard-2', 'bike-easy-2', 'strength-1', 'bike-easy-3', 'strength-2'],
  compact: ['bike-hard', 'long-ride', 'bike-hard-2', 'bike-easy', 'strength-1', 'bike-easy-2'],
};

const SPORT = (r: Role): Slot['sport'] => (r.startsWith('swim') ? 'swim' : r.startsWith('strength') ? 'strength' : r.includes('run') ? 'run' : 'bike');
const KIND = (r: Role): Slot['kind'] => (r.startsWith('long') ? 'long' : r.includes('hard') ? 'hard' : r.startsWith('strength') ? 'strength' : 'easy');

/** The trainings of a big week, the most important ones first. */
export function roster(input: PlanInput, goal: Goal, style: StyleId): Slot[] {
  const tri = goal.group === 'Triathlon';
  let roles = !tri ? BIKE[style] : input.running === 'no' ? TRI_NO_RUN[style] : TRI[style];
  if (!input.strength) roles = roles.filter((r) => !r.startsWith('strength'));
  if (input.running === 'easy') roles = roles.filter((r) => r !== 'run-hard' && r !== 'run-easy-2');
  return roles.map((role) => {
    const sport = SPORT(role);
    const kind = KIND(role);
    const [min, want] =
      role === 'long-ride'
        ? [45, goal.longest.bike]
        : role === 'long-run'
          ? [20, input.running === 'easy' ? goal.longest.run * 0.7 : goal.longest.run]
          : kind === 'strength'
            ? [25, 30]
            : sport === 'swim'
              ? // The way to the pool has to be worth it.
                [goal.id === 'sprint' ? 30 : 40, goal.id === 'ironman' ? 65 : goal.id === 'half' ? 55 : 45]
              : sport === 'run'
                ? [kind === 'hard' ? 30 : 20, kind === 'hard' ? 55 : 45]
                : [kind === 'hard' ? 35 : 30, kind === 'hard' ? 70 : 75];
    return { role, sport, kind, min, want };
  });
}

/** A second training on the same day needs some room between the two. */
const perDay = (minutes: number) => (minutes < 25 ? 0 : minutes < 75 ? 1 : 2);

/** What it costs to leave a training out, by its place in the roster. Strength only is there if the rider asked for it. */
const MISSING = [60, 40, 24, 22, 15, 11, 8, 6, 5, 4];

/** How far a week is from ideal. Lower is better, Infinity is impossible. */
function cost(slots: Slot[], at: number[], days: number[]): number {
  const week: Slot[][] = Array.from({ length: 7 }, () => []);
  let sum = 0;
  slots.forEach((s, i) => {
    if (at[i]! < 0) sum += s.role === 'strength-1' ? 10 : (MISSING[i] ?? 3);
    else week[at[i]!]!.push(s);
  });
  let used = 0;
  const longest = Math.max(...days);
  for (let d = 0; d < 7; d++) {
    const today = week[d]!;
    const next = week[(d + 1) % 7]!;
    if (!today.length) {
      if (days[d]! >= 25) sum += [0, 0.4, 0.3, 0.4, 0.1, 1, 0.8][d]!; // Monday and Friday are good days off
      continue;
    }
    used++;
    if (today.length > perDay(days[d]!)) return Infinity;
    const want = today.reduce((a, s) => a + s.want, 0);
    if (today.reduce((a, s) => a + s.min, 0) > days[d]!) return Infinity;
    // Too little time hurts long sessions most.
    const longs = today.filter((s) => s.kind === 'long').length;
    if (want > days[d]!) sum += ((want - days[d]!) / want) * (longs ? 30 * longs : 5);

    const [a, b] = today as [Slot, Slot | undefined];
    if (b) {
      sum += 0.8;
      if (a.sport === b.sport) sum += 9;
      const kinds = [a.kind, b.kind];
      const demanding = kinds.filter((k) => k === 'hard' || k === 'long').length;
      if (demanding === 2) sum += 7;
      else if (demanding === 1 && kinds.includes('strength')) sum += kinds.includes('long') ? 4 : 0.2;
      else if (kinds.includes('long')) sum += 1.2;
    }

    for (const x of today) {
      // The long ride belongs on the day with the most time.
      if (x.role === 'long-ride') sum += (1 - Math.min(days[d]!, x.want) / Math.min(longest, x.want)) * 40 - (d === 5 ? 0.4 : d === 6 ? 0.3 : 0);
      if (x.role === 'long-run') sum -= d === 6 ? 0.3 : d === 5 ? 0.2 : 0;
      if (x.kind === 'hard') sum -= d === 1 ? 0.15 : d === 3 ? 0.1 : 0;
      for (const y of next) {
        const same = x.sport === y.sport;
        if (x.kind === 'hard' && y.kind === 'hard') sum += same ? 5 : 2.6;
        else if (x.kind === 'long' && y.kind === 'hard') sum += same ? 3.2 : 1.8;
        else if (x.kind === 'hard' && y.kind === 'long') sum += same ? 3 : 1.5;
        else if (x.kind === 'long' && y.kind === 'long') sum += 1.6;
        else if (x.kind === 'strength' && (y.kind === 'hard' || y.kind === 'long')) sum += y.sport === 'swim' ? 0.3 : 1.2;
        if (x.sport === 'run' && y.sport === 'run') sum += 1.1;
        if (x.sport === 'swim' && y.sport === 'swim') sum += 0.6;
        if (x.sport === 'strength' && y.sport === 'strength') sum += 3;
      }
    }
  }
  // Everybody gets at least one day off.
  if (used === 7) sum += 20;
  return sum;
}

/** Gives every training a day, starting with the most important, then improves by moving and swapping. */
export function place(slots: Slot[], days: number[]): Placed[] {
  const at = slots.map(() => -1);
  slots.forEach((_, i) => {
    let best = Infinity;
    let where = -1;
    for (let d = 0; d < 7; d++) {
      at[i] = d;
      const c = cost(slots, at, days);
      if (c < best) (best = c), (where = d);
    }
    at[i] = -1;
    if (cost(slots, at, days) > best) at[i] = where;
  });
  let now = cost(slots, at, days);
  for (let round = 0; round < 40; round++) {
    let best = now;
    let change: (() => void) | null = null;
    for (let i = 0; i < slots.length; i++) {
      const old = at[i]!;
      for (let d = -1; d < 7; d++) {
        if (d === old) continue;
        at[i] = d;
        const c = cost(slots, at, days);
        if (c < best - 1e-9) (best = c), (change = () => void (at[i] = d));
      }
      at[i] = old;
      for (let j = i + 1; j < slots.length; j++) {
        const other = at[j]!;
        if (other === old) continue;
        at[i] = other;
        at[j] = old;
        const c = cost(slots, at, days);
        if (c < best - 1e-9) (best = c), (change = () => void ((at[i] = other), (at[j] = old)));
        at[i] = old;
        at[j] = other;
      }
    }
    if (!change) break;
    change();
    now = best;
  }
  return slots.flatMap((s, i) => (at[i]! < 0 ? [] : [{ ...s, day: at[i]! }]));
}

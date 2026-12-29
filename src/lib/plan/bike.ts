import { expectedEffort, strain } from '../fitness/evidence';
import { expand, parseProgram } from '../workout/parse';
import { planStats, targetWatts } from '../workout/plan';
import { durationText } from '../workout/format';
import { LIBRARY } from '../workout/library';
import { longClimbs, onClimbs, stretchRide } from '../route/rides';
import { routeOf } from '../route/road';
import type { Course } from '../workout/types';
import type { Goal } from './goals';
import type { Phase, Session, StyleId } from './types';

/** Rides for a plan, written in Derny's workout language and fitted to the time there is. */

export type Family = 'tempo' | 'sweetspot' | 'threshold' | 'vo2' | 'micro' | 'overunder' | 'race';
export type Ride = Pick<Session, 'name' | 'minutes' | 'load' | 'effort' | 'zone' | 'easy' | 'why' | 'text' | 'course' | 'test'>;

/** [repetitions, minutes of work, minutes of rest, percent of FTP], from the easiest to the hardest. */
type Interval = readonly [reps: number, work: number, rest: number, percent: number];

const TEMPO: Interval[] = [[2, 12, 4, 84], [2, 15, 5, 84], [3, 12, 4, 84], [2, 20, 5, 84], [3, 15, 5, 84], [3, 20, 5, 83], [2, 30, 5, 82], [3, 30, 5, 82]];
const SWEETSPOT: Interval[] = [[3, 8, 4, 90], [3, 10, 4, 90], [3, 12, 4, 90], [2, 20, 5, 90], [3, 15, 5, 90], [4, 12, 4, 90], [3, 20, 5, 89], [2, 30, 5, 88], [4, 20, 5, 88]];
const THRESHOLD: Interval[] = [[3, 6, 4, 100], [4, 6, 4, 100], [3, 8, 4, 100], [4, 8, 4, 100], [5, 8, 4, 99], [3, 12, 5, 97], [4, 10, 4, 98], [2, 20, 5, 95], [3, 15, 5, 96], [3, 20, 5, 94]];
const VO2: Interval[] = [[5, 2, 2, 115], [6, 2, 2, 115], [4, 3, 3, 113], [5, 3, 3, 113], [6, 3, 3, 112], [4, 4, 4, 110], [5, 4, 4, 109], [6, 4, 4, 108], [5, 5, 4, 107]];
/** Sets of 30 s hard and 15 s easy: [sets, repetitions per set]. */
const MICRO: readonly (readonly [number, number])[] = [[2, 8], [3, 8], [3, 10], [3, 12], [3, 13], [4, 11], [4, 13]];
/** Sets of 2 min just under and 1 min just over FTP: [sets, repetitions per set]. */
const OVERUNDER: readonly (readonly [number, number])[] = [[2, 3], [3, 3], [2, 4], [3, 4], [4, 3], [4, 4]];
const RACE_LONG = [[2, 15, 5], [2, 20, 5], [3, 20, 5], [2, 30, 5], [3, 25, 5], [3, 30, 5], [2, 45, 10], [3, 40, 5]] as const;
const RACE_SHORT = [[3, 8, 3], [3, 10, 3], [3, 12, 4], [2, 20, 5], [3, 15, 4], [4, 12, 3], [2, 25, 5]] as const;
const RACE_SPRINT = [[4, 5, 3], [4, 6, 3], [3, 8, 3], [4, 8, 3], [3, 10, 3], [2, 15, 4]] as const;
/** For days when there is no time for any of the above: these fit into 35 minutes. */
const SMALL: Record<Exclude<Family, 'micro' | 'overunder'>, readonly [number, number, number]> = { tempo: [2, 7, 2], sweetspot: [2, 7, 2], threshold: [2, 6, 3], vo2: [4, 2, 2], race: [2, 7, 2] };

const WHY: Record<Family, string> = {
  tempo: 'Stamina',
  sweetspot: 'Stamina near threshold',
  threshold: 'Raises your FTP',
  vo2: 'Raises your VO2 max',
  micro: 'Raises your VO2 max',
  overunder: 'Recover under load',
  race: 'Race effort',
};

const min = (m: number) => durationText(m * 60);

/**
 * How hard a ride should feel, from 1 to 10: worked out from its minutes and watts, in the same way in which Derny
 * later judges how it really felt. `least` is what this kind of ride feels like at its shortest.
 */
function effortOf(text: string, least: number): number {
  const watts = expand(parseProgram(text)).flatMap((s) => Array.from({ length: s.duration }, (_, t) => targetWatts(s.load, t / s.duration, 200) ?? 0));
  return Math.min(9, Math.max(least, Math.round(expectedEffort(strain(watts, 200)))));
}

/** Plans repeat many rides, and working out their load takes a moment. */
const known = new Map<string, Pick<Ride, 'minutes' | 'load' | 'zone' | 'easy' | 'effort'>>();

/** Works out load, zone and effort of a finished text. */
function finish(r: { name: string; text: string; effort: number; why: string; course?: Course }): Ride {
  let k = known.get(r.text);
  if (!k) {
    // All targets are in percent, so any FTP will do.
    const stats = planStats(expand(parseProgram(r.text)), 200);
    k = { minutes: Math.round(stats.seconds / 60), load: Math.round(stats.load), zone: stats.zone, easy: Math.round((stats.zoneSeconds[0]! + stats.zoneSeconds[1]!) / 60), effort: r.effort > 3 ? effortOf(r.text, r.effort) : r.effort };
    if (known.size > 2000) known.clear();
    known.set(r.text, k);
  }
  return { ...r, ...k };
}

const WARM = 10;
const COOL = 5;
/** A few short efforts before anything at threshold or above. */
const PRIMER = '2x 1m 95%, 1m 50%';

/** Puts a warm-up, the main part and a cool-down together, and fills up with easy riding. */
function compose(name: string, main: string[], mainMinutes: number, minutes: number, o: { primer: boolean; effort: number; why: string }): Ride {
  const fixed = WARM + (o.primer ? 4 : 0) + mainMinutes + COOL;
  const spare = Math.max(0, Math.round(minutes - fixed));
  const easy = spare >= 12 ? spare : 0;
  const warm = WARM + (easy ? 0 : Math.min(5, spare));
  const cool = COOL + (easy ? 0 : Math.max(0, spare - 5));
  return finish({
    name,
    effort: o.effort,
    why: o.why,
    text: [`${min(warm)} 45-75%`, ...(o.primer ? [PRIMER] : []), ...main, ...(easy ? [`${min(easy)} 65% @88`] : []), `${min(cool)} 55-40%`].join('\n'),
  });
}

/** The hardest entry up to `level` that fits into `room` minutes, or the first with fewer repetitions. */
function pick(list: readonly (readonly number[])[], level: number, room: number, length: (x: readonly number[]) => number): number[] {
  for (let i = Math.min(level, list.length - 1); i >= 0; i--) if (length(list[i]!) <= room) return [...list[i]!];
  const first = [...list[0]!];
  while (first[0]! > 2 && length(first) > room) first[0]!--;
  return first;
}

export interface HardOptions {
  family: Family;
  /** How far the rider has got in this family. */
  level: number;
  /** Time there is, in minutes. */
  most: number;
  goal: Pick<Goal, 'race' | 'course'>;
  /** Use all of that time, with easy riding after the intervals. */
  fill?: boolean;
}

const LABEL: Record<Exclude<Family, 'micro' | 'overunder'>, string> = { tempo: 'Tempo', sweetspot: 'Sweet spot', threshold: 'Threshold', vo2: 'VO2 max', race: 'Race pace' };

/** Up to so many minutes, intervals make do with a shorter warm-up. */
const SHORT = 30;

/**
 * Intervals for little time: one block in 20 minutes, two in half an hour. Above threshold these are 30 s hard and
 * 15 s easy, which brought cyclists more than long intervals did (Rønnestad and others, 2015).
 */
function squeezed({ family, level, most, goal }: HardOptions): Ride {
  const two = most >= 26;
  const cool = two ? 4 : 3;
  const room = most - cool - (two ? 7 : 5);
  const above = family === 'vo2' || family === 'micro';
  let name: string;
  let main: string;
  let length: number;
  if (above) {
    const rest = two ? 3 : 1;
    const reps = Math.max(6, Math.min(13, (two ? 8 : 10) + level, Math.floor((room / (two ? 2 : 1) - rest) / 0.75)));
    const set = `${reps}x (30s 118% @100, 15s 50%), ${min(rest)} 50%`;
    name = `30/15s ${two ? 2 : 1} x ${reps}`;
    main = two ? `2x (${set})` : set;
    length = (reps * 0.75 + rest) * (two ? 2 : 1);
  } else {
    const kind = family === 'overunder' ? 'threshold' : family;
    const rest = two ? 2 : 1;
    const work = Math.max(4, Math.floor(room / 2) - rest);
    const percent = { tempo: 84, sweetspot: 90, threshold: 100, race: goal.race.percent }[kind];
    name = `${LABEL[kind]} 2 x ${work}`;
    main = `2x ${min(work)} ${percent}% @90, ${min(rest)} 50%`;
    length = 2 * (work + rest);
  }
  return finish({ name, effort: above ? 6 : 5, why: WHY[family], text: [`${min(Math.max(4, most - cool - length))} 45-80%`, main, `${min(cool)} 55-40%`].join('\n') });
}

/** Minutes at race effort on the road of the race, step by step. */
const RACE_ROAD = [40, 50, 60, 70, 80, 90, 100, 110] as const;

/** Hard rides. If the road of the race is known, its climbs are where the work is done. */
export function hardRide(o: HardOptions): Ride {
  const road = o.goal.course && routeOf(o.goal.course.route);
  if (!road) return intervals(o);
  const { who } = o.goal.course!;
  if (o.family === 'race' && o.most >= 40) {
    // From climb to climb: each step starts at the foot of another one.
    const climbs = longClimbs(road);
    const minutes = o.fill ? o.most : Math.min(o.most, RACE_ROAD[Math.min(o.level, RACE_ROAD.length - 1)]! + WARM + COOL);
    const { name, text, course } = stretchRide(road, who, { km: Math.max(0, climbs[o.level % climbs.length]!.from - 0.3), percent: o.goal.race.percent, minutes });
    return finish({ name, text, course, effort: 5, why: WHY.race });
  }
  const ride = intervals(o);
  const course = o.family === 'race' ? undefined : onClimbs(ride.text!, road, who);
  return course ? { ...ride, course } : ride;
}

function intervals(o: HardOptions): Ride {
  const { level, most, goal } = o;
  let { family } = o;
  if (most <= SHORT) return squeezed(o);
  const time = (needed: number) => (o.fill ? Math.max(most, needed) : needed);
  // These two need some time to make sense.
  if ((family === 'micro' && most < 40) || (family === 'overunder' && most < 48)) family = 'threshold';
  const why = WHY[family];
  if (family === 'micro') {
    const room = most - WARM - COOL - 4;
    const [sets, reps] = pick(MICRO, level, room, ([s, r]) => s! * (r! * 0.75 + 4)) as [number, number];
    const length = sets * (reps * 0.75 + 4);
    return compose(`30/15s ${sets} x ${reps}`, [`${sets}x (${reps}x (30s 118% @100, 15s 50%), 4m 50%)`], length, time(Math.ceil(length) + WARM + COOL + 4), { primer: true, effort: 7, why });
  }
  if (family === 'overunder') {
    const room = most - WARM - COOL - 4;
    const [sets, reps] = pick(OVERUNDER, level, room, ([s, r]) => s! * (r! * 3 + 5)) as [number, number];
    const length = sets * (reps * 3 + 5);
    return compose(`Over-unders ${sets} x ${reps * 3}`, [`${sets}x (${reps}x (2m 92%, 1m 107%), 5m 50%)`], length, time(length + WARM + COOL + 4), { primer: true, effort: 7, why });
  }
  const race = goal.race.percent;
  const list: readonly (readonly number[])[] =
    family === 'tempo'
      ? TEMPO
      : family === 'sweetspot'
        ? SWEETSPOT
        : family === 'threshold'
          ? THRESHOLD
          : family === 'vo2'
            ? VO2
            : (race >= 95 ? RACE_SPRINT : race >= 87 ? RACE_SHORT : RACE_LONG).map((x) => [...x, race]);
  const primer = most >= 50 && (family === 'threshold' || family === 'vo2' || (family === 'race' && race >= 87));
  const room = most - WARM - COOL - (primer ? 4 : 0);
  const total = ([n, w, r]: readonly number[]) => n! * (w! + r!);
  let set = pick(list, level, room, total) as [number, number, number, number];
  if (total(set) > room) set = [...SMALL[family], list[0]![3]!];
  const [reps, work, rest, percent] = set;
  const length = reps * (work + rest);
  const cue = { tempo: '@88', sweetspot: '@90', threshold: '@92', vo2: '@98', race: '@88' }[family];
  const effort = { tempo: 6, sweetspot: 6, threshold: 7, vo2: 8, race: race >= 87 ? 7 : 5 }[family];
  return compose(`${LABEL[family]} ${reps} x ${work}`, [`${reps}x ${min(work)} ${percent}% ${cue}, ${min(rest)} ${family === 'race' && race < 87 ? 58 : 50}%`], length, time(length + WARM + COOL + (primer ? 4 : 0)), { primer, effort, why });
}

const LISTS: Partial<Record<Family, readonly (readonly number[])[]>> = { tempo: TEMPO, sweetspot: SWEETSPOT, threshold: THRESHOLD, vo2: VO2, micro: MICRO, overunder: OVERUNDER.map(([n, r]) => [n, r * 3]) };

/** Which intervals a ride has and how far up their ladder they are, by its name: -1 if they aren't on it. Null for everything else. */
export function rungFrom(name: string): [family: Family, level: number] | null {
  const m = /^(.+?) (\d+) x (\d+)$/.exec(name);
  if (!m) return null;
  const family = m[1] === '30/15s' ? 'micro' : m[1] === 'Over-unders' ? 'overunder' : (Object.entries(LABEL).find(([, l]) => l === m[1])?.[0] as Family | undefined);
  if (!family) return null;
  return [family, LISTS[family]?.findIndex(([n, w]) => n === Number(m[2]) && w === Number(m[3])) ?? -1];
}

/** Everything a plan needs to know about a ride that it hasn't made itself. */
export const described = (name: string, text: string, why: string): Ride => {
  const effort = effortOf(text, 2);
  return finish({ name, text, why, effort: Math.max(effort, 2) });
};

/** How hard easy riding is, in percent of FTP. */
const EASY: Record<StyleId, number> = { steady: 66, polarized: 61, compact: 68 };

/** Steady riding, in a few flavours so that weeks don't look the same. */
export function easyRide(minutes: number, turn: number, style: StyleId): Ride {
  const p = EASY[style];
  const why = 'Talking pace';
  const m = Math.max(20, Math.round(minutes));
  const warm = m >= 60 ? 10 : 6;
  const cool = m >= 60 ? 8 : 5;
  const body = m - warm - cool;
  const flavour = body >= 24 ? turn % 3 : 0;
  let main: string[];
  let name = 'Endurance';
  if (flavour === 1) {
    const n = Math.floor(body / 12);
    main = [`${n}x 10m ${p}% @85, 2m ${p}% @105 "Fast legs"`, ...(body - n * 12 ? [`${min(body - n * 12)} ${p - 1}%`] : [])];
    name = 'Endurance, fast legs';
  } else if (flavour === 2) {
    const third = Math.floor(body / 3);
    main = [`${min(third)} ${p - 4}% @85`, `${min(third)} ${p}% @88`, `${min(body - 2 * third)} ${p + 5}% @90`];
    name = 'Endurance, building';
  } else main = [`${min(body)} ${p}% @88`];
  return finish({ name, effort: 3, why, text: [`${min(warm)} 45-65%`, ...main, `${min(cool)} 60-45%`].join('\n') });
}

export const recoveryRide = (minutes: number): Ride =>
  finish({
    name: 'Easy spin',
    effort: 2,
    why: 'Recovery',
    text: [`5m 40-50%`, `${min(Math.max(10, Math.round(minutes) - 10))} 52% @90`, `5m 50-40%`].join('\n'),
  });

/** Where the long rides of the first weeks go when it isn't the road of the race. */
const ELSEWHERE = ['thunersee', 'emmental', 'zurichsee'] as const;

/**
 * The long ride on the road of the race. In the first weeks every other one goes elsewhere. Then they start where the
 * race does, or end where its lap ends, so that every climb gets its turn.
 */
function longRoad(m: number, phase: Phase, goal: Goal, style: StyleId, turn: number, like?: Course): Ride {
  const { route, who } = goal.course!;
  const base = phase === 'base';
  const p = EASY[style];
  const percent = base || phase === 'taper' ? p - 2 : phase === 'peak' ? Math.max(p + 1, goal.race.percent - 2) : p;
  const road = routeOf(like?.route ?? (base && turn % 2 ? ELSEWHERE[(turn >> 1) % ELSEWHERE.length]! : route)) ?? routeOf(route)!;
  const back = !like && road.loop && (base ? turn % 4 === 2 : turn % 2 === 1);
  const { name, text, course } = stretchRide(road, who, { km: back ? road.km : 0, back, percent, minutes: m });
  return finish({ name, text, course, effort: base ? 4 : 5, why: phase === 'peak' ? 'Endurance, close to race effort' : 'Endurance' });
}

/** The long ride of the week. Closer to the event, blocks at race effort move in. `like`: the road of the ride it is made from. */
export function longRide(minutes: number, phase: Phase, goal: Goal, style: StyleId, turn = 0, like?: Course): Ride {
  const m = Math.max(25, Math.floor(minutes / 5) * 5);
  if (goal.course && m >= 45) return longRoad(m, phase, goal, style, turn, like);
  const warm = m >= 90 ? 15 : 10;
  const cool = m >= 90 ? 10 : 5;
  let body = m - warm - cool;
  const lines: string[] = [];
  const race = goal.race.percent;
  const steady = race < 87;
  const p = EASY[style] - 1;
  // Polarized plans keep long rides easy until the last weeks, short ones use them for race effort early on.
  const [early, late] = steady ? (style === 'compact' ? [0.45, 0.6] : style === 'polarized' ? [0, 0.4] : [0.3, 0.45]) : style === 'compact' ? [0.3, 0.35] : style === 'polarized' ? [0, 0.2] : [0.2, 0.25];
  const share = !goal.event ? 0 : phase === 'peak' ? late : phase === 'build' ? early : 0;
  const block = steady ? (m >= 210 ? 40 : m >= 150 ? 30 : 20) : 15;
  const reps = Math.min(5, Math.round((body * share) / block));
  const percent = steady ? race : 85;
  if (reps > 0 && body - reps * (block + 10) >= 10) {
    lines.push(`${reps}x ${min(block)} ${percent}% @88${steady ? ' "Race effort, eat and drink"' : ''}, 10m 60%`);
    body -= reps * (block + 10);
  }
  const n = Math.floor(body / 30);
  if (n > 0) lines.push(`${n > 1 ? `${n}x ` : ''}25m ${p}% @88 "Drink", 5m 55% "Stand up"`);
  if (body - n * 30 > 0) lines.push(`${min(body - n * 30)} ${p}%`);
  return finish({
    name: reps === 0 ? 'Long ride' : steady ? 'Long ride with race effort' : 'Long ride with tempo',
    effort: reps > 0 ? 5 : 4,
    why: 'Endurance',
    text: [`${min(warm)} 45-65%`, ...lines, `${min(cool)} 60-45%`].join('\n'),
  });
}

/** Short and a bit sharp, for the last days before the event. */
export function openers(minutes: number): Ride {
  const m = Math.max(20, Math.min(30, minutes));
  const reps = m >= 28 ? 4 : 3;
  return finish({
    name: 'Openers',
    effort: 3,
    why: 'Wakes up your legs',
    text: [`${min(m - reps * 3 - 4)} 45-65%`, `${reps}x 1m 100% @95, 2m 50%`, `4m 50-40%`].join('\n'),
  });
}

/** A little race pace in the last week. */
export function sharpener(minutes: number, goal: Goal): Ride {
  const m = Math.max(25, Math.min(50, minutes));
  const p = Math.max(80, goal.race.percent);
  const reps = m >= 45 ? 4 : m >= 38 ? 3 : 2;
  const cool = m >= 30 ? 5 : 3;
  return finish({
    name: `Race pace ${reps} x 4`,
    effort: 5,
    why: 'Stay sharp, lose fatigue',
    text: [`${min(m - reps * 7 - cool)} 45-70%`, `${reps}x 4m ${p}% @90, 3m 50%`, `${min(cool)} 50-40%`].join('\n'),
  });
}

/** The ramp test from the library. */
export function ftpTest(): Ride {
  const w = LIBRARY.find((x) => x.id === 'ftp-ramp')!;
  return { name: w.name, minutes: 25, load: 30, effort: 9, zone: 5, easy: 10, why: 'Sets your FTP', text: w.text, test: 'ramp' };
}

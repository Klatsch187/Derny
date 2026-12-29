import { durationText } from '../workout/format';
import { expand, parseProgram } from '../workout/parse';
import type { Course, Workout } from '../workout/types';
import { paced, percentFor, reach, roadSeconds, speedOn, type Level, type Piece, type Who } from './pace';
import { climbsIn, routeOf, ROUTES, slopeOf, type Route } from './road';

/**
 * Turns roads into workouts. Every part of a road gets the watts that make sense on its slope, and takes as long as it
 * takes this rider with these watts.
 */

export interface RoadRide {
  text: string;
  course: Course;
  pieces: Piece[];
}

/** Turns a minute on steep roads take more strength and fewer of them. */
const cue = (slope: number) => (slope >= 0.055 ? ' @76' : slope >= 0.03 ? ' @82' : '');
const DRINK = 1200; // s
const round = (km: number) => Math.round(km * 1000) / 1000;

/** The text for a road with its warm-up and cool-down, in seconds. */
function written(r: Route, pieces: Piece[], warm: number, cool: number): RoadRide {
  let since = 0;
  const long = pieces.reduce((a, p) => a + p.seconds, 0) > 3000;
  // A climb is announced where it really begins to go up.
  const climbs = new Map(climbsIn(r, pieces[0]!.from, pieces.at(-1)!.to).map((c) => [pieces.find((p) => p.to > c.from + 0.05 && p.slope >= c.up / (c.to - c.from) / 2000), c.name]));
  const lines = pieces.map((p) => {
    const climb = climbs.get(p);
    // Best where it is flat, but on a pass that never comes.
    const drink = long && !climb && since >= DRINK * (p.slope < 0.02 && p.slope > -0.03 ? 1 : 1.3);
    if (drink) since = 0;
    since += p.seconds;
    return `${durationText(p.seconds)} ${p.percent}%${cue(p.slope)}${climb ? ` "Climb to ${climb}"` : drink ? ' "Drink"' : ''}`;
  });
  return {
    text: [...(warm ? [`${durationText(warm)} 45-65%`] : []), ...lines, ...(cool ? [`${durationText(cool)} 55-40%`] : [])].join('\n'),
    course: { route: r.id, legs: [...(warm ? [null] : []), ...pieces.map((p): [number, number] => [round(p.from), round(p.to)]), ...(cool ? [null] : [])] },
    pieces,
  };
}

/* ---------- riding them ---------- */

/** The road of a workout with its steps, or null if it has none or they don't belong together. */
export function roadOf(course: Course | undefined, steps: number): { route: Route; legs: Course['legs']; timed: boolean } | null {
  const route = course && course.legs.length === steps ? routeOf(course.route) : null;
  return route && { route, legs: course!.legs, timed: !!course!.timed };
}

/** "Up 6%", for a part that is ridden at one power. */
export function slopeName(r: Route, [from, to]: readonly [number, number]): string {
  const s = Math.round(slopeOf(r, from, to) * 100);
  return s > 0 ? `Up ${s}%` : s < 0 ? `Down ${-s}%` : 'Flat';
}

/* ---------- roads to pick ---------- */

/** Roads are workouts too. Their ids say how: `route:thun:steady` for a whole one, `route:thun:race:41.4-70.3` for a part. */
export const ROUTE = 'route:';

export interface Chosen {
  route: Route;
  level: Level;
  from: number;
  to: number;
}

export const routeId = (p: { route: Pick<Route, 'id' | 'km'>; level: Level; from?: number; to?: number }) => {
  const [from, to] = [round(p.from ?? 0), round(p.to ?? p.route.km)];
  return `${ROUTE}${p.route.id}:${p.level}${from === 0 && to === round(p.route.km) ? '' : `:${from}-${to}`}`;
};

export function chosenOf(id: string | null): Chosen | null {
  const m = /^route:([a-z]+):(easy|steady|hard|race)(?::([\d.]+)-([\d.]+))?$/.exec(id ?? '');
  const route = m && routeOf(m[1]!);
  if (!route) return null;
  const from = Number(m[3] ?? 0);
  const to = Number(m[4] ?? route.km);
  return to - from >= 1 && to <= route.km * (route.loop ? 3 : 1) + 0.01 ? { route, level: m[2] as Level, from, to } : null;
}

/** Parts that make a good workout of their own. */
const PARTS: Record<string, readonly (readonly [from: number, to: number, name: string])[]> = {
  thun: [
    [0, 21.3, 'Zwieselberg'],
    [41.4, 70.3, 'Riggisberg'],
    [70.3, 89.612, 'Stockental'],
  ],
};

/** What can be ridden of a road: laps, if it is one, and parts. */
export function choices(r: Route): { name: string; from: number; to: number }[] {
  const laps = r.loop ? Math.min(3, Math.floor(181 / r.km)) : 1;
  return [
    ...Array.from({ length: laps }, (_, i) => ({ name: r.loop ? `${i + 1} ${i ? 'laps' : 'lap'}` : 'All of it', from: 0, to: r.km * (i + 1) })),
    ...(PARTS[r.id] ?? []).map(([from, to, name]) => ({ name, from, to })),
  ];
}

/** "Ironman Thun, 1 lap" */
export function nameOf(r: Route, from: number, to: number): string {
  const same = (a: number, b: number) => Math.abs(a - b) < 0.02;
  const c = choices(r).find((x) => same(x.from, from) && same(x.to, to));
  // With a single lap only the race needs to say so: there it is half of the way.
  return !c ? `${r.name}, km\u00a0${Math.round(from)}–${Math.round(to)}` : same(to, r.km) && from === 0 && r.id !== 'thun' ? r.name : `${r.name}, ${c.name}`;
}

/** A workout ends after twelve hours. */
const LONGEST = 11.5 * 3600;

export function roadRide({ route: r, level, from, to }: Chosen, who: Who): RoadRide {
  let percent = percentFor(level, r, from, to, who);
  // Only a very light rider on a very long road ever gets there.
  while (roadSeconds(r, from, to, percent, who) > LONGEST * 0.95 && percent < 100) percent *= 1.05;
  const pieces = paced(r, from, to, percent, who);
  // Long roads are their own warm-up.
  const long = pieces.reduce((a, p) => a + p.seconds, 0) > 6000;
  return written(r, pieces, long || level === 'easy' ? 300 : level === 'hard' ? 600 : 480, 300);
}

const made = new Map<string, Workout>();

export function routeWorkout(id: string, who: Who): Workout | null {
  const p = chosenOf(id);
  if (!p) return null;
  const key = [id, who.ftp, who.kg, who.position, who.fade.toFixed(3)].join('|');
  let w = made.get(key);
  if (!w) {
    const { text, course } = roadRide(p, who);
    w = { id, name: nameOf(p.route, p.from, p.to), description: p.route.about, text, course, builtin: true, createdAt: 0, updatedAt: 0 };
    if (made.size > 200) made.clear();
    made.set(key, w);
  }
  return w;
}

/** Every road once: the one of the race first, the others from short to long. */
export function roads(who: Who): Workout[] {
  const list = ROUTES.map((route) => routeWorkout(routeId({ route, level: route.id === 'thun' ? 'race' : 'steady' }), who)!);
  const minutes = new Map(list.map((w) => [w, w.course!.route === 'thun' ? 0 : expand(parseProgram(w.text)).at(-1)!.end]));
  return list.sort((a, b) => minutes.get(a)! - minutes.get(b)!);
}

/* ---------- roads in a plan ---------- */

const COOL = 300;

/** A stretch of the road that takes `minutes` with everything around it. Starts at `km`, or ends there. */
export function stretchRide(r: Route, who: Who, o: { km: number; back?: boolean; percent: number; minutes: number }): RoadRide & { name: string } {
  const total = Math.round(o.minutes) * 60;
  // Long rides warm up on the road.
  const warm = total >= 5400 ? 240 : 540;
  let seconds = (total - warm - COOL) * 0.99;
  let pieces: Piece[] = [];
  let road = Infinity;
  // How long it really takes is only known once the watts are.
  for (let i = 0; i < 5 && road > total - warm - COOL; i++) {
    let end = reach(r, o.km, seconds, o.percent, who, o.back);
    let start = o.km;
    // Back over the start of the first lap: then it is the second one that ends here.
    while (o.back && end < 0) (end += r.km), (start += r.km);
    pieces = o.back ? paced(r, end, start, o.percent, who) : paced(r, start, end, o.percent, who);
    road = pieces.reduce((a, p) => a + p.seconds, 0);
    seconds *= Math.min(0.995, (total - warm - COOL) / road);
  }
  return { ...written(r, pieces, Math.max(120, total - road - COOL), COOL), name: nameOf(r, pieces[0]!.from, pieces.at(-1)!.to) };
}

/** Climbs that are long enough for intervals. */
const LONG = 100; // m

export const longClimbs = (r: Route) => r.climbs.filter((c) => c.up >= LONG).sort((a, b) => b.up - a.up);

/**
 * Lays the hard parts of intervals onto the climbs of a road, each so that it ends on top. The intervals stay as they
 * are; what changes is that the rider knows the climbs by the day of the race.
 */
export function onClimbs(text: string, r: Route, who: Who): Course | undefined {
  const steps = expand(parseProgram(text));
  const percent = (s: (typeof steps)[number]) => (s.load.unit === 'ftp' && s.load.from === s.load.to ? s.load.from : 0);
  const hard = steps.filter((s) => percent(s) >= 80 && s.duration >= 360);
  const climbs = longClimbs(r)
    .slice(0, hard.length)
    .sort((a, b) => a.from - b.from);
  if (!climbs.length) return undefined;
  let i = 0;
  const legs = steps.map((s): Course['legs'][number] => {
    if (!hard.includes(s)) return null;
    const top = climbs[i++ % climbs.length]!.to;
    const watts = (percent(s) / 100) * who.ftp;
    let km = top;
    for (let left = s.duration; left > 0; km -= 0.1) left -= 100 / speedOn(watts, slopeOf(r, km - 0.1, km), who);
    return [round(km), top];
  });
  return { route: r.id, legs, timed: true };
}

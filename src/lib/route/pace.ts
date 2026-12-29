import { share } from '../fitness/curve';
import { DOWN, dragOf, effortOn, slopeTime, speedAt, type Racer, type Slopes } from '../fitness/race';
import { slopeOf, type Route } from './road';

/** How hard to ride which part of a road, and how long that takes. The rule for it is `effortOn` in fitness/race.ts. */

/** What decides how fast somebody rides. */
export type Who = Pick<Racer, 'ftp' | 'kg' | 'position' | 'fade'>;

/** A part of a road that is ridden at one power. */
export interface Piece {
  from: number; // km
  to: number;
  slope: number;
  percent: number; // of FTP
  seconds: number;
}

/** Metres per second at a power, on a slope. */
export const speedOn = (watts: number, slope: number, who: Pick<Who, 'kg' | 'position'>) => Math.min(DOWN, speedAt(Math.max(0, watts), slope, who.kg, dragOf(who)));

/** Close enough to see every ramp, and long enough that a metre more or less in the heights doesn't matter. */
const CELL = 0.2; // km
/** Nobody wants a new target every minute. */
const SHORTEST = 75; // s
const USUAL = 240; // s
/** Long climbs are easier to ride bit by bit. */
const LONGEST = 720; // s

interface Part {
  cells: { km: number; slope: number }[];
  seconds: number;
  effort: number;
}

const secondsOf = (cells: Part['cells'], watts: number, who: Who) => cells.reduce((a, c) => a + (c.km * 1000) / speedOn(watts, c.slope, who), 0);

function cellsOf(r: Route, from: number, to: number): Part['cells'] {
  const n = Math.max(1, Math.round((to - from) / CELL));
  const km = (to - from) / n;
  return Array.from({ length: n }, (_, i) => ({ km, slope: slopeOf(r, from + km * i, from + km * (i + 1)) }));
}

/** Puts neighbours together that are ridden nearly alike, until the parts are few and long enough. */
function join(parts: Part[]): Part[] {
  const out = [...parts];
  const most = Math.max(4, Math.round(out.reduce((a, p) => a + p.seconds, 0) / USUAL));
  /** What is lost by treating a part and the next one as one. What is too short can't stay alone. */
  const cost = (i: number) => {
    const [a, b] = [out[i]!, out[i + 1]!];
    const lost = ((a.seconds * b.seconds) / (a.seconds + b.seconds)) * (a.effort - b.effort) ** 2;
    return a.seconds < SHORTEST || b.seconds < SHORTEST ? lost - 1e6 : lost;
  };
  const costs = out.slice(1).map((_, i) => cost(i));
  while (costs.length) {
    let i = 0;
    for (let j = 1; j < costs.length; j++) if (costs[j]! < costs[i]!) i = j;
    // A part of two minutes that is ridden 4% harder or easier than the next is worth its own target.
    if (out.length <= most && costs[i]! > 60 * 0.04 ** 2) break;
    const [a, b] = [out[i]!, out[i + 1]!];
    const seconds = a.seconds + b.seconds;
    out.splice(i, 2, { cells: [...a.cells, ...b.cells], seconds, effort: (a.effort * a.seconds + b.effort * b.seconds) / seconds });
    costs.splice(i, 1);
    if (i > 0) costs[i - 1] = cost(i - 1);
    if (i < costs.length) costs[i] = cost(i);
  }
  return out;
}

const partOf = (cells: Part['cells'], watts: number, who: Who): Part => ({ cells, seconds: secondsOf(cells, watts, who), effort: cells.reduce((a, c) => a + effortOn(c.slope), 0) / cells.length });

/** Cuts a part that takes too long where the road changes most. */
function cut(p: Part, watts: number, who: Who): Part[] {
  const n = p.cells.length;
  if (p.seconds <= LONGEST || n < 4) return [p];
  const mean = (list: Part['cells']) => list.reduce((a, c) => a + c.slope, 0) / list.length;
  let best = n >> 1;
  let most = -1;
  for (let i = Math.ceil(n * 0.3); i <= n * 0.7; i++) {
    const change = Math.abs(mean(p.cells.slice(0, i)) - mean(p.cells.slice(i)));
    if (change > most) (most = change), (best = i);
  }
  return [p.cells.slice(0, best), p.cells.slice(best)].flatMap((cells) => cut(partOf(cells, watts, who), watts, who));
}

/** Normalized power of parts that are each longer than its window of 30 s. */
const normalized = (list: { seconds: number; effort: number }[]) => (list.reduce((a, p) => a + p.effort ** 4 * p.seconds, 0) / list.reduce((a, p) => a + p.seconds, 0)) ** 0.25;

/** A road in parts of steady power, whose normalized power is `percent` of FTP. */
export function paced(r: Route, from: number, to: number, percent: number, who: Who): Piece[] {
  const watts = (p: number) => (p / 100) * who.ftp;
  const parts = join(cellsOf(r, from, to).map((c) => partOf([c], watts(percent * effortOn(c.slope)), who))).flatMap((p) => cut(p, watts(percent), who));
  let flat = percent;
  for (let i = 0; i < 4; i++) {
    for (const p of parts) p.seconds = secondsOf(p.cells, watts(flat * p.effort), who);
    flat = percent / normalized(parts);
  }
  let km = from;
  return parts.map((p, i) => {
    const length = p.cells.reduce((a, c) => a + c.km, 0);
    const start = km;
    km = i === parts.length - 1 ? to : km + length;
    const of = Math.max(30, Math.round(flat * p.effort));
    return { from: start, to: km, slope: slopeOf(r, start, km), percent: of, seconds: Math.max(5, Math.round(secondsOf(p.cells, watts(of), who))) };
  });
}

/** About how many seconds a road takes with this normalized power. */
export const roadSeconds = (r: Route, from: number, to: number, percent: number, who: Who): number =>
  slopeTime(cellsOf(r, from, to).map((c) => [c.slope, c.km * 1000] as const), (percent / 100) * who.ftp, who.kg, dragOf(who));

/** Goes along the road from a place until the time is up, or back from it, and says where that is. */
export function reach(r: Route, km: number, seconds: number, percent: number, who: Who, back = false): number {
  const step = back ? -CELL : CELL;
  let left = seconds;
  while (r.loop || (km + step > 0 && km + step < r.km)) {
    const slope = back ? slopeOf(r, km + step, km) : slopeOf(r, km, km + step);
    const took = (CELL * 1000) / speedOn((percent / 100) * effortOn(slope) * who.ftp, slope, who);
    if (took >= left) return km + step * (left / took);
    left -= took;
    km += step;
  }
  return back ? 0 : r.km;
}

export type Level = 'easy' | 'steady' | 'hard' | 'race';

/** As a share of what the rider could just hold for the time that the road takes, and never above this percent of FTP. */
const LEVELS: Record<Exclude<Level, 'race'>, readonly [share: number, most: number]> = { easy: [0.74, 68], steady: [0.83, 86], hard: [0.94, 98] };
/** The same as the plans for this race have, see goals.ts. */
export const RACE = 70;

/** The normalized power for a level, in percent of FTP. The longer the road takes, the less it is. */
export function percentFor(level: Level, r: Route, from: number, to: number, who: Who): number {
  if (level === 'race') return RACE;
  const [part, most] = LEVELS[level];
  let percent = most;
  for (let i = 0; i < 10; i++) percent = (percent + Math.min(most, 100 * part * share(roadSeconds(r, from, to, percent, who), who.fade))) / 2;
  return percent;
}

/** How many metres a road has of every slope, in steps of half a percent. Enough to know how long it takes. */
export function slopesOf(r: Route, laps = 1): Slopes {
  const metres = new Map<number, number>();
  for (const c of cellsOf(r, 0, r.km)) {
    const slope = Math.round(c.slope * 200) / 200;
    metres.set(slope, (metres.get(slope) ?? 0) + c.km * 1000 * laps);
  }
  return [...metres];
}

/** Seconds from the start of the first part to a place on the road. */
export function secondsTo(pieces: Piece[], km: number): number {
  let sum = 0;
  for (const p of pieces) {
    if (km <= p.from) break;
    sum += p.seconds * Math.min(1, (km - p.from) / (p.to - p.from));
  }
  return sum;
}

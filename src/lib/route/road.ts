import { DATA, type RouteData } from './data';

/** Roads to ride: where they go and how steep they are. Distances are in kilometres, heights in metres. */

export interface Climb {
  from: number;
  to: number;
  up: number;
  /** The village or pass on top. */
  name: string;
}

export interface Route extends Omit<RouteData, 'line' | 'heights' | 'climbs'> {
  /** Latitude and longitude of the points of the line, and how far along the road each is. */
  line: [lat: number, lon: number][];
  at: number[];
  /** At equal distances from the start to the end. */
  heights: number[];
  /** Metres of climbing from the start to the end. */
  up: number;
  /** Ends where it starts, so it can be ridden more than once. */
  loop: boolean;
  climbs: Climb[];
}

/** Reads numbers from an encoded polyline: https://developers.google.com/maps/documentation/utilities/polylinealgorithm */
export function decode(s: string): number[] {
  const out: number[] = [];
  let value = 0;
  let shift = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i) - 63;
    value |= (c & 0x1f) << shift;
    shift += 5;
    if (c >= 0x20) continue;
    out.push(value & 1 ? ~(value >> 1) : value >> 1);
    value = shift = 0;
  }
  return out;
}

const DEGREE = 111.195; // km
const between = ([a, b]: [number, number], [c, d]: [number, number]) => Math.hypot(a - c, (b - d) * Math.cos((a * Math.PI) / 180)) * DEGREE;

/** Metres of climbing. Bumps of less than a metre are as likely in the numbers as in the road. */
export function climbing(heights: number[]): number {
  let up = 0;
  let low = heights[0] ?? 0;
  for (const h of heights) {
    if (h > low + 1) up += h - low;
    if (h > low + 1 || h < low) low = h;
  }
  return up;
}

function read(d: RouteData): Route {
  const raw = decode(d.line);
  const line: Route['line'] = [];
  for (let i = 0, a = 0, b = 0; i < raw.length; i += 2) line.push([(a += raw[i]!) / 1e5, (b += raw[i + 1]!) / 1e5]);
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + between(line[i - 1]!, line[i]!));
  // Corners that are cut make the line a little shorter than the road.
  const k = d.km / at.at(-1)!;
  let sum = 0;
  const heights = decode(d.heights).map((x) => (sum += x) / 10);
  const r: Route = { ...d, line, at: at.map((x) => x * k), heights, up: Math.round(climbing(heights)), loop: between(line[0]!, line.at(-1)!) < 0.2, climbs: [] };
  return { ...r, climbs: d.climbs.map(([from, to, name]) => ({ from, to, name, up: heightAt(r, to) - heightAt(r, from) })) };
}

export const ROUTES: Route[] = DATA.map(read);
export const routeOf = (id: string): Route | null => ROUTES.find((r) => r.id === id) ?? null;

/** Where a kilometre is on the road. After the end of a lap comes the next one. */
function onRoad(r: Route, km: number): number {
  const x = r.loop && (km > r.km || km < 0) ? km - Math.floor(km / r.km) * r.km : km;
  return Math.min(r.km, Math.max(0, x));
}

export function heightAt(r: Route, km: number): number {
  const x = (onRoad(r, km) / r.km) * (r.heights.length - 1);
  const i = Math.min(r.heights.length - 2, Math.floor(x));
  return r.heights[i]! + (r.heights[i + 1]! - r.heights[i]!) * (x - i);
}

/** Metres up per metre of road between two places; negative downhill. */
export const slopeOf = (r: Route, from: number, to: number) => (heightAt(r, to) - heightAt(r, from)) / Math.max(1, (to - from) * 1000);

/** The slope around a place. */
export function slopeAt(r: Route, km: number, reach = 0.15): number {
  return r.loop ? slopeOf(r, km - reach / 2, km + reach / 2) : slopeOf(r, Math.max(0, km - reach / 2), Math.min(r.km, km + reach / 2));
}

export function pointAt(r: Route, km: number): [lat: number, lon: number] {
  const x = onRoad(r, km);
  let lo = 0;
  let hi = r.at.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (r.at[mid]! <= x) lo = mid;
    else hi = mid;
  }
  const t = Math.min(1, Math.max(0, (x - r.at[lo]!) / (r.at[hi]! - r.at[lo]! || 1)));
  const [a, b] = [r.line[lo]!, r.line[hi]!];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** The laps that a stretch touches: 0 for the first one. */
function laps(r: Route, from: number, to: number): number[] {
  if (!r.loop) return [0];
  const first = Math.floor(from / r.km);
  return Array.from({ length: Math.max(1, Math.ceil(to / r.km - 1e-6) - first) }, (_, i) => first + i);
}

/** The line between two places, for drawing. */
export function stretch(r: Route, from: number, to: number): [lat: number, lon: number][] {
  const out = [pointAt(r, from)];
  for (const lap of laps(r, from, to)) {
    r.at.forEach((x, i) => {
      const km = lap * r.km + x;
      if (km > from && km < to) out.push(r.line[i]!);
    });
  }
  // The end of a lap is the start of the next one, but this stretch ends there.
  out.push(r.loop && to > from && Math.abs(to / r.km - Math.round(to / r.km)) < 1e-6 ? r.line.at(-1)! : pointAt(r, to));
  return out;
}

/** The climbs of a stretch, in every lap. Of one that has begun before, or goes on afterwards, the part in between. */
export function climbsIn(r: Route, from: number, to: number): Climb[] {
  return laps(r, from, to).flatMap((lap) =>
    r.climbs.flatMap((c) => {
      const [a, b] = [Math.max(from, lap * r.km + c.from), Math.min(to, lap * r.km + c.to)];
      return b - a > (c.to - c.from) * 0.4 ? [{ name: c.name, from: a, to: b, up: heightAt(r, b) - heightAt(r, a) }] : [];
    }),
  );
}

/** Metres of climbing on some stretches, to the nearest ten: more would pretend to know the road better than the map does. */
export function climbingOf(r: Route, ...stretches: { from: number; to: number }[]): number {
  const up = stretches.reduce((sum, { from, to }) => {
    const n = Math.max(1, Math.round((to - from) * 10));
    return sum + climbing(Array.from({ length: n + 1 }, (_, i) => heightAt(r, from + ((to - from) * i) / n)));
  }, 0);
  return Math.round(up / 10) * 10;
}

/** The village or pass that is closest. */
export function placeAt(r: Route, km: number): string {
  const x = onRoad(r, km);
  return r.places.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))[1];
}

/** The villages and passes of a stretch, in every lap. */
export const placesIn = (r: Route, from: number, to: number): [km: number, name: string][] =>
  laps(r, from, to).flatMap((lap) => r.places.flatMap(([km, name]): [number, string][] => (lap * r.km + km >= from && lap * r.km + km <= to ? [[lap * r.km + km, name]] : [])));

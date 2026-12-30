import { DATA, type RouteData } from './data';

/** Roads to ride: how high they are and how steep. Distances are in kilometres, heights in metres. */

export interface Climb {
  from: number;
  to: number;
  up: number;
  /** The village or pass on top. */
  name: string;
}

export interface Route extends Omit<RouteData, 'heights' | 'climbs' | 'loop'> {
  loop: boolean;
  /** At equal distances from the start to the end. */
  heights: number[];
  /** Metres of climbing from the start to the end. */
  up: number;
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
  let sum = 0;
  const heights = decode(d.heights).map((x) => (sum += x) / 10);
  const r: Route = { ...d, loop: !!d.loop, heights, up: Math.round(climbing(heights)), climbs: [] };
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

/** The laps that a stretch touches: 0 for the first one. */
function laps(r: Route, from: number, to: number): number[] {
  if (!r.loop) return [0];
  const first = Math.floor(from / r.km);
  return Array.from({ length: Math.max(1, Math.ceil(to / r.km - 1e-6) - first) }, (_, i) => first + i);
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

/** Metres of climbing on some stretches, to the nearest ten: more would pretend to know the road better than it was measured. */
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

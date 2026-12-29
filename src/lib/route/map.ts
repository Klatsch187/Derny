import type { Route } from './road';

/** Where things are on a map. In Web Mercator the world is a square, here 1 wide and 1 high. */

export type Point = readonly [x: number, y: number];

export const worldOf = ([lat, lon]: readonly [lat: number, lon: number]): Point => [(lon + 180) / 360, (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2];

/** How large the world has to be, in pixels, for these points to fill a box, and which point is in its middle. */
export function fit(points: Point[], width: number, height: number, room: number): { world: number; middle: Point } {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  const inside = (length: number) => Math.max(length / 2, length - 2 * room);
  return { world: Math.min(inside(width) / Math.max(1e-9, x1 - x0), inside(height) / Math.max(1e-9, y1 - y0)), middle: [(x0 + x1) / 2, (y0 + y1) / 2] };
}

const METRES = 40_075_017;
/** The size of the world at which a pixel is this many metres on the ground. */
export const worldAt = (lat: number, metres: number) => (METRES * Math.cos((lat * Math.PI) / 180)) / metres;

export interface Tile {
  z: number;
  x: number;
  y: number;
}

/**
 * The map pictures behind a box of this size. Each covers `size` pixels. They come in steps of two, so they are always
 * a bit too large, up to `sharp` pixels of theirs to one of the screen.
 */
export function tilesFor(world: number, [x, y]: Point, width: number, height: number, sharp: number): { size: number; tiles: Tile[] } {
  const z = Math.min(17, Math.max(6, Math.ceil(Math.log2((world / 256) * sharp))));
  const n = 2 ** z;
  const size = world / n;
  const from = (middle: number, length: number) => Math.max(0, Math.floor((middle * world - length / 2) / size));
  const to = (middle: number, length: number) => Math.min(n - 1, Math.floor((middle * world + length / 2) / size));
  const tiles: Tile[] = [];
  for (let ty = from(y, height); ty <= to(y, height); ty++) for (let tx = from(x, width); tx <= to(x, width); tx++) tiles.push({ z, x: tx, y: ty });
  return { size, tiles };
}

/** Who made the map of a road, and where its pictures are. They are loaded from there, so both see that somebody looks at it. */
export const mapOf = (r: Pick<Route, 'id'>) => (r.id === 'huez' ? 'IGN' : 'swisstopo');

export const tileUrl = (r: Pick<Route, 'id'>, { z, x, y }: Tile) =>
  mapOf(r) === 'IGN'
    ? `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`
    : `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/${z}/${x}/${y}.jpeg`;

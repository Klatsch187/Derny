/**
 * Geometry of the velodrome: a stadium-shaped lap that stands for a whole workout.
 *
 * Riders go anticlockwise, like on a real track, starting at the bottom centre. A position along the lap is
 * `u` from 0 to 1, measured on the inner line. `out` is the distance outwards from that line, in px.
 */

export interface Track {
  width: number;
  height: number;
  length: number;
  point(u: number, out: number): [number, number];
  /** Positions where the shape changes direction, so paths can be exact on straights and smooth in bends. */
  samples(u0: number, u1: number): number[];
}

type Piece =
  | { kind: 'line'; from: number; length: number; x: number; y: number; dx: number; dy: number; nx: number; ny: number }
  | { kind: 'arc'; from: number; length: number; cx: number; cy: number; angle: number };

export function makeTrack(width: number, height: number, inset: number): Track {
  const w = Math.max(2, width - 2 * inset);
  const h = Math.max(2, height - 2 * inset);
  const r = Math.min(w, h) / 2;
  const cx = width / 2;
  const cy = height / 2;
  const pieces: Piece[] = [];
  let at = 0;
  const line = (length: number, x: number, y: number, dx: number, dy: number, nx: number, ny: number) => {
    if (length > 0) pieces.push({ kind: 'line', from: at, length, x, y, dx, dy, nx, ny });
    at += Math.max(0, length);
  };
  // `angle` is where the bend starts; it always turns anticlockwise on screen.
  const arc = (sweep: number, x: number, y: number, angle: number) => {
    pieces.push({ kind: 'arc', from: at, length: sweep * r, cx: x, cy: y, angle });
    at += sweep * r;
  };
  const Q = Math.PI / 2;
  if (w >= h) {
    const s = w - h;
    line(s / 2, cx, cy + r, 1, 0, 0, 1);
    arc(2 * Q, cx + s / 2, cy, Q);
    line(s, cx + s / 2, cy - r, -1, 0, 0, -1);
    arc(2 * Q, cx - s / 2, cy, -Q);
    line(s / 2, cx - s / 2, cy + r, 1, 0, 0, 1);
  } else {
    const s = h - w;
    arc(Q, cx, cy + s / 2, Q);
    line(s, cx + r, cy + s / 2, 0, -1, 1, 0);
    arc(2 * Q, cx, cy - s / 2, 0);
    line(s, cx - r, cy - s / 2, 0, 1, -1, 0);
    arc(Q, cx, cy + s / 2, -2 * Q);
  }
  const length = at;

  const point = (u: number, out: number): [number, number] => {
    const d = Math.min(length, Math.max(0, u * length));
    const p = pieces.find((q) => d <= q.from + q.length + 1e-6) ?? pieces.at(-1)!;
    const along = d - p.from;
    if (p.kind === 'line') return [p.x + p.dx * along + p.nx * out, p.y + p.dy * along + p.ny * out];
    const a = p.angle - along / r;
    return [p.cx + Math.cos(a) * (r + out), p.cy + Math.sin(a) * (r + out)];
  };

  const samples = (u0: number, u1: number): number[] => {
    const a = u0 * length;
    const b = u1 * length;
    const out = [a];
    for (const p of pieces) {
      const end = p.from + p.length;
      if (end <= a || p.from >= b) continue;
      if (p.kind === 'arc') {
        const n = Math.max(1, Math.ceil(p.length / 5));
        for (let i = 0; i <= n; i++) {
          const d = p.from + (p.length * i) / n;
          if (d > a && d < b) out.push(d);
        }
      } else {
        if (p.from > a) out.push(p.from);
        if (end < b) out.push(end);
      }
    }
    out.push(b);
    return out.map((d) => d / length);
  };

  return { width, height, length, point, samples };
}

const fmt = ([x, y]: [number, number]) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** A closed band from u0 to u1. `outer` gives its height at each position. */
export function bandPath(t: Track, u0: number, u1: number, outer: (u: number) => number, inner = 0): string {
  const us = t.samples(u0, u1);
  const top = us.map((u) => fmt(t.point(u, outer(u))));
  const bottom = us.map((u) => fmt(t.point(u, inner))).reverse();
  return `M${top.join('L')}L${bottom.join('L')}Z`;
}

/** The whole lap at a constant distance from the inner line. */
export function lapPath(t: Track, out: number): string {
  return `M${t.samples(0, 1).map((u) => fmt(t.point(u, out))).join('L')}Z`;
}

/** A line along the lap. Where two points are further apart than `gap`, something was skipped, and the line starts anew. */
export function linePath(t: Track, points: { u: number; out: number }[], gap = Infinity): string {
  return points.map((p, i) => `${i && p.u - points[i - 1]!.u <= gap ? 'L' : 'M'}${fmt(t.point(p.u, p.out))}`).join('');
}

/** Percent of FTP that reaches the outer edge of the band. */
export const FULL = 160;
export const height = (percent: number, band: number) => (Math.min(FULL, Math.max(0, percent)) / FULL) * band;

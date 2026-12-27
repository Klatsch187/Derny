import type { ComponentChildren } from 'preact';
import { useMemo, useRef } from 'preact/hooks';
import { powerZone } from '../../lib/metrics/zones';
import type { Ride } from '../../lib/ride/types';
import { percentOfFtp, segmentZone } from '../../lib/workout/plan';
import type { Segment } from '../../lib/workout/types';
import { bandPath, height, lapPath, linePath, makeTrack, type Track } from '../track';

const FREE_PERCENT = 55; // how tall free riding is drawn

/** One drawn block per step: colour is its zone, height its power. */
export function blocks(track: Track, segments: Segment[], ftp: number, band: number, gap: number) {
  const total = segments.at(-1)?.end ?? 1;
  const g = gap / 2 / track.length;
  return segments.map((s) => {
    const a = s.start / total;
    const b = s.end / total;
    const pad = Math.min(g, (b - a) * 0.2);
    const from = height(percentOfFtp(s.load, 0, ftp) ?? FREE_PERCENT, band);
    const to = height(percentOfFtp(s.load, 1, ftp) ?? FREE_PERCENT, band);
    return { zone: segmentZone(s, ftp), a, b, d: bandPath(track, a + pad, b - pad, (u) => from + ((to - from) * (u - a)) / (b - a)) };
  });
}

export interface TrailPoint {
  u: number;
  percent: number;
}

export type Tone = 'dark' | 'light';

interface Props {
  segments: Segment[];
  ftp: number;
  width: number;
  height: number;
  band: number;
  /** Space between the frame and the band. */
  margin?: number;
  /** Where the rider is, 0–1. */
  at?: number | null;
  /** The rider's power right now, in percent of FTP. */
  now?: number | null;
  trail?: TrailPoint[];
  /** The zone the infield is painted in; null for a quiet, unpainted one. */
  zone: number | null;
  /** Takes the colour out of the infield: dark or light instead. */
  tone?: Tone | undefined;
  /** Animate colour changes from the rider's position. */
  flood?: boolean;
  /** Leave out the FTP line, for laps that aren't about power. */
  plain?: boolean;
  class?: string;
  children?: ComponentChildren;
}

export function Velodrome({ segments, ftp, width, height: h, band, margin = 8, at = null, now = null, trail, zone, tone, flood = false, plain = false, class: cls, children }: Props) {
  const inset = margin + band;
  const track = useMemo(() => makeTrack(width, h, inset), [width, h, inset]);
  const drawn = useMemo(() => blocks(track, segments, ftp, band, 3), [track, segments, ftp, band]);
  const bed = useMemo(() => `${lapPath(track, band)}${lapPath(track, 0)}`, [track, band]);
  const red = useMemo(() => lapPath(track, height(100, band)), [track, band]);
  if (width < 10 || h < 10) return <div class={`velo ${cls ?? ''}`} />;

  const start = [track.point(0, -3), track.point(0, band + 3)] as const;
  const rider = at === null ? null : track.point(at, height(now ?? 0, band));
  return (
    <div class={`velo ${cls ?? ''}`} style={{ width: `${width}px`, height: `${h}px` }}>
      <svg width={width} height={h} aria-hidden="true">
        <path class="velo-bed" d={bed} fill-rule="evenodd" />
        {drawn.map((b, i) => (
          <path key={i} d={b.d} fill={`var(--z${b.zone})`} opacity={at === null || b.b > at ? 1 : 0.34} />
        ))}
        {!plain && <path class="velo-red" d={red} opacity={0.9} />}
        <line x1={start[0][0]} y1={start[0][1]} x2={start[1][0]} y2={start[1][1]} stroke="var(--chalk)" stroke-width="3" />
        {trail && trail.length > 1 && <path class="velo-trail" d={linePath(track, trail.map((p) => ({ u: p.u, out: height(p.percent, band) })), at === null ? undefined : 0.02)} />}
        {rider && <circle cx={rider[0]} cy={rider[1]} r={Math.max(6, band * 0.22)} fill="var(--chalk)" stroke="var(--asphalt)" stroke-width="3.5" />}
      </svg>
      <Infield inset={inset + 5} zone={zone} tone={tone} flood={flood} rider={rider} width={width} height={h}>
        {children}
      </Infield>
    </div>
  );
}

export const paint = (zone: number | null, tone?: Tone) => (tone === 'dark' ? 'var(--ink)' : tone === 'light' ? 'var(--chalk)' : zone === null ? 'var(--bank)' : `var(--z${zone})`);

export function Infield(p: { inset: number; zone: number | null; tone?: Tone | undefined; flood: boolean; rider: readonly [number, number] | null; width: number; height: number; children?: ComponentChildren }) {
  // Remember the previous colour so the new one can wash over it.
  const now = paint(p.zone, p.tone);
  const colours = useRef({ from: now, to: now, n: 0, x: '50%', y: '100%' });
  const c = colours.current;
  if (c.to !== now) {
    colours.current = {
      from: c.to,
      to: now,
      n: c.n + 1,
      x: p.rider ? `${p.rider[0] - p.inset}px` : '50%',
      y: p.rider ? `${p.rider[1] - p.inset}px` : '100%',
    };
  }
  const k = colours.current;
  const dim = p.tone ? p.tone === 'dark' : p.zone === null || p.zone === 0;
  return (
    <div class="infield" data-dim={dim ? '' : undefined} style={{ inset: `${p.inset}px`, '--fill': p.flood ? k.from : now }}>
      {p.flood && <div key={k.n} class="infield-flood" style={{ '--flood': k.to, '--x': k.x, '--y': k.y }} />}
      {p.children}
    </div>
  );
}

/** A small lap for lists: the plan of a workout. */
export function MiniPlan({ segments, ftp, zone, width = 104, height: h = 60, children }: { segments: Segment[]; ftp: number; zone: number; width?: number; height?: number; children?: ComponentChildren }) {
  const band = h * 0.2;
  const { bed, drawn } = useMemo(() => {
    const track = makeTrack(width, h, band + 1);
    return { bed: `${lapPath(track, band)}${lapPath(track, 0)}`, drawn: blocks(track, segments, ftp, band, 1) };
  }, [segments, ftp, width, h]);
  const i = band + 3.5;
  return (
    <svg class="mini" width={width} height={h} aria-hidden="true">
      <path class="velo-bed" d={bed} fill-rule="evenodd" />
      {drawn.map((b, k) => (
        <path key={k} d={b.d} fill={`var(--z${b.zone})`} />
      ))}
      <rect x={i} y={i} width={width - 2 * i} height={h - 2 * i} rx={(h - 2 * i) / 2} fill={`var(--z${zone})`} />
      {children}
    </svg>
  );
}

/** A small lap for the history: what was actually ridden. */
export function MiniRide({ ride, width = 104, height: h = 60 }: { ride: Ride; width?: number; height?: number }) {
  const { ftp, laps } = ride;
  const { trace, zone, seconds } = ride.summary;
  const band = h * 0.2;
  const { bed, runs } = useMemo(() => {
    const track = makeTrack(width, h, band + 1);
    const n = Math.max(1, trace.length);
    const out = (u: number) => height(((trace[Math.min(n - 1, Math.floor(u * n))] ?? 0) / ftp) * 100, band);
    const found: { zone: number; from: number; to: number }[] = [];
    trace.forEach((w, i) => {
      // Steps with a target keep the colour of the plan, so noise around a zone edge doesn't flicker.
      const t = ((i + 0.5) / n) * seconds;
      const lap = laps.find((l) => t < l.end);
      const z = lap && lap.target !== null && lap.zone ? lap.zone : powerZone(w, ftp);
      const last = found.at(-1);
      if (last && last.zone === z) last.to = i + 1;
      else found.push({ zone: z, from: i, to: i + 1 });
    });
    return {
      bed: `${lapPath(track, band)}${lapPath(track, 0)}`,
      runs: found.map((r) => ({ zone: r.zone, d: bandPath(track, r.from / n, r.to / n, (u) => out(Math.min(u, (r.to - 0.5) / n))) })),
    };
  }, [ride, width, h]);
  const i = band + 3.5;
  return (
    <svg class="mini" width={width} height={h} aria-hidden="true">
      <path class="velo-bed" d={bed} fill-rule="evenodd" />
      {runs.map((r, k) => (
        <path key={k} d={r.d} fill={`var(--z${r.zone})`} />
      ))}
      <rect x={i} y={i} width={width - 2 * i} height={h - 2 * i} rx={(h - 2 * i) / 2} fill={`var(--z${zone})`} />
    </svg>
  );
}

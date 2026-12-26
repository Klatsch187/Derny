import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import type { SeasonWeek } from '../../lib/plan/shape';
import { bandPath, lapPath, linePath, makeTrack, type Track } from '../track';
import { Infield } from './Velodrome';

/** The season as one lap: every block is a week, as high as its hours, with the hard minutes on top of the easy ones. */

const layers = (track: Track, weeks: SeasonWeek[], band: number, gap: number, top: number) => {
  const n = weeks.length;
  const pad = Math.min(gap / 2 / track.length, 0.2 / n);
  return weeks.map((w, i) => {
    let sum = 0;
    const drawn = w.zones.flatMap((m, z) => {
      if (m <= 0) return [];
      const inner = (sum / top) * band;
      sum += m;
      const outer = (sum / top) * band;
      return [{ zone: z + 1, d: bandPath(track, i / n + pad, (i + 1) / n - pad, () => outer, inner) }];
    });
    return { start: w.start, drawn };
  });
};

const biggest = (weeks: SeasonWeek[], done: number[] = []) => Math.max(60, ...weeks.map((w) => w.minutes), ...done) * 1.02;

interface Props {
  weeks: SeasonWeek[];
  width: number;
  height: number;
  band: number;
  margin?: number;
  /** Where the rider is in the season, 0 to 1. */
  at?: number | null;
  /** Minutes really trained, one number per week so far. */
  done?: number[];
  /** The week that is shown. */
  picked?: number | null;
  onPick?(index: number): void;
  zone: number | null;
  children?: ComponentChildren;
}

export function SeasonLap({ weeks, width, height, band, margin = 8, at = null, done, picked = null, onPick, zone, children }: Props) {
  const inset = margin + band;
  const track = useMemo(() => makeTrack(width, height, inset), [width, height, inset]);
  const top = biggest(weeks, done);
  const drawn = useMemo(() => layers(track, weeks, band, weeks.length > 40 ? 1.5 : 3, top), [track, weeks, band, top]);
  const bed = useMemo(() => `${lapPath(track, band)}${lapPath(track, 0)}`, [track, band]);
  if (width < 10 || height < 10) return <div class="velo" />;

  const n = weeks.length;
  const line = [track.point(0, -3), track.point(0, band + 3)] as const;
  const rider = at === null ? null : track.point(at, band * 0.5);
  const trail = done?.slice(0, n).map((m, i) => ({ u: Math.min(at ?? 1, (i + 0.5) / n), out: Math.min(1.06, m / top) * band }));
  return (
    <div class="velo" style={{ width: `${width}px`, height: `${height}px` }}>
      <svg width={width} height={height} aria-hidden="true">
        <path class="velo-bed" d={bed} fill-rule="evenodd" />
        {drawn.map((w, i) => (
          <g key={w.start} opacity={at === null || (i + 1) / n > at || picked === i ? 1 : 0.34}>
            {w.drawn.map((l) => (
              <path key={l.zone} d={l.d} fill={`var(--z${l.zone})`} />
            ))}
          </g>
        ))}
        {picked !== null && picked < n && <path class="season-picked" d={bandPath(track, picked / n, (picked + 1) / n, () => band + 1.5, -1.5)} />}
        <line x1={line[0][0]} y1={line[0][1]} x2={line[1][0]} y2={line[1][1]} stroke="var(--chalk)" stroke-width="3" />
        {trail && trail.length > 1 && <path class="velo-trail" d={linePath(track, trail)} />}
        {rider && <circle cx={rider[0]} cy={rider[1]} r={Math.max(6, band * 0.22)} fill="var(--chalk)" stroke="var(--asphalt)" stroke-width="3.5" />}
        {onPick && weeks.map((w, i) => <path key={w.start} class="season-hit" d={bandPath(track, i / n, (i + 1) / n, () => band + margin, -6)} onClick={() => onPick(i)} />)}
      </svg>
      <Infield inset={inset + 5} zone={zone} flood rider={rider} width={width} height={height}>
        {children}
      </Infield>
    </div>
  );
}

/** A small season for lists. */
export function MiniSeason({ weeks, zone, top, width = 124, height: h = 72 }: { weeks: SeasonWeek[]; zone: number; top?: number; width?: number; height?: number }) {
  const band = h * 0.24;
  const { bed, drawn } = useMemo(() => {
    const track = makeTrack(width, h, band + 1);
    return { bed: `${lapPath(track, band)}${lapPath(track, 0)}`, drawn: layers(track, weeks, band, 1, top ?? biggest(weeks)) };
  }, [weeks, top, width, h]);
  const i = band + 3.5;
  return (
    <svg class="mini" width={width} height={h} aria-hidden="true">
      <path class="velo-bed" d={bed} fill-rule="evenodd" />
      {drawn.map((w) => w.drawn.map((l) => <path key={`${w.start}${l.zone}`} d={l.d} fill={`var(--z${l.zone})`} />))}
      <rect x={i} y={i} width={width - 2 * i} height={h - 2 * i} rx={(h - 2 * i) / 2} fill={`var(--z${zone})`} />
    </svg>
  );
}

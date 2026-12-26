import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { powerZone } from '../../lib/metrics/zones';
import { bandPath, height, lapPath, linePath, makeTrack } from '../track';
import { Infield } from './Velodrome';

/** What a rider can hold as one lap: every block is a time, from a minute at the start to five hours at the end. */

export interface Hold {
  seconds: number;
  watts: number;
  /** The best the rider has really done for that long. */
  best?: number;
}

const name = (s: number) => (s < 3600 ? `${s / 60} min` : `${s / 3600} h`.replace('1.5', '1½'));

/** Points in between, so that a line follows the bends instead of cutting them. */
const around = (list: { u: number; out: number }[]) =>
  list.flatMap((a, i) => {
    const b = list[i + 1];
    return b ? Array.from({ length: 10 }, (_, k) => ({ u: a.u + ((b.u - a.u) * k) / 10, out: a.out + ((b.out - a.out) * k) / 10 })) : [a];
  });

export function PowerLap({
  holds,
  ftp,
  width,
  height: h,
  band,
  margin = 8,
  picked,
  onPick,
  children,
}: {
  holds: Hold[];
  ftp: number;
  width: number;
  height: number;
  band: number;
  margin?: number;
  picked: number;
  onPick(i: number): void;
  children?: ComponentChildren;
}) {
  const inset = margin + band;
  const track = useMemo(() => makeTrack(width, h, inset), [width, h, inset]);
  const bed = useMemo(() => `${lapPath(track, band)}${lapPath(track, 0)}`, [track, band]);
  if (width < 10 || h < 10) return <div class="velo" />;
  const n = holds.length;
  const pad = 1.5 / track.length;
  const out = (watts: number) => height((watts / ftp) * 100, band);
  const line = [track.point(0, -3), track.point(0, band + 3)] as const;
  const zone = powerZone(holds[picked]!.watts, ftp);
  const done = around(holds.flatMap((x, i) => (x.best ? [{ u: (i + 0.5) / n, out: Math.min(band, out(x.best)) }] : [])));
  // Names stand on the blocks. On small screens every second one is enough.
  const every = track.length / n < 46 ? 2 : 1;
  return (
    <div class="velo" style={{ width: `${width}px`, height: `${h}px` }}>
      <svg width={width} height={h} aria-hidden="true">
        <path class="velo-bed" d={bed} fill-rule="evenodd" />
        {holds.map((x, i) => (
          <path key={x.seconds} d={bandPath(track, i / n + pad, (i + 1) / n - pad, () => out(x.watts))} fill={`var(--z${powerZone(x.watts, ftp)})`} />
        ))}
        <path class="season-picked" d={bandPath(track, picked / n, (picked + 1) / n, () => band + 1.5, -1.5)} />
        <line x1={line[0][0]} y1={line[0][1]} x2={line[1][0]} y2={line[1][1]} stroke="var(--chalk)" stroke-width="3" />
        {done.length > 1 && <path class="velo-trail" d={linePath(track, done)} />}
        {holds.map((x, i) => {
          if (i % every && i !== picked) return null;
          const u = (i + 0.5) / n;
          const [tx, ty] = track.point(u, Math.max(9, out(x.watts) * 0.32));
          const [ox, oy] = track.point(u, 0);
          const [bx, by] = track.point(u, 10);
          // Along the track, and never upside down.
          let turn = (Math.atan2(by - oy, bx - ox) * 180) / Math.PI - 90;
          while (turn > 90) turn -= 180;
          while (turn <= -90) turn += 180;
          return (
            <text key={x.seconds} class="lap-name" x={tx} y={ty} transform={`rotate(${turn.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)})`} text-anchor="middle" dominant-baseline="central">
              {name(x.seconds)}
            </text>
          );
        })}
        {holds.map((x, i) => (
          <path key={x.seconds} class="season-hit" d={bandPath(track, i / n, (i + 1) / n, () => band + margin, -6)} onClick={() => onPick(i)} />
        ))}
      </svg>
      <Infield inset={inset + 5} zone={zone} flood rider={track.point((picked + 0.5) / n, 0)} width={width} height={h}>
        {children}
      </Infield>
    </div>
  );
}

import { useMemo, useState } from 'preact/hooks';
import { describeStep } from '../../lib/workout/files';
import { percentOfFtp, segmentZone, targetWatts } from '../../lib/workout/plan';
import type { Segment } from '../../lib/workout/types';
import { clock } from '../format';
import { useSize } from '../hooks';

/** Round tick spacing for a time axis, in seconds. */
export function timeStep(total: number, width: number): number {
  const steps = [60, 120, 300, 600, 900, 1200, 1800, 3600];
  return steps.find((s) => (s / total) * width >= 70) ?? 7200;
}


const wattsOf = (s: Segment, ftp: number) => {
  const a = targetWatts(s.load, 0, ftp);
  const b = targetWatts(s.load, 1, ftp);
  if (a === null || b === null) return '';
  return a === b ? `${Math.round(a)} W` : `${Math.round(a)}–${Math.round(b)} W`;
};

interface Props {
  segments: Segment[];
  ftp: number;
  height?: number;
  selected?: number | null;
  onSelect?(index: number | null): void;
  dim?: boolean;
}

/** The workout as a skyline: time runs right, power up, and the red line is FTP. */
export function Profile({ segments, ftp, height = 190, selected = null, onSelect, dim }: Props) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const total = segments.at(-1)?.end ?? 1;
  const foot = 26;
  const plot = height - foot;
  const top = useMemo(() => {
    const max = Math.max(0, ...segments.map((s) => Math.max(percentOfFtp(s.load, 0, ftp) ?? 0, percentOfFtp(s.load, 1, ftp) ?? 0)));
    return Math.max(125, max * 1.08);
  }, [segments, ftp]);
  const x = (t: number) => (t / total) * width;
  const y = (p: number) => plot - (p / top) * plot;
  const step = timeStep(total, width || 300);
  const ticks = Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step);
  const shown = hover ?? selected;
  const info = shown === null ? null : segments[shown];

  return (
    <figure class="profile" data-dim={dim ? '' : undefined}>
      <div ref={ref} class="profile-plot" style={{ height: `${height}px` }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={`${segments.length} steps over ${Math.round(total / 60)} minutes`} onPointerLeave={() => setHover(null)}>
            {segments.map((s, i) => {
              const a = percentOfFtp(s.load, 0, ftp) ?? 55;
              const b = percentOfFtp(s.load, 1, ftp) ?? 55;
              const x0 = x(s.start);
              const w = x(s.end) - x0;
              const gap = Math.min(1, w * 0.12);
              const l = x0 + gap;
              const r = x0 + w - gap;
              const c = Math.min(4, (r - l) / 2.5);
              const free = s.load.unit === 'free';
              return (
                <g key={i} class="profile-step" data-on={shown === i ? '' : undefined} data-off={shown !== null && shown !== i ? '' : undefined}>
                  <path
                    d={`M${l} ${plot}V${y(a) + c}Q${l} ${y(a)} ${l + c} ${y(a)}L${r - c} ${y(b)}Q${r} ${y(b)} ${r} ${y(b) + c}V${plot}Z`}
                    fill={`var(--z${segmentZone(s, ftp)})`}
                    opacity={free ? 0.55 : 1}
                  />
                  <rect
                    x={x0}
                    y={0}
                    width={w}
                    height={plot}
                    fill="transparent"
                    onPointerEnter={() => setHover(i)}
                    onClick={onSelect ? () => onSelect(selected === i ? null : i) : undefined}
                    style={onSelect ? { cursor: 'pointer' } : undefined}
                  />
                </g>
              );
            })}
            <line x1={0} x2={width} y1={y(100)} y2={y(100)} stroke="var(--redline)" stroke-width="1.5" pointer-events="none" />
            <text x={width} y={y(100) - 6} class="axis axis-halo" text-anchor="end" pointer-events="none">
              FTP {ftp}
            </text>
            <line x1={0} x2={width} y1={plot + 0.5} y2={plot + 0.5} stroke="var(--seam)" />
            {ticks.map((t) => (
              <text key={t} x={Math.min(width - 2, x(t))} y={height - 7} class="axis" text-anchor={t === 0 ? 'start' : x(t) > width - 16 ? 'end' : 'middle'}>
                {t === 0 ? '0 min' : t / 60}
              </text>
            ))}
          </svg>
        )}
      </div>
      <figcaption class="small soft">
        {info && (
          <>
            <b class="ink-chalk">{describeStep(info.step)}</b> {info.load.unit !== 'free' && wattsOf(info, ftp)}, from {clock(info.start)}
          </>
        )}
      </figcaption>
    </figure>
  );
}

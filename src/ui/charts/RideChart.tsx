import { useMemo } from 'preact/hooks';
import { mean } from '../../lib/metrics/power';
import type { Streams } from '../../lib/ride/engine';
import type { RideLap, RideSummary } from '../../lib/ride/types';
import { timeStep } from '../components/Profile';
import { clock } from '../format';
import { useSize } from '../hooks';
import { polyline, ticks, useCrosshair } from './util';

interface Panel {
  key: 'power' | 'heart' | 'cadence';
  title: string;
  unit: string;
  top: number;
  height: number;
  min: number;
  max: number;
}

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null && x !== undefined);
  return v.length ? mean(v) : null;
};

/** The whole ride on one clock: power against its target, then heart rate and cadence below. */
export function RideChart({ streams, laps, summary, ftp }: { streams: Streams; laps: RideLap[]; summary: RideSummary; ftp: number }) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  const n = streams.power.length;
  const cols = Math.max(2, Math.min(n, Math.floor(width / 1.6)));

  const bins = useMemo(() => {
    if (!width) return null;
    const bin = (s: (number | null)[]) => Array.from({ length: cols }, (_, i) => avg(s.slice(Math.floor((i * n) / cols), Math.max(Math.floor((i * n) / cols) + 1, Math.floor(((i + 1) * n) / cols)))));
    return { power: bin(streams.power), target: bin(streams.target), heart: bin(streams.heart), cadence: bin(streams.cadence) };
  }, [streams, cols, width]);

  const x = (sec: number) => (sec / n) * width;
  const [at, cross] = useCrosshair(cols, (px) => Math.floor((px / width) * cols));
  if (!bins) return <div ref={ref} class="chart" style={{ height: '420px' }} />;

  const heart = bins.heart.filter((v): v is number => v !== null);
  const cadence = bins.cadence.filter((v): v is number => !!v);
  const panels: Panel[] = [];
  let y0 = 0;
  const add = (key: Panel['key'], title: string, unit: string, height: number, min: number, max: number) => {
    panels.push({ key, title, unit, top: y0 + 26, height, min, max });
    y0 += 26 + height + 14;
  };
  add('power', 'Power', 'W', 200, 0, Math.max(ftp * 1.15, ...bins.power.map((p) => p ?? 0), ...bins.target.map((p) => p ?? 0)) * 1.04);
  if (heart.length) add('heart', summary.lost ? `Heart rate, ${Math.round(summary.lost / 60)} min left out` : 'Heart rate', 'bpm', 104, Math.floor((Math.min(...heart) - 6) / 10) * 10, Math.max(...heart) + 6);
  if (cadence.length) add('cadence', 'Cadence', 'rpm', 74, Math.min(60, Math.min(...cadence) - 4), Math.max(100, ...cadence) + 4);
  const total = y0 + 16;
  const step = timeStep(n, width);
  const times = Array.from({ length: Math.floor(n / step) + 1 }, (_, i) => i * step);
  const cx = at === null ? null : ((at + 0.5) / cols) * width;
  const readout: Record<Panel['key'], string> = {
    power: at === null ? `${summary.power}` : `${Math.round(bins.power[at] ?? 0)}${bins.target[at] ? ` of ${Math.round(bins.target[at]!)}` : ''}`,
    heart: at === null ? `${summary.heart ?? '–'}` : `${bins.heart[at] === null ? '–' : Math.round(bins.heart[at]!)}`,
    cadence: at === null ? `${summary.cadence ?? '–'}` : `${bins.cadence[at] === null ? '–' : Math.round(bins.cadence[at]!)}`,
  };

  return (
    <div ref={ref} class="chart">
      <svg {...cross} width={width} height={total} role="img" aria-label={`Power${heart.length ? ', heart rate' : ''} and cadence over ${clock(n)}. Use the arrow keys to read values.`}>
        {panels.map((p) => {
          const y = (v: number) => p.top + p.height - ((v - p.min) / (p.max - p.min)) * p.height;
          const base = p.top + p.height;
          const marks = ticks(p.min, p.max, p.key === 'power' ? 4 : 2).filter((t) => t > p.min && y(t) > p.top + 9);
          const line = polyline(bins[p.key].map((v, i) => (v === null ? null : [((i + 0.5) / cols) * width, y(Math.max(p.min, v))])));
          return (
            <g key={p.key}>
              <text x={0} y={p.top - 11} class="chart-title">
                {p.title}
              </text>
              <text x={width} y={p.top - 11} class="chart-read" text-anchor="end">
                {readout[p.key]} {p.unit}
              </text>
              {marks.map((t) => (
                <line key={t} x1={0} x2={width} y1={y(t)} y2={y(t)} class="grid" />
              ))}
              {p.key === 'power' &&
                laps
                  .filter((l) => l.target !== null)
                  .map((l) => {
                    const a = Math.floor((l.start / n) * cols);
                    const b = Math.max(a + 1, Math.ceil((l.end / n) * cols));
                    const top = bins.target.slice(a, b).map((t, i) => [Math.min(x(l.end), Math.max(x(l.start), ((a + i + 0.5) / cols) * width)), y(t ?? l.target!)] as [number, number]);
                    const x0 = x(l.start) + 0.6;
                    const x1 = x(l.end) - 0.6;
                    const [first, last] = [top[Math.min(1, top.length - 1)]!, top[Math.max(0, top.length - 2)]!];
                    return <path key={l.start} d={`M${x0} ${base}L${x0} ${first[1]}${top.slice(1, -1).map((q) => `L${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('')}L${x1} ${last[1]}L${x1} ${base}Z`} fill={`var(--z${l.zone})`} opacity={0.62} />;
                  })}
              {p.key === 'power' && <line x1={0} x2={width} y1={y(ftp)} y2={y(ftp)} stroke="var(--redline)" stroke-width="1.5" />}
              <path d={line} fill="none" stroke="var(--chalk)" stroke-width={p.key === 'cadence' ? 1.4 : 1.9} stroke-linejoin="round" opacity={p.key === 'cadence' ? 0.75 : 1} />
              <line x1={0} x2={width} y1={base + 0.5} y2={base + 0.5} stroke="var(--seam)" />
              {marks.map((t) => (
                <text key={t} x={2} y={y(t) - 4} class="axis axis-halo">
                  {t}
                </text>
              ))}
              {p.key === 'power' && (
                <text x={width - 2} y={y(ftp) - 5} class="axis axis-halo" text-anchor="end">
                  FTP {ftp}
                </text>
              )}
              {at !== null && bins[p.key][at] !== null && <circle cx={cx!} cy={y(Math.max(p.min, bins[p.key][at]!))} r={4.5} fill="var(--chalk)" stroke="var(--asphalt)" stroke-width="2" />}
            </g>
          );
        })}
        {cx !== null && (
          <>
            <line x1={cx} x2={cx} y1={26} y2={y0 - 14} stroke="var(--chalk-2)" />
            <text x={Math.min(width - 24, Math.max(24, cx))} y={total - 5} class="axis axis-strong" text-anchor="middle">
              {clock((at! / cols) * n)}
            </text>
          </>
        )}
        {cx === null &&
          times.map((t) => (
            <text key={t} x={Math.min(width - 2, x(t))} y={total - 5} class="axis" text-anchor={t === 0 ? 'start' : x(t) > width - 16 ? 'end' : 'middle'}>
              {t === 0 ? '0 min' : t / 60}
            </text>
          ))}
      </svg>
    </div>
  );
}

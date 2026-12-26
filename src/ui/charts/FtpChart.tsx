import type { Lesson } from '../../lib/fitness/learn';
import { dayKey } from '../../lib/metrics/form';
import { date } from '../format';
import { useSize } from '../hooks';
import { Numbers } from './Trends';
import { polyline, ticks, useCrosshair } from './util';

const DAY = 86_400_000;

/** The estimated FTP over time, with a band that shows how sure it was. Dots are tests. */
export function FtpChart({ lessons, tests }: { lessons: Lesson[]; tests: Set<string> }) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  // One value a day is enough, the last one.
  const list = [...new Map(lessons.map((l) => [dayKey(new Date(l.at)), l])).values()];
  const n = list.length;
  const from = list[0]!.at;
  const to = Math.max(Date.now(), from + 7 * DAY);
  const x = (t: number) => 6 + ((t - from) / (to - from)) * (width - 12);
  const [at, cross] = useCrosshair(n, (px) => {
    let best = 0;
    list.forEach((l, i) => {
      if (Math.abs(x(l.at) - px) < Math.abs(x(list[best]!.at) - px)) best = i;
    });
    return best;
  });
  const range = (l: Lesson) => [l.after * (1 - l.doubt), l.after * (1 + l.doubt)] as const;
  // The first guess can be so wide that it would flatten everything after it.
  const seen = list.filter((l, i) => l.doubt < 0.12 || i === n - 1);
  const lo = Math.min(...seen.map((l) => range(l)[0]));
  const hi = Math.max(...seen.map((l) => range(l)[1]));
  const pad = Math.max(4, (hi - lo) * 0.08);
  const [min, max] = [lo - pad, hi + pad];
  const h = 168;
  const y = (v: number) => Math.min(h, Math.max(0, h - ((v - min) / (max - min)) * h));
  const last = list[n - 1]!;
  const end = { ...last, at: to };
  const line = [...list, end];
  const shown = list[at ?? n - 1]!;
  const band = `${polyline(line.map((l) => [x(l.at), y(range(l)[1])]))}${polyline([...line].reverse().map((l) => [x(l.at), y(range(l)[0])])).replace('M', 'L')}Z`;
  return (
    <div class="chart">
      <div class="chart-head">
        <h3>How your FTP has moved</h3>
        <p class="chart-now">
          <b class="num">{Math.round(shown.after)}</b> W, give or take {Math.round(shown.after * shown.doubt)}
          {at !== null && `, ${date(shown.at)}`}
        </p>
        <p class="small soft chart-note">The band shows how sure Derny is: two times out of three the truth lies inside it. It gets narrower with every ride that has a heart rate or an answer to “How hard was it?”.</p>
      </div>
      <div ref={ref}>
        {width > 0 && (
          <svg {...cross} width={width} height={h + 24} role="img" aria-label="Estimated FTP over time. Use the arrow keys to read values.">
            <path d={band} fill="var(--bank)" />
            {ticks(min, max, 3).map((t) => (
              <g key={t}>
                <line x1={0} x2={width} y1={y(t)} y2={y(t)} class="grid" />
                <text x={2} y={y(t) - 4} class="axis axis-halo">
                  {t}
                </text>
              </g>
            ))}
            <path d={polyline(line.map((l) => [x(l.at), y(l.after)]))} fill="none" stroke="var(--chalk)" stroke-width="3" stroke-linejoin="round" />
            {list.map((l) => l.id && tests.has(l.id) && <circle key={l.id} cx={x(l.at)} cy={y(l.after)} r={5} fill="var(--chalk)" stroke="var(--asphalt)" stroke-width="2" />)}
            {at !== null && (
              <>
                <line x1={x(shown.at)} x2={x(shown.at)} y1={0} y2={h} stroke="var(--chalk-2)" pointer-events="none" />
                <circle cx={x(shown.at)} cy={y(shown.after)} r={6} fill="var(--chalk)" stroke="var(--asphalt)" stroke-width="2" />
              </>
            )}
            <text x={0} y={h + 19} class="axis">
              {date(from)}
            </text>
            <text x={width} y={h + 19} class="axis" text-anchor="end">
              {date(to)}
            </text>
          </svg>
        )}
      </div>
      {tests.size > 0 && (
        <ul class="legend">
          <li>
            <i style={{ background: 'var(--chalk)', borderRadius: '99px' }} />
            Test
          </li>
        </ul>
      )}
      <Numbers head={['Day', 'FTP', 'Give or take']} rows={[...list].reverse().map((l) => [date(l.at), `${Math.round(l.after)} W`, `${Math.round(l.after * l.doubt)} W`])} />
    </div>
  );
}

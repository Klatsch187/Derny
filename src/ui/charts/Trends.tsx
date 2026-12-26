import type { ComponentChildren } from 'preact';
import { addDays, type FormDay } from '../../lib/metrics/form';
import { POWER_ZONES } from '../../lib/metrics/zones';
import { date, hours, one, signed } from '../format';
import { useSize } from '../hooks';
import { polyline, ticks, useCrosshair } from './util';

/** The same data as a table, for reading exact values. */
export function Numbers({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details class="numbers">
      <summary>Show the numbers</summary>
      <div class="numbers-scroll">
        <table>
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, k) => (
                  <td key={k}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const Head = ({ title, read, children }: { title: string; read: ComponentChildren; children?: ComponentChildren }) => (
  <div class="chart-head">
    <h3>{title}</h3>
    <p class="chart-now">{read}</p>
    {children && <p class="small soft chart-note">{children}</p>}
  </div>
);

/** Date labels at a few even places. */
function DateAxis({ days, width, y }: { days: string[]; width: number; y: number }) {
  const n = days.length;
  const count = Math.max(2, Math.min(6, Math.floor(width / 88)));
  const at = Array.from({ length: count }, (_, i) => Math.round((i * (n - 1)) / (count - 1)));
  return (
    <>
      {[...new Set(at)].map((i) => {
        const x = n > 1 ? (i / (n - 1)) * width : 0;
        return (
          <text key={i} x={x} y={y} class="axis" text-anchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
            {date(days[i]!)}
          </text>
        );
      })}
    </>
  );
}

/* ---------- one number over time ---------- */

export interface TrendPoint {
  date: string;
  value: number;
}

/** Dots joined by a line, with the usual range behind them when there is enough history. */
export function TrendChart(p: { title: string; unit: string; points: TrendPoint[]; days: string[]; digits?: number; band?: [number, number] | null; note?: string }) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  const byDay = new Map(p.points.map((q) => [q.date, q.value]));
  const shown = p.points.filter((q) => q.date >= p.days[0]!);
  const n = p.days.length;
  const px = (i: number) => (n > 1 ? 6 + (i / (n - 1)) * (width - 12) : width / 2);
  const index = new Map(p.days.map((d, i) => [d, i]));
  const places = shown.map((q) => index.get(q.date)!);
  const [hit, cross] = useCrosshair(Math.max(1, places.length), (x) => {
    let best = 0;
    places.forEach((i, k) => {
      if (Math.abs(px(i) - x) < Math.abs(px(places[best]!) - x)) best = k;
    });
    return best;
  });
  const f = (v: number) => (p.digits ? one(v) : String(Math.round(v)));
  const last = p.points.at(-1);
  const active = hit === null ? null : shown[hit];
  const values = [...shown.map((q) => q.value), ...(p.band ?? [])];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.18, p.digits ? 0.6 : 3);
  const [min, max] = [lo - pad, hi + pad];
  const h = 132;
  const y = (v: number) => h - ((v - min) / (max - min)) * h;
  return (
    <div class="chart">
      <Head
        title={p.title}
        read={
          active ? (
            <>
              <b class="num">{f(active.value)}</b> {p.unit}, {date(active.date)}
            </>
          ) : last ? (
            <>
              <b class="num">{f(last.value)}</b> {p.unit}
            </>
          ) : (
            'no data yet'
          )
        }
      >
        {p.note}
      </Head>
      <div ref={ref}>
        {width > 0 && shown.length > 0 && (
          <svg {...cross} width={width} height={h + 24} role="img" aria-label={`${p.title}, ${shown.length} values. Use the arrow keys to read them.`}>
            {p.band && <rect x={0} width={width} y={y(p.band[1])} height={Math.max(2, y(p.band[0]) - y(p.band[1]))} fill="var(--bank)" rx={5} />}
            {ticks(min, max, 3).map((t) => (
              <g key={t}>
                <line x1={0} x2={width} y1={y(t)} y2={y(t)} class="grid" />
                <text x={2} y={y(t) - 4} class="axis axis-halo">
                  {t}
                </text>
              </g>
            ))}
            <path d={polyline(shown.map((q) => [px(index.get(q.date)!), y(q.value)]))} fill="none" stroke="var(--chalk)" stroke-width="2" stroke-linejoin="round" />
            {(shown.length <= 45 ? shown : shown.slice(-1)).map((q) => (
              <circle key={q.date} cx={px(index.get(q.date)!)} cy={y(q.value)} r={active?.date === q.date ? 6 : 4} fill="var(--chalk)" stroke="var(--asphalt)" stroke-width="2" />
            ))}
            {active && <line x1={px(index.get(active.date)!)} x2={px(index.get(active.date)!)} y1={0} y2={h} stroke="var(--chalk-2)" pointer-events="none" />}
            <DateAxis days={p.days} width={width} y={h + 19} />
          </svg>
        )}
      </div>
      {byDay.size > 0 && <Numbers head={['Day', `${p.title}, ${p.unit}`]} rows={[...p.points].reverse().map((q) => [date(q.date), f(q.value)])} />}
    </div>
  );
}

/* ---------- load and form ---------- */

export function FormChart({ curve }: { curve: FormDay[] }) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  const n = curve.length;
  const label = 74; // room for the names at the line ends
  const plot = Math.max(10, width - label);
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * plot : plot / 2);
  const [at, cross] = useCrosshair(n, (px) => Math.round((px / plot) * (n - 1)));
  const d = curve[at ?? n - 1]!;
  const h1 = 160;
  const h2 = 84;
  const gap = 34;
  const max = Math.max(20, ...curve.map((c) => Math.max(c.fitness, c.fatigue))) * 1.08;
  const y = (v: number) => h1 - (v / max) * h1;
  const above = Math.max(4, ...curve.map((c) => c.form));
  const below = Math.max(12, ...curve.map((c) => -c.form));
  const mid = h1 + gap + (above / (above + below)) * h2;
  const z = (v: number) => mid - (v / (above + below)) * h2;
  const bar = Math.max(1, Math.min(10, plot / n - 1.5));
  // Keep the two names apart when the lines end close together.
  const end = curve[n - 1]!;
  let a = y(end.fitness);
  let b = y(end.fatigue);
  if (Math.abs(a - b) < 17) {
    const m = (a + b) / 2;
    const s = a <= b ? -1 : 1;
    a = m + s * 8.5;
    b = m - s * 8.5;
  }
  const low = Math.max(a, b);
  if (low > h1 - 2) (a -= low - h1 + 2), (b -= low - h1 + 2);
  return (
    <div class="chart chart-tall">
      <Head
        title="Load and form"
        read={
          <>
            <b class="num">{signed(Math.round(d.form))}</b> form{at !== null && `, ${date(d.date)}`}
          </>
        }
      >
        The thick line is your average load a day over six weeks, the thin one over one week. Form is the gap between them: below zero you are building, above it you are rested.
      </Head>
      <div ref={ref}>
        {width > 0 && (
          <svg {...cross} width={width} height={h1 + gap + h2 + 24} role="img" aria-label="Load over six weeks, over one week, and form by day. Use the arrow keys to read values.">
            {ticks(0, max, 3)
              .filter((t) => t > 0)
              .map((t) => (
                <g key={t}>
                  <line x1={0} x2={plot} y1={y(t)} y2={y(t)} class="grid" />
                  <text x={2} y={y(t) - 4} class="axis axis-halo">
                    {t}
                  </text>
                </g>
              ))}
            <line x1={0} x2={plot} y1={h1 + 0.5} y2={h1 + 0.5} stroke="var(--seam)" />
            <path d={polyline(curve.map((c, i) => [x(i), y(c.fatigue)]))} fill="none" stroke="var(--chalk-3)" stroke-width="2" stroke-linejoin="round" />
            <path d={polyline(curve.map((c, i) => [x(i), y(c.fitness)]))} fill="none" stroke="var(--chalk)" stroke-width="3" stroke-linejoin="round" />
            <text x={plot + 9} y={a + 4} class="axis axis-strong">
              6 weeks {Math.round(d.fitness)}
            </text>
            <text x={plot + 9} y={b + 4} class="axis">
              1 week {Math.round(d.fatigue)}
            </text>
            {curve.map((c, i) => (
              <rect key={c.date} x={x(i) - bar / 2} width={bar} y={Math.min(mid, z(c.form))} height={Math.max(0.5, Math.abs(z(c.form) - mid))} fill="var(--chalk-2)" opacity={at === null || at === i ? 1 : 0.5} />
            ))}
            <line x1={0} x2={plot} y1={mid} y2={mid} stroke="var(--chalk-3)" />
            <text x={plot + 9} y={mid + 4} class="axis axis-strong">
              Form {signed(Math.round(d.form))}
            </text>
            {at !== null && <line x1={x(at)} x2={x(at)} y1={0} y2={h1 + gap + h2} stroke="var(--chalk-2)" pointer-events="none" />}
            <DateAxis days={curve.map((c) => c.date)} width={plot} y={h1 + gap + h2 + 19} />
          </svg>
        )}
      </div>
      <Numbers head={['Day', 'Load', '6 weeks', '1 week', 'Form']} rows={[...curve].reverse().map((c) => [date(c.date), c.load, one(c.fitness), one(c.fatigue), signed(Math.round(c.form))])} />
    </div>
  );
}

/* ---------- weeks ---------- */

export interface Week {
  start: string;
  zones: number[]; // seconds
  load: number;
  rides: number;
}

export function WeekChart({ weeks, note }: { weeks: Week[]; note?: string }) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  const n = weeks.length;
  const slot = width / n;
  const bar = Math.min(24, slot * 0.62);
  const [at, cross] = useCrosshair(n, (px) => Math.floor(px / slot));
  const total = (w: Week) => w.zones.reduce((a, b) => a + b, 0);
  const max = Math.max(3600, ...weeks.map(total)) * 1.06;
  const h = 168;
  const y = (s: number) => h - (s / max) * h;
  const w = weeks[at ?? n - 1]!;
  const every = Math.ceil(n / Math.max(2, Math.floor(width / 62)));
  return (
    <div class="chart">
      <Head
        title="Hours by zone"
        read={
          <>
            <b class="num">{hours(total(w))}</b> {at === null ? 'this week' : `from ${date(w.start)}`}
          </>
        }
      >
        {w.rides ? `${w.rides} ${w.rides === 1 ? 'session' : 'sessions'}, load ${w.load}` : 'Nothing done'}
        {note && `. ${note}`}
      </Head>
      <div ref={ref}>
        {width > 0 && (
          <svg {...cross} width={width} height={h + 24} role="img" aria-label="Training time per week, split by zone. Use the arrow keys to read values.">
            {ticks(0, max / 3600, 3)
              .filter((t) => t > 0)
              .map((t) => (
                <g key={t}>
                  <line x1={0} x2={width} y1={y(t * 3600)} y2={y(t * 3600)} class="grid" />
                  <text x={2} y={y(t * 3600) - 4} class="axis axis-halo">
                    {t} h
                  </text>
                </g>
              ))}
            {weeks.map((k, i) => {
              let sum = 0;
              const last = k.zones.findLastIndex((s) => s > 0);
              return (
                <g key={k.start} opacity={at === null || at === i ? 1 : 0.45}>
                  {k.zones.map((s, z) => {
                    if (!s) return null;
                    const from = y(sum);
                    sum += s;
                    const to = y(sum);
                    const height = Math.max(0.5, from - to - (z === last ? 0 : 1.5));
                    const x = slot * i + (slot - bar) / 2;
                    const r = z === last ? Math.min(4, height) : 0;
                    return <path key={z} d={`M${x} ${from}V${from - height + r}Q${x} ${from - height} ${x + r} ${from - height}H${x + bar - r}Q${x + bar} ${from - height} ${x + bar} ${from - height + r}V${from}Z`} fill={`var(--z${z + 1})`} />;
                  })}
                </g>
              );
            })}
            <line x1={0} x2={width} y1={h + 0.5} y2={h + 0.5} stroke="var(--seam)" />
            {weeks.map(
              (k, i) =>
                (n - 1 - i) % every === 0 && (
                  <text key={k.start} x={slot * (i + 0.5)} y={h + 19} class={`axis ${at === i ? 'axis-strong' : ''}`} text-anchor="middle">
                    {date(k.start)}
                  </text>
                ),
            )}
          </svg>
        )}
      </div>
      <ul class="legend">
        {POWER_ZONES.map((z) => (
          <li key={z.n}>
            <i style={{ background: `var(--z${z.n})` }} />
            {z.name}
          </li>
        ))}
      </ul>
      <Numbers head={['Week of', 'Time', 'Load', ...POWER_ZONES.map((z) => z.name)]} rows={[...weeks].reverse().map((k) => [date(k.start), hours(total(k)), k.load, ...k.zones.map((s) => (s ? hours(s) : '–'))])} />
    </div>
  );
}

export const lastWeeks = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDays(from, (i - count + 1) * 7));

/* ---------- power curve ---------- */

const SPAN: Record<number, string> = { 5: '5 s', 15: '15 s', 30: '30 s', 60: '1 min', 120: '2 min', 300: '5 min', 600: '10 min', 1200: '20 min', 1800: '30 min', 3600: '1 h' };
export const spanLabel = (s: number) => SPAN[s] ?? `${s} s`;

export function PowerCurve({ recent, best, weight }: { recent: Record<number, number>; best: Record<number, number>; weight: number }) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  const spans = Object.keys(SPAN)
    .map(Number)
    .filter((s) => best[s]);
  const n = spans.length;
  const x = (i: number) => (n > 1 ? 18 + (i / (n - 1)) * (width - 36) : width / 2);
  const [at, cross] = useCrosshair(Math.max(1, n), (px) => Math.round(((px - 18) / (width - 36)) * (n - 1)));
  const max = Math.max(...spans.map((s) => best[s]!), 100) * 1.06;
  const h = 180;
  const y = (v: number) => h - (v / max) * h;
  const pick = spans[at ?? Math.min(n - 1, Math.max(0, spans.indexOf(300)))]!;
  const every = Math.ceil((n * 50) / Math.max(1, width));
  return (
    <div class="chart">
      <Head
        title="Best efforts"
        read={
          <>
            <b class="num">{best[pick]}</b> W for {spanLabel(pick)}, {one(best[pick]! / weight)} W/kg
          </>
        }
      >
        {recent[pick] === best[pick] ? 'Set in the last six weeks' : recent[pick] ? `${recent[pick]} W in the last six weeks` : 'Not repeated in the last six weeks'}
      </Head>
      <div ref={ref}>
        {width > 0 && (
          <svg {...cross} width={width} height={h + 24} role="img" aria-label="Best average power by duration. Use the arrow keys to read values.">
            {ticks(0, max, 3)
              .filter((t) => t > 0)
              .map((t) => (
                <g key={t}>
                  <line x1={0} x2={width} y1={y(t)} y2={y(t)} class="grid" />
                  <text x={2} y={y(t) - 4} class="axis axis-halo">
                    {t}
                  </text>
                </g>
              ))}
            <path d={polyline(spans.map((s, i) => [x(i), y(best[s]!)]))} fill="none" stroke="var(--chalk-3)" stroke-width="2" stroke-linejoin="round" />
            <path d={polyline(spans.map((s, i) => (recent[s] ? [x(i), y(recent[s]!)] : null)))} fill="none" stroke="var(--chalk)" stroke-width="3" stroke-linejoin="round" />
            {spans.map((s, i) => recent[s] && <circle key={s} cx={x(i)} cy={y(recent[s]!)} r={spans[at ?? -1] === s ? 6 : 4.5} fill="var(--chalk)" stroke="var(--asphalt)" stroke-width="2" />)}
            <line x1={0} x2={width} y1={h + 0.5} y2={h + 0.5} stroke="var(--seam)" />
            {spans.map(
              (s, i) =>
                (n - 1 - i) % every === 0 && (
                  <text key={s} x={x(i)} y={h + 19} class={`axis ${spans[at ?? -1] === s ? 'axis-strong' : ''}`} text-anchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
                    {spanLabel(s)}
                  </text>
                ),
            )}
          </svg>
        )}
      </div>
      <ul class="legend legend-lines">
        <li>
          <i style={{ background: 'var(--chalk)' }} />
          Last six weeks
        </li>
        <li>
          <i style={{ background: 'var(--chalk-3)' }} />
          All time
        </li>
      </ul>
      <Numbers head={['Duration', 'Last six weeks', 'All time', 'W/kg']} rows={spans.map((s) => [spanLabel(s), recent[s] ? `${recent[s]} W` : '–', `${best[s]} W`, one(best[s]! / weight)])} />
    </div>
  );
}

import { useMemo, useState } from 'preact/hooks';
import { sustained } from '../../lib/fitness/curve';
import { heartFor, heartThen } from '../../lib/fitness/learn';
import { better, fitness } from '../../lib/fitness/now';
import { weeksFor } from '../../lib/fitness/race';
import { endurance } from '../../lib/fitness/rider';
import { addDays, dayKey } from '../../lib/metrics/form';
import { estimateVo2max } from '../../lib/metrics/heart';
import { POWER_ZONES, powerZoneRange } from '../../lib/metrics/zones';
import { form, profile, realRides, saveProfile } from '../../lib/store/state';
import { FtpChart } from '../charts/FtpChart';
import { FormChart, TrendChart } from '../charts/Trends';
import { Facts } from '../components/Facts';
import { FitnessHead } from '../components/FitnessHead';
import { NumberField, NumbersSheet } from '../components/NumbersSheet';
import { PowerLap, type Hold } from '../components/PowerLap';
import { one, signed } from '../format';
import { useKeys, useSize } from '../hooks';
import { href } from '../router';
import { toast } from '../toast';
import { rangeText } from './WorkoutDetail';

const DAY = 86_400_000;
/** From a minute to five hours. The FTP is what lasts for about 40 minutes. */
const SPANS = [60, 120, 300, 600, 1200, 1800, 2400, 3600, 5400, 7200, 10_800, 14_400, 18_000];
const FTP_AT = SPANS.indexOf(2400);
/** The ones to read at a glance. */
const SHORT = [60, 300, 1200, 3600, 10_800, 18_000];

const spell = (s: number) => (s < 3600 ? `${s / 60} min` : `${s / 3600} h`);

/** How long an improvement takes with regular training: 6–10 weeks, 3–5 months. */
export function inTime(gain: number, wattsPerKilo: number): [value: string, label: string] {
  const w = weeksFor(gain, wattsPerKilo);
  if (!w) return ['>1', 'season'];
  const [soon, late] = w;
  const months = (x: number) => Math.max(1, Math.round(x / 4.35));
  const [unit, a, b] = (late ?? soon) < 17 ? (['week', soon, late] as const) : (['month', months(soon), late && months(late)] as const);
  return [b === null ? `${a}+` : a === b ? `${a}` : `${a}–${b}`, b === 1 ? unit : `${unit}s`];
}

export function Fitness() {
  const p = profile.value;
  const f = fitness.value;
  const { fade } = endurance.value;
  const [picked, setPicked] = useState(FTP_AT);
  const [asking, setAsking] = useState(false);
  const [ref, { width }] = useSize<HTMLDivElement>();
  useKeys((e) => {
    if (e.key === 'ArrowLeft') setPicked((i) => Math.max(0, i - 1));
    if (e.key === 'ArrowRight') setPicked((i) => Math.min(SPANS.length - 1, i + 1));
  });
  const list = realRides.value;
  const holds = useMemo((): Hold[] => {
    const since = Date.now() - 90 * DAY;
    const best: Record<number, number> = {};
    for (const r of list) if (r.startedAt >= since) for (const [d, w] of Object.entries(r.summary.peaks)) best[+d] = Math.max(best[+d] ?? 0, w);
    return SPANS.map((seconds) => ({ seconds, watts: Math.round(sustained(p.ftp, seconds, fade)), ...(best[seconds] ? { best: best[seconds] } : {}) }));
  }, [list, p.ftp, fade]);
  const hold = holds[picked]!;
  const height = Math.min(460, Math.max(300, width * (width < 520 ? 0.84 : 0.6)), Math.max(280, innerHeight - 100));
  const known = f.beats + f.ratings + f.tests > 0;
  const tests = new Set(list.filter((r) => r.test).map((r) => r.id));
  const drawn = f.lessons.filter((l) => l.at > Date.now() - 365 * DAY);

  return (
    <div class="stack">
      <FitnessHead at="Fitness" />
      <div class="detail">
        <div class="detail-lap" ref={ref} style={{ height: `${height}px` }}>
          {width > 0 && (
            <PowerLap holds={holds} ftp={p.ftp} width={width} height={height} band={Math.min(62, Math.max(38, width * 0.09))} margin={4} picked={picked} onPick={setPicked}>
              <div class="next-card next-card-plain">
                <div class="next-body">
                  <p class="next-for">{picked === FTP_AT ? 'FTP' : spell(hold.seconds)}</p>
                  <p class="hold num">
                    {hold.watts}
                    <small>W</small>
                  </p>
                  <p class="next-meta">
                    <span>{one(hold.watts / p.weight)} W/kg</span>
                  </p>
                </div>
              </div>
            </PowerLap>
          )}
        </div>
        <div class="detail-side">
          <State known={known} onNumbers={() => setAsking(true)} />
          <Holds list={holds.filter((h) => SHORT.includes(h.seconds))} />
        </div>
      </div>

      <div class="charts">
        {drawn.length > 2 && known && <FtpChart lessons={drawn} tests={tests} />}
        <Pulse />
        <div class="stack">
          <Zones />
          <Goal />
        </div>
        {form.value.length >= 7 && <FormChart curve={form.value.slice(-120)} />}
      </div>
      <p class="small soft">
        <a href={href('/fitness/about')}>How it works</a>
      </p>
      {asking && <NumbersSheet onClose={() => setAsking(false)} />}
    </div>
  );
}

/** How sure the FTP is, where it is going, and what else follows from it. */
function State({ known, onNumbers }: { known: boolean; onNumbers(): void }) {
  const p = profile.value;
  const f = fitness.value;
  const idea = better.value;
  const month = f.lessons.findLast((l) => l.at < Date.now() - 28 * DAY);
  const gained = month && month.doubt < 0.1 ? Math.round(f.ftp - month.after) : null;
  const tested = realRides.value.some((r) => r.test && r.startedAt > Date.now() - 60 * DAY);
  return (
    <>
      <Facts
        list={[
          [known && `${Math.round(f.ftp * (1 - f.doubt))}–${Math.round(f.ftp * (1 + f.doubt))}`, 'W, likely FTP'],
          [known && gained !== null && signed(gained), 'W in 4 weeks'],
          [Math.round(estimateVo2max(sustained(p.ftp, 300), p.weight)), 'VO2 max'],
        ]}
      />
      {(!known || (f.doubt > 0.06 && !tested)) && (
        <div class="actions">
          <a class="btn btn-small" href={href('/workouts/ftp-ramp')}>
            Ramp test
          </a>
          {!p.set && (
            <button class="btn btn-small btn-line" onClick={onNumbers}>
              My numbers
            </button>
          )}
        </div>
      )}
      {idea && (
        <div class="notice">
          <p>
            Workouts use <b>{p.ftp} W</b>
          </p>
          <button class="btn btn-small btn-line" onClick={() => void saveProfile({ ftp: idea }, { by: 'rides' }).then(() => toast(`FTP is now ${idea} W`))}>
            Use {idea} W
          </button>
        </div>
      )}
    </>
  );
}

/** Watts for a minute up to five hours: what should be possible, and what has been done. */
const Holds = ({ list }: { list: Hold[] }) => (
  <table class="holds">
    <thead>
      <tr>
        <th>W</th>
        {list.map((h) => (
          <th key={h.seconds}>{spell(h.seconds)}</th>
        ))}
      </tr>
    </thead>
    <tbody>
      <tr>
        <th>can</th>
        {list.map((h) => (
          <td key={h.seconds}>
            <b>{h.watts}</b>
          </td>
        ))}
      </tr>
      {list.some((h) => h.best) && (
        <tr>
          <th>did</th>
          {list.map((h) => (
            <td key={h.seconds}>{h.best ?? '–'}</td>
          ))}
        </tr>
      )}
    </tbody>
  </table>
);

/** Heart rate at the same power over time: fewer beats for the same watts. */
function Pulse() {
  const f = fitness.value;
  const today = dayKey(new Date());
  const list = f.lessons.filter((l) => l.heart !== undefined && l.at > Date.now() - 365 * DAY);
  if (list.length < 3) return null;
  const watts = Math.round((profile.value.ftp * 0.7) / 10) * 10;
  const first = dayKey(new Date(list[0]!.at));
  const days: string[] = [];
  for (let d = first < addDays(today, -13) ? first : addDays(today, -13); d <= today; d = addDays(d, 1)) days.push(d);
  const points = [...new Map(list.map((l) => [dayKey(new Date(l.at)), heartThen(l, watts)])).entries()].map(([d, value]) => ({ date: d, value }));
  const before = list.findLast((l) => l.at < Date.now() - 28 * DAY);
  const fewer = before ? Math.round(heartThen(before, watts) - heartFor(f, watts)) : 0;
  return <TrendChart title={`Heart rate at ${watts} W`} unit="bpm" points={points} days={days} {...(before && fewer ? { note: `${signed(-fewer)} in 4 weeks` } : {})} />;
}

/** An FTP to aim for, and how long that takes. */
function Goal() {
  const { ftp, weight, race } = profile.value;
  const goal = race?.ftp;
  const gain = goal ? goal / ftp - 1 : 0;
  return (
    <div class="chart">
      <div class="goal">
        <NumberField label="FTP goal" unit="W" value={goal} min={60} max={600} placeholder={String(Math.round((ftp * 1.1) / 5) * 5)} onChange={(v) => void saveProfile({ race: { ...race, ...(v ? { ftp: v } : { ftp: undefined }) } })} />
        {goal && (
          <Facts
            list={
              gain <= 0.005
                ? [['0', 'W to go']]
                : [
                    [`+${goal - ftp}`, `W, ${Math.round(gain * 100)}%`],
                    [one(goal / weight), 'W/kg'],
                    inTime(gain, ftp / weight),
                  ]
            }
          />
        )}
      </div>
    </div>
  );
}

/** The zones with watts, and the heart rate that belongs to them. */
function Zones() {
  const { ftp } = profile.value;
  const f = fitness.value;
  const beats = (n: number): string => {
    const [low, high] = powerZoneRange(n, ftp);
    // Above threshold the heart rate never settles, so there is nothing to compare with.
    if (n > 4 || !high) return '–';
    const to = Math.round(heartFor(f, Math.min(high, ftp)));
    return n === 1 ? `<${to}` : `${Math.round(heartFor(f, low))}–${to}`;
  };
  return (
    <div class="chart">
      <table class="laps zones">
        <thead>
          <tr>
            <th>Zones</th>
            <th>W</th>
            {f.beats >= 3 && <th>bpm</th>}
          </tr>
        </thead>
        <tbody>
          {POWER_ZONES.map((z) => (
            <tr key={z.n}>
              <td>
                <i style={{ background: `var(--z${z.n})` }} />
                {z.name}
              </td>
              <td>{rangeText(z.n, ftp).replace(' W', '')}</td>
              {f.beats >= 3 && <td>{beats(z.n)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

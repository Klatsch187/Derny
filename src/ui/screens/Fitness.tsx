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
import { FitnessHead } from '../components/FitnessHead';
import { NumberField, NumbersSheet } from '../components/NumbersSheet';
import { PowerLap, type Hold } from '../components/PowerLap';
import { basis } from '../components/Taught';
import { count, date, hours, one } from '../format';
import { useKeys, useSize } from '../hooks';
import { href } from '../router';
import { toast } from '../toast';
import { rangeText } from './WorkoutDetail';

const DAY = 86_400_000;
/** From a minute to five hours. The FTP is what lasts for about 40 minutes. */
const SPANS = [60, 120, 300, 600, 1200, 1800, 2400, 3600, 5400, 7200, 10_800, 14_400, 18_000];
const FTP_AT = SPANS.indexOf(2400);

const spell = (s: number) => (s === 60 ? '1 minute' : s < 3600 ? `${s / 60} minutes` : s === 3600 ? '1 hour' : s === 5400 ? '1½ hours' : `${s / 3600} hours`);

/** A stretch of time, given in weeks. */
export function stretch(weeks: number): string {
  if (weeks < 9) return count(weeks, 'week');
  return count(Math.round(weeks / 4.35), 'month');
}

/** How long an improvement takes with regular training. */
export function inTime(gain: number, wattsPerKilo: number): string {
  const w = weeksFor(gain, wattsPerKilo);
  if (!w) return 'That is more than a season of training usually brings. Take it in smaller steps.';
  const [soon, late] = w;
  if (late === null) return `With regular training it takes at least ${stretch(soon)}, and not everybody gets there.`;
  const [a, b] = [stretch(soon), stretch(late)];
  return a === b ? `With regular training that usually takes about ${a}.` : `With regular training that usually takes between ${a} and ${b}.`;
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
                  <p class="hold num">
                    {hold.watts}
                    <small>W</small>
                  </p>
                  <p class="next-for">{picked === FTP_AT ? 'Your FTP, for about 40 minutes' : `for ${spell(hold.seconds)}`}</p>
                  <p class="next-meta">
                    <span>{one(hold.watts / p.weight)} W per kilo</span>
                    {hold.best && <span>best {hold.best} W</span>}
                  </p>
                </div>
              </div>
            </PowerLap>
          )}
        </div>
        <div class="detail-side">
          {known ? <Known /> : <Unknown onNumbers={() => setAsking(true)} />}
          <p class="small soft">Each block of the lap is what you should be able to hold for that long when you go all out. The white line is the best you have done in three months. Tap a block to read it.</p>
        </div>
      </div>

      <div class="charts">
        {drawn.length > 2 && known && <FtpChart lessons={drawn} tests={tests} />}
        <Pulse />
        <Lasting />
        <Goal />
        <Zones />
        <Ceiling />
        {form.value.length >= 7 && <FormChart curve={form.value.slice(-120)} />}
      </div>
      <p>
        <a href={href('/fitness/about')}>How Derny works this out</a>
      </p>
      {asking && <NumbersSheet onClose={() => setAsking(false)} />}
    </div>
  );
}

/** What the estimate says, how sure it is, and what would make it surer. */
function Known() {
  const f = fitness.value;
  const p = profile.value;
  const idea = better.value;
  const month = f.lessons.findLast((l) => l.at < Date.now() - 28 * DAY);
  const gained = month && month.doubt < 0.1 ? Math.round(f.ftp - month.after) : 0;
  const words = basis();
  const from = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0];
  const tested = realRides.value.some((r) => r.test && r.startedAt > Date.now() - 60 * DAY);
  return (
    <>
      <p class="verdict">
        Your FTP is between {Math.round(f.ftp * (1 - f.doubt))} and {Math.round(f.ftp * (1 + f.doubt))} W.
      </p>
      <p>
        That rests on {from}.{Math.abs(gained) >= 2 && ` In four weeks it has gone ${gained > 0 ? 'up' : 'down'} by ${Math.abs(gained)} W.`}
        {!f.beats && ' With a heart rate, every ride would say more.'}
        {!f.ratings && ' If you tell Derny after a ride how hard it was, every ride says more.'}
        {f.doubt > 0.06 && !tested && (
          <>
            {' '}
            A <a href={href('/workouts/ftp-ramp')}>ramp test</a> makes it surer in 25 minutes.
          </>
        )}
      </p>
      {idea && (
        <div class="notice">
          <p>
            Your workouts still use {p.ftp} W{p.learn === false ? '' : ' and move there step by step'}.
          </p>
          <button class="btn btn-small btn-line" onClick={() => void saveProfile({ ftp: idea }, { by: 'rides' }).then(() => toast(`FTP is now ${idea} W`))}>
            Use {idea} W now
          </button>
        </div>
      )}
    </>
  );
}

function Unknown({ onNumbers }: { onNumbers(): void }) {
  const p = profile.value;
  return (
    <>
      <p class="verdict">{p.set ? 'Your rides will show how fit you really are.' : 'Derny doesn’t know you yet.'}</p>
      <p>
        This lap belongs to a rider with {p.ftp} W{p.set ? ', the number you gave' : ''}. From your first ride on, Derny compares your heart rate and how hard it felt with what it should have been, and corrects the number bit by bit. A <a href={href('/workouts/ftp-ramp')}>ramp test</a> finds it in 25 minutes.
      </p>
      {!p.set && (
        <button class="btn" onClick={onNumbers}>
          Enter my numbers
        </button>
      )}
    </>
  );
}

/** Heart rate at the same power over time: fewer beats for the same watts. */
function Pulse() {
  const f = fitness.value;
  const today = dayKey(new Date());
  const list = f.lessons.filter((l) => l.heart !== undefined && l.at > Date.now() - 365 * DAY);
  if (list.length < 3) {
    return (
      <div class="chart soon">
        <h3>Your heart at the same power</h3>
        <p class="soft">Shows up after three rides with a heart rate. Fewer beats for the same watts are the clearest sign of getting fitter.</p>
      </div>
    );
  }
  const watts = Math.round((profile.value.ftp * 0.7) / 10) * 10;
  const first = dayKey(new Date(list[0]!.at));
  const days: string[] = [];
  for (let d = first < addDays(today, -13) ? first : addDays(today, -13); d <= today; d = addDays(d, 1)) days.push(d);
  const points = [...new Map(list.map((l) => [dayKey(new Date(l.at)), heartThen(l, watts)])).entries()].map(([d, value]) => ({ date: d, value }));
  const before = list.findLast((l) => l.at < Date.now() - 28 * DAY);
  const fewer = before ? Math.round(heartThen(before, watts) - heartFor(f, watts)) : 0;
  const note = fewer >= 1 ? `${count(fewer, 'beat')} fewer than four weeks ago: you are getting fitter.` : fewer <= -1 ? `${count(-fewer, 'beat')} more than four weeks ago. Heat, stress and too little sleep do that too.` : 'Fewer beats for the same watts mean that you are getting fitter.';
  return <TrendChart title={`Your heart at ${watts} W`} unit="bpm" points={points} days={days} note={note} />;
}

/** How much of the power is left after hours. */
function Lasting() {
  const { ftp } = profile.value;
  const { fade, longest } = endurance.value;
  const best = sustained(1, 18_000, 0.095);
  const mine = sustained(1, 18_000, fade);
  const steady = realRides.value.find((r) => r.summary.seconds >= 75 * 60 && r.summary.drift !== null && r.startedAt > Date.now() - 42 * DAY);
  return (
    <div class="chart">
      <div class="chart-head">
        <h3>Endurance</h3>
        <p class="chart-now">
          <b class="num">{Math.round(mine * 100)}</b> % of your FTP after five hours
        </p>
      </div>
      <dl class="facts">
        {[3600, 10_800, 18_000].map((s) => (
          <div key={s}>
            <dd class="num">{Math.round(sustained(ftp, s, fade))}</dd>
            <dt>W for {spell(s)}</dt>
          </div>
        ))}
      </dl>
      <p class="small soft chart-note" style={{ marginTop: '16px' }}>
        {longest ? `Judged by your longest ride lately, ${hours(longest * 60)}, and your hours a week. ` : 'Derny knows no long rides of yours yet, so this is what a hobby rider usually holds. '}
        {mine < best - 0.03 ? `Riders who are used to long days hold about ${Math.round(best * 100)}%. Long, easy rides bring you closer.` : 'That is as good as it gets with long rides behind you.'}
        {steady && ` In your ride on ${date(steady.startedAt)}, ${steady.summary.drift! > 5 ? `your heart had to work ${one(steady.summary.drift!)}% harder in the second half, so that length still costs you.` : 'your heart stayed calm to the end, so you are ready for longer ones.'}`}
      </p>
    </div>
  );
}

/** An FTP to aim for, and how long that takes. */
function Goal() {
  const { ftp, weight, race } = profile.value;
  const goal = race?.ftp;
  const gain = goal ? goal / ftp - 1 : 0;
  return (
    <div class="chart">
      <div class="chart-head">
        <h3>A goal for your FTP</h3>
      </div>
      <div class="goal">
        <NumberField label="I want to reach" unit="W" value={goal} min={60} max={600} placeholder={String(Math.round((ftp * 1.1) / 5) * 5)} onChange={(v) => void saveProfile({ race: { ...race, ...(v ? { ftp: v } : { ftp: undefined }) } })} />
        <p>
          {!goal ? (
            <span class="soft">Derny tells you how far away it is.</span>
          ) : gain <= 0.005 ? (
            `You are there: Derny uses ${ftp} W.`
          ) : (
            <>
              <b>
                {goal - ftp} W more, or {Math.round(gain * 100)}%.
              </b>{' '}
              That would be {one(goal / weight)} W per kilo. {inTime(gain, ftp / weight)}
            </>
          )}
        </p>
      </div>
      <p class="small soft">
        For a race, look at <a href={href('/fitness/races')}>what you need there</a>.
      </p>
    </div>
  );
}

/** The zones with watts, and the heart rate that belongs to them. */
function Zones() {
  const { ftp } = profile.value;
  const f = fitness.value;
  const beats = (n: number): string => {
    if (f.beats < 3) return '';
    const [low, high] = powerZoneRange(n, ftp);
    // Above threshold the heart rate never settles, so there is nothing to compare with.
    if (n === 1) return `below ${Math.round(heartFor(f, high!))} bpm`;
    if (n <= 4 && high) return `${Math.round(heartFor(f, low))} to ${Math.round(heartFor(f, Math.min(high, ftp)))} bpm`;
    return 'as high as it goes';
  };
  return (
    <div class="chart">
      <div class="chart-head">
        <h3>Your zones</h3>
        <p class="small soft chart-note">{f.beats < 3 ? 'All watts follow from your FTP. After three rides with a heart rate you will see here which beats belong to them.' : 'All watts follow from your FTP. The heart rates are what your own rides showed, on a normal day and in the first half hour.'}</p>
      </div>
      <ul class="zone-list zone-list-beats">
        {POWER_ZONES.map((z) => (
          <li key={z.n}>
            <i style={{ background: `var(--z${z.n})` }} />
            <b>{z.name}</b>
            <span class="soft tnum">{rangeText(z.n, ftp)}</span>
            {f.beats >= 3 && <span class="soft tnum">{beats(z.n)}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** VO2 max from the power for five minutes. */
function Ceiling() {
  const { ftp, weight } = profile.value;
  const five = sustained(ftp, 300);
  const v = estimateVo2max(five, weight);
  return (
    <div class="chart">
      <div class="chart-head">
        <h3>Estimated VO2 max</h3>
        <p class="chart-now">
          <b class="num">{Math.round(v)}</b> ml/kg/min
        </p>
        <p class="small soft chart-note">
          How much oxygen your body can use, from the {Math.round(five)} W you should hold for five minutes and your weight of {one(weight)} kg. Estimates like this one, also those of watches, are often off by five or more. Read it as a trend.
        </p>
      </div>
    </div>
  );
}

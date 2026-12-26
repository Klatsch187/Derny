import { useMemo, useState } from 'preact/hooks';
import { addDays, dayKey } from '../../lib/metrics/form';
import { estimateVo2max } from '../../lib/metrics/heart';
import { readiness, usualRange } from '../../lib/metrics/ready';
import { body, form, profile, realRides, saveBody } from '../../lib/store/state';
import type { BodyEntry } from '../../lib/store/types';
import { FormChart, TrendChart } from '../charts/Trends';
import { NumberField } from '../components/NumbersSheet';
import { Sheet } from '../components/Sheet';
import { date, one } from '../format';
import { href } from '../router';
import { toast } from '../toast';

type Key = 'hrv' | 'restingHr' | 'weight' | 'sleep';

const points = (list: BodyEntry[], k: Key) => list.flatMap((b) => (b[k] === undefined ? [] : [{ date: b.date, value: b[k]! }]));

export function Health() {
  const [logging, setLogging] = useState(false);
  const [span, setSpan] = useState(90);
  const list = body.value;
  const today = dayKey(new Date());
  const days = useMemo(() => Array.from({ length: span }, (_, i) => addDays(today, i - span + 1)), [span, today]);
  const hrv = points(list, 'hrv');
  const rest = points(list, 'restingHr');
  const weight = points(list, 'weight');
  const sleep = points(list, 'sleep');
  const hrvRange = usualRange(hrv.map((p) => p.value));
  const restRange = usualRange(rest.map((p) => p.value));
  const curve = form.value.slice(-span);
  const ready = readiness(list, today);

  return (
    <div class="stack">
      <div class="head">
        <h1>Health</h1>
        <div class="actions">
          <button class="btn btn-line" onClick={() => setLogging(true)}>
            Log numbers
          </button>
          <a class="btn btn-main" href={href('/health/check')}>
            Morning check
          </a>
        </div>
      </div>
      {ready && <p class="verdict">{ready.text}</p>}

      {(list.length > 0 || curve.length > 0) && (
        <div class="choice" role="group" aria-label="Period">
          {[
            [30, '1 month'],
            [90, '3 months'],
            [365, '1 year'],
          ].map(([d, l]) => (
            <button key={d} aria-pressed={span === d} onClick={() => setSpan(d as number)}>
              {l}
            </button>
          ))}
        </div>
      )}

      <div class="charts">
        {curve.length >= 7 ? <FormChart curve={curve} /> : <Soon title="Fitness and form">Shows up after a week with rides. It weighs what you have built against how tired you are.</Soon>}
        {hrv.length ? (
          <TrendChart title="Heart rate variability" unit="ms" points={hrv} days={days} band={hrvRange} note={hrvRange ? 'The band is your usual range. A few days below it often mean stress, illness or hard training.' : 'After ten mornings you will see your usual range here.'} />
        ) : (
          <Soon title="Heart rate variability">Two quiet minutes with your heart rate strap in the morning. More variation between beats usually means you are recovered.</Soon>
        )}
        {rest.length ? <TrendChart title="Resting heart rate" unit="bpm" points={rest} days={days} band={restRange} /> : <Soon title="Resting heart rate">The morning check measures it along with HRV.</Soon>}
        {weight.length ? (
          <TrendChart title="Weight" unit="kg" points={weight} days={days} digits={1} note={`${one(profile.value.ftp / profile.value.weight)} W/kg at FTP`} />
        ) : (
          <Soon title="Weight">Log it now and then to see watts per kilo.</Soon>
        )}
        {sleep.length > 0 && <TrendChart title="Sleep" unit="hours" points={sleep} days={days} digits={1} />}
        <Estimate />
      </div>
      <p class="small faint">These numbers are for training, not for diagnosis. If something about your heart worries you, see a doctor.</p>
      {logging && <LogSheet onClose={() => setLogging(false)} />}
    </div>
  );
}

const Soon = ({ title, children }: { title: string; children: string }) => (
  <div class="chart soon">
    <h3>{title}</h3>
    <p class="soft">{children}</p>
  </div>
);

/** VO2 max from the best five minutes, for riders without a lab. */
function Estimate() {
  const { weight } = profile.value;
  const since = Date.now() - 90 * 86_400_000;
  const top = realRides.value.filter((r) => r.startedAt >= since && r.summary.peaks[300]).sort((a, b) => b.summary.peaks[300]! - a.summary.peaks[300]!)[0];
  if (!top) return null;
  const w = top.summary.peaks[300]!;
  return (
    <div class="chart">
      <div class="chart-head">
        <h3>Estimated VO2 max</h3>
        <p class="chart-now">
          <b class="num">{Math.round(estimateVo2max(w, weight))}</b> ml/kg/min
        </p>
        <p class="small soft chart-note">
          From your best five minutes in three months: {w} W on {date(top.startedAt)}, with the formula of Sitko and others (2021). It only gets close to the truth if those five minutes were all you had.
        </p>
      </div>
    </div>
  );
}

function LogSheet({ onClose }: { onClose(): void }) {
  const today = dayKey(new Date());
  const [day, setDay] = useState(today);
  const before = body.value.find((b) => b.date === day);
  const [v, setV] = useState<Partial<Record<Key, number | undefined>>>({});
  const field = (k: Key) => (x: number | undefined) => setV((o) => ({ ...o, [k]: x }));
  return (
    <Sheet title="Log numbers" onClose={onClose}>
      <label class="field">
        <span>Day</span>
        <input class="input" type="date" value={day} max={today} onChange={(e) => (setDay(e.currentTarget.value || today), setV({}))} />
      </label>
      <div class="pair" key={day}>
        <NumberField label="Weight" unit="kg" value={before?.weight} min={30} max={200} step={0.1} onChange={field('weight')} />
        <NumberField label="Sleep" unit="h" value={before?.sleep} min={0} max={16} step={0.1} onChange={field('sleep')} />
        <NumberField label="Resting heart rate" unit="bpm" value={before?.restingHr} min={30} max={110} onChange={field('restingHr')} />
        <NumberField label="HRV (RMSSD)" unit="ms" value={before?.hrv} min={5} max={250} onChange={field('hrv')} />
      </div>
      <p class="small soft">Leave out what you didn't measure.</p>
      <button
        class="btn btn-main"
        disabled={!Object.keys(v).length}
        onClick={() => {
          void saveBody(day, v).then(() => toast(`Logged for ${date(day)}`));
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}

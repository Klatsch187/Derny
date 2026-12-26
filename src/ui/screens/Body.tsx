import { useMemo, useState } from 'preact/hooks';
import { addDays, dayKey } from '../../lib/metrics/form';
import { readiness, usualRange } from '../../lib/metrics/ready';
import { body, profile } from '../../lib/store/state';
import type { BodyEntry } from '../../lib/store/types';
import { TrendChart } from '../charts/Trends';
import { BodySheet } from '../components/BodySheet';
import { FitnessHead } from '../components/FitnessHead';
import { one } from '../format';
import { href } from '../router';

type Key = 'hrv' | 'restingHr' | 'weight' | 'sleep';

const points = (list: BodyEntry[], k: Key) => list.flatMap((b) => (b[k] === undefined ? [] : [{ date: b.date, value: b[k]! }]));

export function Body() {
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
  const ready = readiness(list, today);

  return (
    <div class="stack">
      <FitnessHead at="Body" />
      {ready && <p class="verdict">{ready.text}</p>}
      <div class="actions">
        <a class="btn btn-main" href={href('/fitness/check')}>
          Morning check
        </a>
        <button class="btn btn-line" onClick={() => setLogging(true)}>
          Log numbers
        </button>
      </div>

      {list.length > 0 && (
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
        {hrv.length ? (
          <TrendChart title="Heart rate variability" unit="ms" points={hrv} days={days} band={hrvRange} note={hrvRange ? 'The band is your usual range. A few days below it often mean stress, illness or hard training.' : 'After ten mornings you will see your usual range here.'} />
        ) : (
          <Soon title="Heart rate variability">Two quiet minutes with a heart rate strap in the morning, or the number your watch measured at night. More variation between beats usually means you are recovered.</Soon>
        )}
        {rest.length ? <TrendChart title="Resting heart rate" unit="bpm" points={rest} days={days} band={restRange} /> : <Soon title="Resting heart rate">The morning check measures it along with HRV.</Soon>}
        {weight.length ? (
          <TrendChart title="Weight" unit="kg" points={weight} days={days} digits={1} note={`${one(profile.value.ftp / profile.value.weight)} W/kg at FTP`} />
        ) : (
          <Soon title="Weight">Log it now and then to see watts per kilo.</Soon>
        )}
        {sleep.length > 0 && <TrendChart title="Sleep" unit="hours" points={sleep} days={days} digits={1} />}
      </div>
      <p class="small faint">These numbers are for training, not for diagnosis. If something about your heart worries you, see a doctor.</p>
      {logging && <BodySheet onClose={() => setLogging(false)} />}
    </div>
  );
}

const Soon = ({ title, children }: { title: string; children: string }) => (
  <div class="chart soon">
    <h3>{title}</h3>
    <p class="soft">{children}</p>
  </div>
);

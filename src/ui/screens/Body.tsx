import { useMemo, useState } from 'preact/hooks';
import { addDays, dayKey } from '../../lib/metrics/form';
import { readiness, usualRange } from '../../lib/metrics/ready';
import { body, profile } from '../../lib/store/state';
import type { BodyEntry } from '../../lib/store/types';
import { TrendChart } from '../charts/Trends';
import { BodySheet } from '../components/BodySheet';
import { Facts } from '../components/Facts';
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
      {ready && (
        <p class="verdict">
          {ready.text}
          {ready.tired && ': easy day'}
        </p>
      )}
      <div class="actions">
        <a class="btn btn-main" href={href('/fitness/check')}>
          Morning check
        </a>
        <button class="btn btn-line" onClick={() => setLogging(true)}>
          Log
        </button>
      </div>

      {list.length > 1 && (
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

      <Facts
        list={[
          [hrv.at(-1)?.value ?? '–', 'HRV, ms'],
          [rest.at(-1)?.value ?? '–', 'resting bpm'],
          [weight.length ? one(weight.at(-1)!.value) : '–', 'kg'],
          [sleep.length ? one(sleep.at(-1)!.value) : '–', 'h sleep'],
        ]}
      />
      <div class="charts">
        {hrv.length > 1 && <TrendChart title="HRV" unit="ms" points={hrv} days={days} band={hrvRange} />}
        {rest.length > 1 && <TrendChart title="Resting heart rate" unit="bpm" points={rest} days={days} band={restRange} />}
        {weight.length > 1 && <TrendChart title="Weight" unit="kg" points={weight} days={days} digits={1} note={`${one(profile.value.ftp / profile.value.weight)} W/kg`} />}
        {sleep.length > 1 && <TrendChart title="Sleep" unit="h" points={sleep} days={days} digits={1} />}
      </div>
      <p class="small faint">Not for diagnosis. If something about your heart worries you, see a doctor.</p>
      {logging && <BodySheet onClose={() => setLogging(false)} />}
    </div>
  );
}

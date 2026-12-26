import { useState } from 'preact/hooks';
import { estimateMaxHr } from '../../lib/metrics/heart';
import { profile, saveProfile } from '../../lib/store/state';
import { href } from '../router';
import { toast } from '../toast';
import { Sheet } from './Sheet';

/** A number field that only reports sensible values. */
export function NumberField(p: { label: string; unit: string; value: number | undefined; min: number; max: number; step?: number; onChange(v: number | undefined): void; placeholder?: string }) {
  const [text, setText] = useState(p.value === undefined ? '' : String(p.value));
  const v = Number(text.replace(',', '.'));
  const bad = text !== '' && !(v >= p.min && v <= p.max);
  return (
    <label class="field">
      <span>{p.label}</span>
      <span class="with-unit">
        <input
          class="input"
          type="text"
          inputMode="decimal"
          value={text}
          placeholder={p.placeholder ?? ''}
          aria-invalid={bad}
          onInput={(e) => {
            const t = e.currentTarget.value;
            setText(t);
            const n = Number(t.replace(',', '.'));
            if (t.trim() === '') p.onChange(undefined);
            else if (n >= p.min && n <= p.max) p.onChange(p.step ? Math.round(n / p.step) * p.step : Math.round(n));
          }}
        />
        <i>{p.unit}</i>
      </span>
      {bad && (
        <small class="small">
          Between {p.min} and {p.max}.
        </small>
      )}
    </label>
  );
}

export function NumbersSheet({ onClose }: { onClose(): void }) {
  const p = profile.value;
  const [n, setN] = useState({ ftp: p.ftp, weight: p.weight, maxHr: p.maxHr, restingHr: p.restingHr });
  const [age, setAge] = useState<number>();
  const last = p.ftpHistory.findLast((h) => !h.by);
  const [guess, setGuess] = useState(last?.ftp === p.ftp ? last.guess : undefined);
  const set = (k: keyof typeof n) => (v: number | undefined) => v !== undefined && setN((o) => ({ ...o, [k]: v }));
  return (
    <Sheet title="Your numbers" onClose={onClose}>
      <NumberField label="FTP" unit="W" value={n.ftp} min={50} max={600} onChange={set('ftp')} />
      <div class="choice choice-wide" role="group" aria-label="Where this FTP comes from">
        {[false, true].map((g) => (
          <button key={String(g)} aria-pressed={guess === g} onClick={() => setGuess(g)}>
            {g ? 'A guess' : 'From a test'}
          </button>
        ))}
      </div>
      <p class="small soft">
        Not sure? Start with twice your weight in kilos and call it a guess. The{' '}
        <a href={href('/workouts/ftp-ramp')} onClick={onClose}>
          ramp test
        </a>{' '}
        finds it in 25 minutes, and your rides correct it bit by bit.
      </p>
      <div class="pair">
        <NumberField label="Weight" unit="kg" value={n.weight} min={30} max={200} step={0.1} onChange={set('weight')} />
        <NumberField label="Resting heart rate" unit="bpm" value={n.restingHr} min={30} max={110} onChange={set('restingHr')} />
      </div>
      <div class="pair">
        <NumberField key={`max${age ?? ''}`} label="Maximum heart rate" unit="bpm" value={n.maxHr} min={120} max={230} onChange={set('maxHr')} />
        <NumberField
          label="Or estimate it from age"
          unit="years"
          value={age}
          min={10}
          max={95}
          onChange={(v) => {
            if (v === undefined) return;
            setAge(v);
            setN((o) => ({ ...o, maxHr: estimateMaxHr(v) }));
          }}
        />
      </div>
      <button
        class="btn btn-main"
        onClick={() => {
          void saveProfile({ ...n, set: true }, guess === undefined || (guess === last?.guess && n.ftp === p.ftp) ? {} : { guess }).then(() => toast('Numbers saved'));
          onClose();
        }}
      >
        Save numbers
      </button>
    </Sheet>
  );
}

import { useState } from 'preact/hooks';
import { dayKey } from '../../lib/metrics/form';
import { body, saveBody } from '../../lib/store/state';
import type { BodyEntry } from '../../lib/store/types';
import { date } from '../format';
import { toast } from '../toast';
import { NumberField } from './NumbersSheet';
import { Sheet } from './Sheet';

type Key = 'weight' | 'sleep' | 'restingHr' | 'hrv';

const FIELDS: Record<Key, { label: string; unit: string; min: number; max: number; step?: number }> = {
  weight: { label: 'Weight', unit: 'kg', min: 30, max: 200, step: 0.1 },
  sleep: { label: 'Sleep', unit: 'h', min: 0, max: 16, step: 0.1 },
  restingHr: { label: 'Resting heart rate', unit: 'bpm', min: 30, max: 110 },
  hrv: { label: 'HRV (RMSSD)', unit: 'ms', min: 5, max: 250 },
};

/** The body's numbers of a day, typed in. */
export function BodySheet({ title = 'Log numbers', fields = ['weight', 'sleep', 'restingHr', 'hrv'], note = "Leave out what you didn't measure.", onSaved, onClose }: { title?: string; fields?: Key[]; note?: string; onSaved?(): void; onClose(): void }) {
  const today = dayKey(new Date());
  const [day, setDay] = useState(today);
  const before: BodyEntry | undefined = body.value.find((b) => b.date === day);
  const [v, setV] = useState<Partial<Record<Key, number | undefined>>>({});
  return (
    <Sheet title={title} onClose={onClose}>
      <label class="field">
        <span>Day</span>
        <input class="input" type="date" value={day} max={today} onChange={(e) => (setDay(e.currentTarget.value || today), setV({}))} />
      </label>
      <div class="pair" key={day}>
        {fields.map((k) => (
          <NumberField key={k} {...FIELDS[k]} value={before?.[k]} onChange={(x) => setV((o) => ({ ...o, [k]: x }))} />
        ))}
      </div>
      <p class="small soft">{note}</p>
      <button
        class="btn btn-main"
        disabled={!Object.keys(v).length}
        onClick={() => {
          void saveBody(day, v).then(() => {
            toast(`Logged for ${date(day)}`);
            onSaved?.();
          });
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}

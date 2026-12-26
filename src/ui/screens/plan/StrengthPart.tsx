import { recommend, spell } from '../../../lib/plan/advise';
import { outline } from '../../../lib/plan/build';
import { anyStrength, strengthOf } from '../../../lib/plan/strength';
import type { Muscles, PlanInput, Strength } from '../../../lib/plan/types';
import { todayKey } from '../../../lib/today';
import { Stepper } from '../../components/Stepper';
import { edit } from './draft';
import { Pick } from './Pick';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const WORDS = ['three', 'four', 'five', 'six', 'seven'];
const often = (n: number) => (n ? `${n} a week` : 'none');

/** The rider's own strength training: how often, for which muscles, and on which days. */
export function StrengthPart({ input, tri }: { input: PlanInput; tri: boolean }) {
  const s = strengthOf(input);
  const any = anyStrength(s);
  const set = (patch: Partial<Strength>) => {
    const { fixed, ...rest } = { ...s, ...patch };
    edit({ strength: fixed ? { ...rest, fixed } : rest });
  };
  /** Starts from the days Derny would pick. */
  const fix = () => {
    const fixed: (Muscles | null)[] = Array(7).fill(null);
    for (const x of outline(input, recommend(input).style, todayKey()).slots) if (x.sport === 'strength') fixed[x.day] = x.kind === 'legs' ? 'legs' : 'other';
    set({ fixed });
  };
  const left = 7 - s.legs - s.other;
  return (
    <section class="setup-strength">
      <div>
        <h2>Strength training</h2>
        <p class="soft">
          It comes on top of these hours. What you do there is up to you: Derny only plans when, and keeps hard {tri ? 'rides and runs' : 'rides'} away from tired legs.
        </p>
      </div>
      {!s.fixed && (
        <div class="tunes">
          <Stepper label="Leg days" value={often(s.legs)} onStep={(d) => set({ legs: clamp(s.legs + d, 0, Math.min(3, 6 - s.other)) })} />
          <Stepper label="Upper body" value={often(s.other)} onStep={(d) => set({ other: clamp(s.other + d, 0, 6 - s.legs) })} />
          {any && <p class="small soft">A session for the whole body counts as a leg day.</p>}
        </div>
      )}
      {(any || s.fixed) && (
        <>
          <Pick
            label="On which days?"
            value={s.fixed ? 'fixed' : 'free'}
            options={[
              ['free', 'Derny picks them'],
              ['fixed', 'I pick them'],
            ]}
            onPick={(v) => (v === 'free' ? set({ fixed: undefined, legs: Math.min(3, s.legs), other: s.other }) : s.fixed || fix())}
          />
          {s.fixed && (
            <div class="tunes">
              <WeekPick value={s.fixed} onChange={(fixed) => set({ fixed })} />
              <p class="small soft">Tap a day to change it. A session for the whole body counts as a leg day.</p>
            </div>
          )}
          <div class="tunes">
            <Stepper label="Length of each" value={spell(s.minutes)} onStep={(d) => set({ minutes: clamp((Math.round(s.minutes / 15) + d) * 15, 15, 150) })} />
          </div>
          <button class="switch" role="switch" aria-checked={s.sameDay} onClick={() => set({ sameDay: !s.sameDay })}>
            <span>
              <b>Same day as other training is fine</b>
              <small class="small soft">{s.sameDay ? 'Then other days can stay free. Best with three hours in between' : 'Strength training gets days of its own'}</small>
            </span>
            <i />
          </button>
          {s.legs > 2 ? (
            <p>Two leg days a week are enough to get stronger for riding. With {WORDS[s.legs - 3]}, only one other session a week can be hard, because they tire the same muscles.</p>
          ) : (
            !s.sameDay && any && <p>{left > 1 ? `That leaves ${left} days for ${tri ? 'riding, running and swimming' : 'riding'}.` : left ? `That leaves one day for ${tri ? 'everything else' : 'riding'}.` : `That leaves no day for ${tri ? 'anything else' : 'riding'}.`}</p>
          )}
        </>
      )}
    </section>
  );
}

const NEXT = new Map<Muscles | null, Muscles | null>([
  [null, 'legs'],
  ['legs', 'other'],
  ['other', null],
]);

/** Seven days to tap: nothing, legs, upper body. */
function WeekPick({ value, onChange }: { value: (Muscles | null)[]; onChange(v: (Muscles | null)[]): void }) {
  return (
    <div class="weekpick" role="group" aria-label="Days with strength training">
      {value.map((m, d) => (
        <button key={d} data-is={m ?? undefined} aria-label={`${DAYS[d]}: ${m === 'legs' ? 'legs' : m ? 'upper body' : 'none'}`} onClick={() => onChange(value.map((x, i) => (i === d ? NEXT.get(x)! : x)))}>
          <span>{DAYS[d]!.slice(0, 2)}</span>
          <b>{m === 'legs' ? 'Legs' : m ? 'Upper' : '–'}</b>
        </button>
      ))}
    </div>
  );
}

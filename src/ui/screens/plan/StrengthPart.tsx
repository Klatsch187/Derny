import { recommend } from '../../../lib/plan/advise';
import { spell } from '../../../lib/span';
import { outline } from '../../../lib/plan/build';
import { anyStrength, strengthOf } from '../../../lib/plan/strength';
import type { Muscles, PlanInput, Strength } from '../../../lib/plan/types';
import { todayKey } from '../../../lib/today';
import { Stepper } from '../../components/Stepper';
import { count } from '../../format';
import { edit } from './draft';
import { Pick } from './Pick';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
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
      <h2>Strength, on top</h2>
      {!s.fixed && (
        <div class="tunes">
          <Stepper label="Leg days" value={often(s.legs)} onStep={(d) => set({ legs: clamp(s.legs + d, 0, Math.min(3, 6 - s.other)) })} />
          <Stepper label="Upper body" value={often(s.other)} onStep={(d) => set({ other: clamp(s.other + d, 0, 6 - s.legs) })} />
          {any && <p class="small soft">Full body counts as a leg day</p>}
        </div>
      )}
      {(any || s.fixed) && (
        <>
          <Pick
            label="Days"
            value={s.fixed ? 'fixed' : 'free'}
            options={[
              ['free', 'Derny picks'],
              ['fixed', 'I pick'],
            ]}
            onPick={(v) => (v === 'free' ? set({ fixed: undefined, legs: Math.min(3, s.legs), other: s.other }) : s.fixed || fix())}
          />
          {s.fixed && (
            <div class="tunes">
              <WeekPick value={s.fixed} onChange={(fixed) => set({ fixed })} />
              <p class="small soft">Tap to change. Full body counts as a leg day</p>
            </div>
          )}
          <div class="tunes">
            <Stepper label="Length" value={spell(s.minutes)} onStep={(d) => set({ minutes: clamp((Math.round(s.minutes / 15) + d) * 15, 15, 150) })} />
          </div>
          <button class="switch" role="switch" aria-checked={s.sameDay} onClick={() => set({ sameDay: !s.sameDay })}>
            <span>
              <b>Same day as other training</b>
            </span>
            <i />
          </button>
          {s.legs > 2 ? (
            <p>2 leg days are enough. With {s.legs}, only 1 other session can be hard.</p>
          ) : (
            !s.sameDay && any && <p>
                Leaves {count(left, 'day')} for {tri ? 'the rest' : 'riding'}
              </p>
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

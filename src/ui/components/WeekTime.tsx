import { useRef, useState } from 'preact/hooks';
import { Stepper } from './Stepper';

/** How much time there is on each day: seven bars to pull up, or to set exactly with the buttons below. */

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MOST = 360;
const STEP = 15;
const TALL = 168; // px for six hours
const KNOB = 34;

/** 90 → "1:30" */
const short = (m: number) => (m ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : 'off');
const spoken = (m: number) => (m ? `${Math.floor(m / 60) ? `${Math.floor(m / 60)} hours ` : ''}${m % 60 ? `${m % 60} minutes` : ''}`.trim() : 'no training');
const snap = (m: number, to = STEP) => Math.min(MOST, Math.max(0, Math.round(m / to) * to));

export function WeekTime({ days, onChange }: { days: number[]; onChange(days: number[]): void }) {
  const [at, setAt] = useState(() => days.indexOf(Math.max(...days)));
  const drag = useRef<{ y: number; from: number } | null>(null);
  const set = (d: number, m: number) => {
    setAt(d);
    if (days[d] !== m) onChange(days.map((x, i) => (i === d ? m : x)));
  };
  const keys: Record<string, number> = { ArrowUp: STEP, ArrowRight: STEP, ArrowDown: -STEP, ArrowLeft: -STEP, PageUp: 60, PageDown: -60 };
  return (
    <div class="weektime">
      <ol>
        {days.map((m, d) => (
          <li key={d} data-on={d === at ? '' : undefined}>
            <span class="num weektime-value">{short(m)}</span>
            <div
              class="weektime-track"
              style={{ height: `${TALL + KNOB}px` }}
              onClick={(e) => {
                if (e.target !== e.currentTarget) return;
                const box = e.currentTarget.getBoundingClientRect();
                set(d, snap(((box.bottom - e.clientY - KNOB / 2) / TALL) * MOST, 30));
              }}
            >
              <i style={{ height: `${(m / MOST) * TALL + KNOB / 2}px` }} />
              <span
                class="weektime-knob"
                role="slider"
                tabIndex={0}
                aria-label={DAYS[d]}
                aria-valuemin={0}
                aria-valuemax={MOST}
                aria-valuenow={m}
                aria-valuetext={spoken(m)}
                style={{ bottom: `${(m / MOST) * TALL}px` }}
                onFocus={() => setAt(d)}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { y: e.clientY, from: m };
                  setAt(d);
                }}
                onPointerMove={(e) => {
                  if (drag.current) set(d, snap(drag.current.from + ((drag.current.y - e.clientY) / TALL) * MOST));
                }}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
                onKeyDown={(e) => {
                  const by = keys[e.key];
                  const to = e.key === 'Home' ? 0 : e.key === 'End' ? MOST : by === undefined ? null : snap(m + by);
                  if (to === null) return;
                  e.preventDefault();
                  set(d, to);
                }}
              />
            </div>
            <span class="weektime-day">{DAYS[d]!.slice(0, 2)}</span>
          </li>
        ))}
      </ol>
      <Stepper label={DAYS[at]!} value={days[at] ? `${short(days[at]!)} h` : 'off'} onStep={(x) => set(at, snap(days[at]! + x * STEP))} />
    </div>
  );
}

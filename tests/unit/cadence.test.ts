import { describe, expect, it } from 'vitest';
import { aimFor, cadenceHeld, Pacer, SETTLE, TYPICAL, usualCadence } from '../../src/lib/ride/cadence';
import type { Ride, RideLap } from '../../src/lib/ride/types';
import { easyRide, hardRide } from '../../src/lib/plan/bike';
import { GOALS } from '../../src/lib/plan/goals';
import { LIBRARY } from '../../src/lib/workout/library';
import { expand, parseProgram } from '../../src/lib/workout/parse';

const steps = (text: string) => expand(parseProgram(text));
const aim = (text: string, own = TYPICAL, ours = false) => aimFor(steps(text)[0]!, 200, own, ours);

describe('the range for a step', () => {
  it('takes the numbers of a workout the rider wrote as they are', () => {
    expect(aim('5m 90% @90')).toEqual({ from: 85, to: 95 });
    expect(aim('5m 90% @60-70', 95)).toEqual({ from: 60, to: 70 });
  });

  it('sits around the own cadence where the workout says nothing', () => {
    expect(aim('5m 95%', 80)).toEqual({ from: 74, to: 90 });
    expect(aim('5m 70%', 80)).toEqual({ from: 71, to: 92 });
    expect(aim('5m 50%', 80)).toEqual({ from: 66, to: 94 });
    expect(aimFor(null, 200, 80, true)).toEqual({ from: 66, to: 94 });
  });

  it('moves Derny’s own workouts along with the rider', () => {
    expect(aim('5m 90% @88', 88, true)).toEqual({ from: 82, to: 96 });
    expect(aim('5m 90% @88', 76, true)).toEqual({ from: 70, to: 84 });
    // Drills keep their distance.
    const drill = aim('2m 66% @105', 80, true);
    expect(drill.from).toBeGreaterThan(80 + 10);
  });

  it('never asks a rider to go against the own cadence in hard steps', () => {
    const goal = GOALS[0]!;
    const texts = [
      ...LIBRARY.map((w) => w.text),
      ...(['tempo', 'sweetspot', 'threshold', 'vo2', 'micro', 'overunder', 'race'] as const).flatMap((family) => [0, 4, 8].map((level) => hardRide({ family, level, most: 80, goal }).text!)),
      ...[0, 1, 2].map((turn) => easyRide(75, turn, 'steady').text!),
    ];
    for (const own of [72, 80, 88, 96]) {
      for (const s of texts.flatMap(steps)) {
        const a = aimFor(s, 200, own, true);
        expect(a.to - a.from).toBeGreaterThanOrEqual(10);
        // Fast-leg drills and sprints are the exception, that is what they are for.
        if ((s.cadence?.from ?? 0) <= 100) expect(own, `${JSON.stringify(s.step)} for ${own}`).toBeGreaterThanOrEqual(a.from - 1);
        if ((s.cadence?.from ?? 0) <= 100) expect(own).toBeLessThanOrEqual(a.to);
      }
    }
  });
});

describe('the own cadence', () => {
  const lap = (l: Partial<RideLap>): RideLap => ({ name: '', zone: 2, start: 0, end: 600, target: 130, power: 130, cadence: 80, heart: null, ...l });
  const ride = (laps: RideLap[], daysAgo = 1) => ({ startedAt: Date.now() - daysAgo * 86_400_000, laps }) as Ride;

  it('needs some steady riding first', () => {
    expect(usualCadence([])).toBeNull();
    expect(usualCadence([ride([lap({})])])).toBeNull();
    expect(usualCadence([ride([lap({}), lap({ end: 900, cadence: 84 })])])).toBe(84);
  });

  it('leaves out drills, sprints, rests and long ago', () => {
    const steady = ride([lap({ end: 1200, cadence: 79 })]);
    expect(usualCadence([steady, ride([lap({ end: 120, cadence: 105 }), lap({ zone: 6, end: 1500, cadence: 110 }), lap({ zone: 1, end: 3000, cadence: 65 })])])).toBe(79);
    expect(usualCadence([steady, ride([lap({ end: 9000, cadence: 95 })], 100)])).toBe(79);
  });

  it('stays within reason', () => {
    expect(usualCadence([ride([lap({ end: 3600, cadence: 58 })])])).toBe(70);
    expect(usualCadence([ride([lap({ end: 3600, cadence: 112 })])])).toBe(100);
  });
});

describe('the pacer', () => {
  const range = { from: 84, to: 98 };
  const feed = (p: Pacer, rpm: number | null, n: number) => {
    for (let i = 0; i < n; i++) p.second(rpm, range);
    return p.pace;
  };

  it('gives the legs a moment at the start of a step', () => {
    const p = new Pacer();
    expect(feed(p, 60, SETTLE)).toBe('right');
    expect(feed(p, 60, 2)).toBe('slow');
    p.settle();
    expect(feed(p, 60, SETTLE)).toBe('right');
  });

  it('ignores a wobble, but not for long', () => {
    const p = new Pacer();
    feed(p, 90, 20);
    expect(feed(p, 79, 1)).toBe('right');
    expect(feed(p, 90, 5)).toBe('right');
    expect(feed(p, 79, 5)).toBe('slow');
    expect(feed(p, 90, 3)).toBe('right');
    expect(feed(p, 104, 4)).toBe('right');
    expect(feed(p, 104, 4)).toBe('fast');
    expect(feed(p, 70, 6)).toBe('slow');
  });

  it('says nothing without a reading or a range', () => {
    const p = new Pacer();
    feed(p, 60, 20);
    expect(p.pace).toBe('slow');
    expect(p.second(null, range)).toBe('right');
    feed(p, 60, 20);
    expect(p.second(60, null)).toBe('right');
  });

  it('counts how well the cadence was held', () => {
    const cadence = [...Array(100).fill(90), ...Array(100).fill(70), ...Array(100).fill(90)] as number[];
    const target = [...Array(200).fill(180), ...Array(100).fill(null)] as (number | null)[];
    const held = cadenceHeld([{ start: 0, end: 300, aim: range }], cadence, target)!;
    expect(held).toBeCloseTo(92 / 192, 2);
    expect(cadenceHeld([{ start: 0, end: 300 }], cadence, target)).toBeNull();
  });
});

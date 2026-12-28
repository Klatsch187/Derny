import { describe, expect, it } from 'vitest';
import { addDays, formCurve, weekStart } from '../../src/lib/metrics/form';
import { believable, cleanRr, drift, estimateMaxHr, estimateVo2max, heartRateRecovery, rmssd } from '../../src/lib/metrics/heart';
import { bestEfforts, fillGaps, heartZoneSeconds, normalizedPower, powerZoneSeconds, rolling, trainingLoad, virtualSpeed } from '../../src/lib/metrics/power';
import { heartZone, powerZone, powerZoneRange } from '../../src/lib/metrics/zones';
import { easyRide, hardRide, longRide } from '../../src/lib/plan/bike';
import { GOALS } from '../../src/lib/plan/goals';
import { LIBRARY } from '../../src/lib/workout/library';
import { random, rideOf } from './riders';

const flat = (w: number, n: number) => new Array<number>(n).fill(w);

describe('power', () => {
  it('normalizes steady power to itself', () => {
    expect(normalizedPower(flat(200, 600))).toBeCloseTo(200, 6);
  });

  it('weights surges', () => {
    const surges = Array.from({ length: 20 }, (_, i) => flat(i % 2 ? 300 : 100, 60)).flat();
    const np = normalizedPower(surges);
    expect(np).toBeGreaterThan(215);
    expect(np).toBeLessThan(260);
  });

  it('computes load', () => {
    expect(trainingLoad(3600, 250, 250)).toBeCloseTo(100);
    expect(trainingLoad(1800, 200, 250)).toBeCloseTo(32);
    expect(trainingLoad(1800, 200, 0)).toBe(0);
  });

  it('finds best efforts', () => {
    const w = [...flat(100, 300), ...flat(300, 60), ...flat(100, 300)];
    expect(bestEfforts(w, [5, 60, 120, 1200])).toEqual({ 5: 300, 60: 300, 120: 200 });
  });

  it('bridges short gaps only', () => {
    expect(fillGaps([200, null, null, 210])).toEqual([200, 200, 200, 210]);
    expect(fillGaps([200, ...new Array(8).fill(null)])).toEqual([200, 200, 200, 200, 200, 200, 0, 0, 0]);
    expect(fillGaps([null, 100])).toEqual([0, 100]);
  });

  it('averages over the available window', () => {
    expect(rolling([1, 2, 3, 4], 2)).toEqual([1, 1.5, 2.5, 3.5]);
  });

  it('sorts seconds into zones', () => {
    expect(powerZoneSeconds([100, 100, 150, 210, 250, null], 200)).toEqual([2, 1, 0, 1, 0, 1]);
    expect(heartZoneSeconds([90, 130, 150, 170, 190, null, 0], 190)).toEqual([1, 1, 1, 1, 1]);
  });

  it('puts zone edges where the labels say', () => {
    expect([110, 150, 180, 210, 240, 241].map((w) => powerZone(w, 200))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(powerZone(210.8, 200)).toBe(4); // shows as 105%
    expect(heartZone(171, 190)).toBe(4);
    expect(powerZoneRange(4, 200)).toEqual([181, 210]);
    expect(powerZoneRange(6, 200)).toEqual([241, null]);
  });

  it('rides at a believable speed', () => {
    const kmh = (w: number) => virtualSpeed(w, 75) * 3.6;
    expect(kmh(200)).toBeGreaterThan(32);
    expect(kmh(200)).toBeLessThan(37);
    expect(kmh(100)).toBeGreaterThan(23);
    expect(kmh(0)).toBe(0);
  });
});

describe('heart', () => {
  it('computes RMSSD', () => {
    const rr = Array.from({ length: 40 }, (_, i) => (i % 2 ? 850 : 800));
    expect(rmssd(rr)).toBeCloseTo(50, 6);
    expect(rmssd([800, 810])).toBeNull();
  });

  it('drops missed and extra beats', () => {
    const rr = flat(800, 30);
    rr[10] = 1600;
    rr[20] = 400;
    rr[25] = 5000;
    const c = cleanRr(rr);
    expect(c.rr).toHaveLength(27);
    expect(c.kept).toBeCloseTo(0.9);
  });

  it('measures drift and recovery', () => {
    const p = flat(200, 2400);
    const h = p.map((_, i) => (i < 1200 ? 140 : 147));
    expect(drift(p, h)).toBeCloseTo((1 - 140 / 147) * 100, 5);
    expect(drift(p.slice(0, 600), h)).toBeNull();
    const effort = [...flat(170, 120), ...Array.from({ length: 90 }, (_, i) => 170 - Math.min(60, i) * 0.5)];
    expect(Math.abs(heartRateRecovery(effort, [119])! - 30)).toBeLessThanOrEqual(1);
    expect(heartRateRecovery(effort, [])).toBeNull();
  });

  it('uses the published formulas', () => {
    expect(estimateMaxHr(30)).toBe(187);
    expect(estimateVo2max(300, 75)).toBeCloseTo(16.6 + 8.87 * 4);
  });
});

describe('heart rate that can’t be right', () => {
  const goal = GOALS[1]!;
  const hard = (['threshold', 'vo2', 'micro', 'tempo'] as const).map((family) => hardRide({ family, level: 3, most: 75, goal }).text!);
  const texts = [...hard, easyRide(60, 0, 'steady').text!, longRide(150, 'base', goal, 'steady').text!, LIBRARY.find((w) => w.id === 'ftp-ramp')!.text];
  const rides = texts.map((text, i) => rideOf(text, 220, { ftp: 220, threshold: 170, idle: 80, drift: 0.08 }, 0, random(i)));
  /** The same ride, with other heart rates from one second to another. */
  const wrong = (s: (typeof rides)[number], from: number, to: number, bpm: (i: number) => number | null) => ({ ...s, heart: s.heart.map((h, i) => (i >= from && i < to ? bpm(i) : h)) });

  it('leaves good rides alone', () => {
    for (const s of rides) expect(believable(s)).toEqual({ heart: s.heart, lost: 0 });
    // The heart has calmed down during a break, and the watts are back at once.
    const [s] = rides;
    let rest = 0;
    const after = wrong(s!, 1800, 1980, (i) => Math.round(95 + (s!.heart[i]! - 95) * (1 - Math.exp(-rest++ / 40))));
    expect(believable(after, [{ at: 1800, ms: 600_000 }]).lost).toBe(0);
    // A sensor that jumps up for a minute doesn't make the rest wrong.
    expect(believable(wrong(s!, 1200, 1260, () => 200)).lost).toBe(0);
  });

  it('finds a watch that counts the pedal strokes, and a strap that has slipped', () => {
    for (const s of rides) {
      for (const bpm of [(i: number) => s.cadence[i]!, () => 72]) {
        const { heart, lost } = believable(wrong(s, 900, 1260, bpm));
        expect(heart.slice(900, 1260).filter((h) => h)).toEqual([]);
        expect(lost).toBeLessThan(360 + 60);
      }
    }
  });

  it('can’t tell if most of it is wrong', () => {
    const s = wrong(rides[0]!, 600, 1e9, (i) => rides[0]!.cadence[i]!);
    expect(believable(s)).toEqual({ heart: s.heart, lost: 0 });
  });
});

describe('form', () => {
  it('builds up and decays', () => {
    const c = formCurve([{ date: '2026-01-01', load: 100 }], '2026-01-10');
    expect(c).toHaveLength(10);
    expect(c[0]!.fitness).toBeCloseTo(100 / 42);
    expect(c[0]!.fatigue).toBeCloseTo(100 / 7);
    expect(c[0]!.form).toBe(0);
    expect(c[1]!.form).toBeCloseTo(100 / 42 - 100 / 7);
    expect(c[9]!.fatigue).toBeLessThan(c[0]!.fatigue);
  });

  it('knows its calendar', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30'); // clocks change
    expect(weekStart('2026-12-25')).toBe('2026-12-21');
    expect(weekStart('2026-12-27')).toBe('2026-12-21');
  });
});

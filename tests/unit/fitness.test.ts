import 'fake-indexeddb/auto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ftpBehind, HOLD, share } from '../../src/lib/fitness/curve';
import { evidenceOf, expectedEffort, topHeart } from '../../src/lib/fitness/evidence';
import { follow, heartFor, learn, type Fitness, type Rider, type Seen } from '../../src/lib/fitness/learn';
import { better, catchUp, changeBy, fitness, learnFrom, lessonOf, undoChange } from '../../src/lib/fitness/now';
import { tiredness } from '../../src/lib/fitness/tired';
import { bestEfforts } from '../../src/lib/metrics/power';
import { easyRide, hardRide } from '../../src/lib/plan/bike';
import { GOALS } from '../../src/lib/plan/goals';
import { rateRide } from '../../src/lib/plan/live';
import { READ } from '../../src/lib/ride/summary';
import type { Ride } from '../../src/lib/ride/types';
import * as state from '../../src/lib/store/state';
import { DEFAULT_PROFILE } from '../../src/lib/store/types';
import { quantile, random, rideOf, season, type Body, type Season } from './riders';

const goal = GOALS[1]!;
const threshold = hardRide({ family: 'threshold', level: 3, most: 75, goal }).text!;
const easy = easyRide(60, 0, 'steady').text!;
const body: Body = { ftp: 220, threshold: 170, idle: 80, drift: 0.08 };

describe('Power over time', () => {
  it('is FTP for 40 minutes, more for shorter and less for longer', () => {
    expect(share(HOLD)).toBe(1);
    expect(share(1200)).toBeCloseTo(1 / 0.95, 5);
    const spans = [60, 180, 300, 480, 600, 1200, 1800, 2400, 3600, 7200, 18000];
    for (let i = 1; i < spans.length; i++) expect(share(spans[i]!)).toBeLessThan(share(spans[i - 1]!));
    expect(share(3600)).toBeGreaterThan(0.93);
    expect(share(5 * 3600)).toBeGreaterThan(0.68);
    expect(share(5 * 3600)).toBeLessThan(0.8);
    expect(ftpBehind(share(300) * 240, 300)).toBeCloseTo(240, 5);
  });
});

describe('What a ride tells', () => {
  const rnd = random(1);
  it('reads the heart rate off the steady parts', () => {
    const e = evidenceOf(rideOf(easy, 220, body, 0, rnd), 220);
    expect(e.heartAt.length).toBeGreaterThan(2);
    for (const [w, bpm, minute] of e.heartAt) expect(Math.abs(bpm - 0.08 * Math.max(0, minute - 20) - (80 + (90 * w) / 220))).toBeLessThan(2.5);
    expect(e.gaveWay).toBe(0);
    expect(e.strain).toBeLessThan(4);
  });

  it('knows how hard a ride should feel, and that it is harder with less FTP', () => {
    const hard = evidenceOf(rideOf(threshold, 220, body, 0, rnd), 220).strain;
    const light = evidenceOf(rideOf(easy, 220, body, 0, rnd), 220).strain;
    expect(expectedEffort(light)).toBeGreaterThan(2);
    expect(expectedEffort(light)).toBeLessThan(4);
    expect(expectedEffort(hard)).toBeGreaterThan(6.5);
    expect(expectedEffort(hard)).toBeLessThan(8.5);
    expect(expectedEffort(hard, 1.1)).toBeGreaterThan(expectedEffort(hard) + 0.8);
  });

  it('notices legs that cannot follow the trainer', () => {
    const s = rideOf(threshold, 220, body, 0, rnd);
    const from = s.target.findIndex((t, i) => t! > 200 && i > 1200) + 60;
    for (let i = from; i < from + 60; i++) s.power[i] = 120;
    expect(evidenceOf(s, 220).gaveWay).toBeGreaterThan(40);
  });

  it('does not mistake a pause for legs that give way', () => {
    const s = rideOf(threshold, 220, body, 0, rnd);
    const from = s.target.findIndex((t, i) => t! > 200 && i > 1200 && s.target[i - 1]! < 200);
    const pauses: { at: number }[] = [];
    // Three stops: the legs stand still for some seconds, and after the pause the trainer builds up again.
    for (const at of [60, 160, 260].map((k) => from + k)) {
      for (let i = at - 6; i < at; i++) (s.power[i] = 0), (s.cadence[i] = 0);
      for (let i = at; i < at + 9; i++) s.power[i] = Math.round(s.target[i]! * (0.4 + 0.06 * (i - at)));
      pauses.push({ at });
    }
    expect(evidenceOf(s, 220).gaveWay).toBeGreaterThan(20);
    expect(evidenceOf(s, 220, pauses).gaveWay).toBe(0);
    // Nor a trainer that has gone quiet.
    for (let i = from + 100; i < from + 120; i++) s.power[i] = s.cadence[i] = null;
    expect(evidenceOf(s, 220, pauses).gaveWay).toBe(0);
    // Legs that get slower and slower before they stop have given way all the same.
    for (let i = from + 230; i < from + 260; i++) (s.power[i] = 130), (s.cadence[i] = 45);
    expect(evidenceOf(s, 220, pauses).gaveWay).toBeGreaterThan(20);
  });

  it('takes the highest heart rate only if it lasts', () => {
    expect(topHeart([...Array(60).fill(150), 220, 221, ...Array(60).fill(151)])).toBe(151);
    expect(topHeart([...Array(60).fill(150), ...Array(12).fill(188), null, 190])).toBe(188);
    expect(topHeart(Array(60).fill(null))).toBeNull();
  });
});

describe('Learning from rides', () => {
  const rider: Rider = { ftp: 200, maxHr: 185, restingHr: 60, maxHrFrom: 'said' };
  const seen = (text: string, used: number, who: Body, day: number, extra: Partial<Seen> = {}): Seen => {
    const s = rideOf(text, used, who, 0, random(day));
    return { id: `${day}`, at: day * 86_400_000, ftp: used, evidence: evidenceOf(s, used), peaks: bestEfforts(s.power.map((x) => x ?? 0)), ...extra };
  };
  const said = [{ at: 0, ftp: 200 }];

  it('sees a fitter rider in a slower heart and an easier ride', () => {
    const strong: Body = { ...body, ftp: 240 };
    const one = learn(rider, [seen(threshold, 200, strong, 1, { effort: 5 })], said);
    expect(one.ftp).toBeGreaterThan(202);
    expect(one.lessons.at(-1)!.heart).toBeLessThan(-4);
    expect(one.lessons.at(-1)!.felt).toBeLessThan(-1);
    const many = learn(rider, Array.from({ length: 12 }, (_, i) => seen(i % 2 ? easy : threshold, 200, strong, 2 * i + 1, { effort: i % 2 ? 2 : 5 })), said);
    expect(many.ftp).toBeGreaterThan(222);
    expect(many.doubt).toBeLessThan(one.doubt);
    expect(heartFor(many, 160)).toBeCloseTo(80 + (90 * 160) / 240, -1);
  });

  it('takes a slow heart with heavy legs for a tired rider, not for a fit one', () => {
    const slow: Body = { ...body, ftp: 200, threshold: 158, idle: 72 };
    const list = [seen(threshold, 200, slow, 1, { effort: 10 })];
    const f = learn(rider, list, said);
    expect(f.lessons.at(-1)!.tired).toBe(true);
    expect(f.lessons.at(-1)!.because.heart).toBeUndefined();
    expect(f.ftp).toBeLessThan(200);
  });

  it('believes a test more than anything else, and what the rider types in later', () => {
    const rides = Array.from({ length: 6 }, (_, i) => seen(easy, 200, body, i + 1, { effort: 3 }));
    const before = learn(rider, rides, said);
    const test: Seen = { id: 't', at: 8 * 86_400_000, ftp: 200, evidence: null, peaks: {}, test: { ftp: 250, kind: 'ramp' } };
    const after = learn(rider, [...rides, test], said);
    expect(after.ftp - before.ftp).toBeGreaterThan(0.5 * (250 - before.ftp));
    expect(after.doubt).toBeLessThan(0.04);
    const typed = learn(rider, rides, [...said, { at: 8 * 86_400_000, ftp: 180 }]);
    expect(typed.ftp).toBeLessThan(188);
  });

  it('takes a best effort as proof, and a long break as a loss', () => {
    const best = learn(rider, [{ ...seen(easy, 200, body, 1), peaks: { 1200: 250 } }], said);
    expect(best.lessons.at(-1)!.because.best).toBeGreaterThan(0.05);
    const short = { ...seen(easy, 200, body, 1), peaks: { 1200: 190 } };
    expect(learn(rider, [short], said).lessons.at(-1)!.because.best).toBeUndefined();
    const pause = [seen(easy, 200, body, 1), seen(easy, 200, body, 41)];
    expect(learn(rider, pause, said).lessons.at(-1)!.because.break).toBeCloseTo(-0.045, 3);
    // Whoever rides outside or runs in between doesn't lose it.
    const outside = [10, 20, 30].map((d) => d * 86_400_000);
    expect(learn(rider, pause, said, outside).lessons.at(-1)!.because.break).toBeCloseTo(-0.0015, 3);
  });

  it('does not take a test that was cut short for a low FTP', () => {
    const rides = Array.from({ length: 6 }, (_, i) => seen(easy, 200, body, i + 1, { effort: 3 }));
    const test = (ftp: number, sure: boolean): Seen => ({ id: 't', at: 8 * 86_400_000, ftp: 200, evidence: null, peaks: { 300: 130 }, test: { ftp, kind: 'ramp', sure } });
    const before = learn(rider, rides, said).ftp;
    expect(learn(rider, [...rides, test(110, false)], said).ftp).toBeCloseTo(before, 0);
    expect(learn(rider, [...rides, test(110, true)], said).ftp).toBeLessThan(before - 20);
    // More than expected can't be a mistake.
    expect(learn(rider, [...rides, test(240, false)], said).ftp).toBeGreaterThan(before + 10);
  });

  it('ignores a sensor that makes no sense', () => {
    const s = seen(easy, 200, body, 1);
    s.evidence = { ...s.evidence!, heartAt: s.evidence!.heartAt.map(([w, , m]) => [w, 60, m]) };
    const f = learn(rider, [s], said);
    expect(f.beats).toBe(0);
    expect(f.ftp).toBeCloseTo(200, 0);
  });

  it('does not take a watch that counts the pedal strokes for a slow heart', () => {
    const s = rideOf(easy, 200, body, 0, random(1));
    s.cadence = s.cadence.map((c) => c! + 12);
    s.heart = s.cadence.map((c, i) => c! + (i % 3) - 1);
    const e = evidenceOf(s, 200);
    expect(e.heartAt).toEqual([]);
    expect(learn(rider, [{ ...seen(easy, 200, body, 1), evidence: e }], said).beats).toBe(0);
  });

  it('keeps nothing of the pedal strokes next to the right heart rate', () => {
    for (const rpm of [80, 90, 100]) {
      const s = rideOf(easy, 200, body, 0, random(1));
      const right = s.heart;
      s.cadence = s.cadence.map((c) => c! - 88 + rpm);
      s.heart = right.map((h, i) => (i >= 420 && i < 2100 ? s.cadence[i]! : h));
      const { heartAt } = evidenceOf(s, 200);
      expect(heartAt.length).toBeGreaterThan(1);
      for (const [, bpm, minute] of heartAt) expect(Math.abs(bpm - right[minute * 60]!), `${rpm} rpm, minute ${minute}`).toBeLessThan(5);
    }
  });

  it('moves the FTP in small steps, and only when it is worth it', () => {
    const f = (ftp: number, doubt: number) => ({ ftp, doubt }) as Fitness;
    expect(follow(200, f(202, 0.04), true)).toBeNull();
    expect(follow(200, f(204, 0.04), true)).toBe(204);
    expect(follow(200, f(240, 0.04), true)).toBe(206);
    expect(follow(200, f(150, 0.04), true)).toBe(192);
    expect(follow(200, f(240, 0.13), true)).toBeNull();
    expect(follow(200, f(240, 0.1), false)).toBe(240);
    expect(follow(200, f(240, 0.2), false)).toBeNull();
  });

  /** Dozens of made-up riders, with bad days, heat, a rough maximum heart rate and their own way of rating. */
  it('finds the real FTP of many different riders', { timeout: 60_000 }, () => {
    const off = (o: Omit<Season, 'seed'>, n = 14) => Array.from({ length: n }, (_, i) => season({ ...o, seed: 500 + i }));
    const error = (list: ReturnType<typeof off>) => quantile(list.map((r) => Math.abs(r.used / r.truth - 1)), 0.5);
    const start = (list: ReturnType<typeof off>) => quantile(list.map((r) => Math.abs(r.typed / r.truth - 1)), 0.5);
    for (const o of [{ off: 0.15, guess: true }, { off: -0.15, guess: true }, { off: 0.15 }, { sure: false }, { gain: 0.01 }, { off: 0.15, maxOff: 12 }]) {
      const list = off({ weeks: 10, ...o });
      expect(error(list), JSON.stringify(o)).toBeLessThan(0.065);
      expect(error(list), JSON.stringify(o)).toBeLessThan(0.6 * start(list));
    }
    // It knows how wrong it may be.
    const all = off({ weeks: 6 }, 24);
    const within = (k: number) => all.filter((r) => Math.abs(Math.log(r.fit.ftp / r.truth)) < k * r.fit.doubt).length / all.length;
    expect(within(1)).toBeGreaterThan(0.55);
    expect(within(2)).toBeGreaterThan(0.87);
  });
});

describe('A new ride', () => {
  const strong: Body = { ftp: 240, threshold: 165, idle: 78, drift: 0.05 };
  const at = (day: number) => new Date(2027, 0, day, 18).getTime();
  const put = async (id: string, day: number, text: string, extra: Partial<Ride> = {}, who = strong) => {
    vi.setSystemTime(at(day) + 2 * 3_600_000);
    const ftp = state.profile.value.ftp;
    const s = rideOf(text, ftp, who, 0, random(day));
    const seconds = s.power.length;
    const ride = { id, startedAt: at(day), name: id, workoutId: null, workoutText: text, demo: false, updatedAt: 1, ftp, maxHr: state.profile.value.maxHr, weight: 75, laps: [], pauses: [], summary: { seconds, load: 50, peaks: bestEfforts(s.power.map((x) => x ?? 0)), evidence: evidenceOf(s, ftp) }, ...extra } as unknown as Ride;
    await state.putRide(ride, { id, streams: s });
    await learnFrom(id);
  };

  beforeAll(() => state.loadState());
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 1, 9));
    for (const r of state.rides.value) await state.deleteRide(r.id);
    await state.putProfile({ ...DEFAULT_PROFILE });
    await state.saveProfile({ ftp: 200, weight: 75, maxHr: 185, restingHr: 58, set: true });
  });
  afterEach(() => void vi.useRealTimers());

  it('moves the FTP, and says how the ride felt replaces that instead of adding to it', async () => {
    await put('a', 2, threshold);
    const first = state.profile.value.ftp;
    expect(first).toBeGreaterThan(200);
    expect(changeBy('a')).toMatchObject({ from: 200, ftp: first });
    await rateRide('a', 4);
    expect(state.profile.value.ftp).toBe(206);
    expect(changeBy('a')).toMatchObject({ from: 200, ftp: 206 });
    // Much harder than it should have been: on second thoughts it stays.
    await rateRide('a', 10);
    expect(state.profile.value.ftp).toBeLessThanOrEqual(200);
    expect(state.profile.value.ftpHistory.filter((h) => h.ride === 'a').length).toBeLessThanOrEqual(1);
    expect(lessonOf('a')!.felt).toBeGreaterThan(1);
  });

  it('only listens to the newest ride, and not to demo rides', async () => {
    await put('a', 2, threshold, { effort: 5 });
    await put('b', 4, easy, { effort: 2 });
    const now = state.profile.value;
    await rateRide('a', 10);
    expect(state.profile.value.ftp).toBe(now.ftp);
    await put('d', 5, threshold, { demo: true });
    expect(state.profile.value.ftp).toBe(now.ftp);
  });

  it('can be undone, and then the number stays for a while', async () => {
    await put('a', 2, threshold, { effort: 5 });
    expect(state.profile.value.ftp).toBeGreaterThan(200);
    await undoChange('a');
    expect(state.profile.value.ftp).toBe(200);
    await rateRide('a', 4);
    expect(state.profile.value.ftp).toBe(200);
    expect(fitness.value.ftp).toBeLessThan(206);
  });

  it('leaves the FTP to the rider if they want that, and still says what it thinks', async () => {
    await state.saveProfile({ learn: false });
    for (let d = 2; d < 20; d += 2) await put(`r${d}`, d, d % 4 ? easy : threshold, { effort: d % 4 ? 2 : 5 });
    expect(state.profile.value.ftp).toBe(200);
    expect(better.value).toBeGreaterThan(212);
  });

  it('replaces a number at once that the rider calls a guess, and goes on in small steps', async () => {
    await state.saveProfile({ ftp: 180 }, { guess: true });
    await put('a', 2, threshold, { effort: 4 });
    const one = state.profile.value.ftp;
    expect(one).toBeGreaterThan(190);
    await put('b', 4, threshold, { effort: 5 });
    expect(state.profile.value.ftp).toBeGreaterThanOrEqual(one);
    expect(state.profile.value.ftp).toBeLessThanOrEqual(Math.round(one * 1.03));
  });

  const ramp = (minute: number, extra: object = {}) => ({ test: 'ramp', summary: { seconds: 700, load: 10, peaks: { 60: minute }, evidence: { heartAt: [], strain: 1, gaveWay: 0, top: 130 } }, ...extra }) as unknown as Partial<Ride>;

  it('takes over the FTP after a test at once, but never more than the test has shown', async () => {
    await put('a', 2, easy, { effort: 2 });
    const before = state.profile.value.ftp;
    await put('t', 3, easy, ramp(320, { effort: 10 }));
    const { ftp } = state.profile.value;
    expect(ftp).toBeGreaterThan(before * 1.05);
    expect(ftp).toBeLessThanOrEqual(240);
    expect(changeBy('t')).toMatchObject({ from: before, ftp });
    await undoChange('t');
    await rateRide('t', 9);
    expect(state.profile.value.ftp).toBe(before);
    // Everything before it said more, but this was the limit.
    await put('u', 5, easy, ramp(240, { effort: 10 }));
    expect(fitness.value.ftp).toBeGreaterThan(182);
    expect(state.profile.value.ftp).toBe(180);
    await state.saveProfile({ learn: false });
    await put('v', 7, easy, ramp(320, { effort: 10 }));
    expect(state.profile.value.ftp).toBe(180);
  });

  it('judges a test by whether it was everything, and ignores marks for a few minutes of riding', async () => {
    await put('a', 2, easy, { effort: 2 });
    const before = fitness.value.ftp;
    const used = state.profile.value.ftp;
    await put('t', 3, easy, ramp(150));
    expect(fitness.value.tests).toBe(0);
    expect(fitness.value.ftp).toBeCloseTo(before, 0);
    expect(state.profile.value.ftp).toBe(used);
    await rateRide('t', 10);
    expect(fitness.value.tests).toBe(1);
    expect(fitness.value.ftp).toBeLessThan(before - 20);
    expect(state.profile.value.ftp).toBe(113);
    // The number that Derny has taken over is no reason to believe the test.
    await rateRide('t', 4);
    expect(fitness.value.tests).toBe(0);
    expect(state.profile.value.ftp).toBe(used);
    await state.saveProfile({ ftp: 113 }, { by: 'test', ride: 't', from: 200 }); // “Use 113 W”
    expect(fitness.value.tests).toBe(1);
    await rateRide('t', 5);
    expect(state.profile.value.ftp).toBe(113);
    const count = fitness.value.ratings;
    await put('s', 5, '4m 60%', { effort: 9 });
    expect(fitness.value.ratings).toBe(count);
  });

  it('replaces the number it started with at once when it is sure enough', async () => {
    await state.putProfile({ ...DEFAULT_PROFILE });
    const weak: Body = { ftp: 140, threshold: 172, idle: 80, drift: 0.05 };
    await put('a', 2, easy, { effort: 7 }, weak);
    await put('b', 4, threshold, { effort: 10 }, weak);
    await put('c', 6, easy, { effort: 6 }, weak);
    expect(state.profile.value.ftp).toBeLessThan(178);
    expect(state.profile.value.set).toBe(false);
  });

  it('raises the maximum heart rate when a ride goes beyond it, but not for a broken sensor', async () => {
    const e = (top: number) => ({ summary: { seconds: 3000, load: 50, peaks: {}, evidence: { heartAt: [], strain: 5, gaveWay: 0, top } } }) as unknown as Partial<Ride>;
    await put('a', 2, easy, e(189));
    expect(state.profile.value.maxHr).toBe(189);
    await put('b', 3, easy, e(215));
    expect(state.profile.value.maxHr).toBe(189);
  });

  it('works out what older rides say, without the heart rate that can’t be right', async () => {
    await put('a', 2, threshold);
    const r = state.findRide('a')!;
    const { evidence: _, ...summary } = r.summary;
    await state.putRide({ ...r, summary }, null);
    expect(fitness.value.beats).toBe(0);
    await catchUp();
    expect(state.findRide('a')).toMatchObject({ updatedAt: r.updatedAt, summary: { evidence: r.summary.evidence, lost: 0 } });
    expect(fitness.value.beats).toBe(1);

    const { streams } = (await state.rideData('a'))!;
    const heart = streams.heart.map((h, i) => (i >= 1200 && i < 1800 ? streams.cadence[i]! : h));
    const lap = { name: '', zone: 4, start: 1300, end: 1500, target: 200, power: 200, cadence: 90, heart: 90 };
    await state.putRide({ ...r, laps: [lap] }, { id: 'a', streams: { ...streams, heart } });
    await catchUp();
    const again = state.findRide('a')!;
    expect(again.summary.lost).toBeGreaterThanOrEqual(600);
    expect(again.summary.heart).toBeGreaterThan(120);
    expect(again.laps[0]!.heart).toBeNull();
    // What was recorded stays as it was.
    expect((await state.rideData('a'))!.streams.heart).toEqual(heart);
  });

  it('reads the rides again that an older version has misread', async () => {
    await put('a', 2, threshold);
    const r = state.findRide('a')!;
    const { streams } = (await state.rideData('a'))!;
    const from = streams.target.findIndex((t, i) => t! > 190 && i > 1200) + 100;
    for (let i = from; i < from + 14; i++) streams.power[i] = Math.round(streams.target[i]! * 0.7);
    const { read: _, ...summary } = r.summary;
    const evidence = { ...evidenceOf(streams, r.ftp), gaveWay: 14 };
    await state.putRide({ ...r, pauses: [{ at: from, ms: 60_000 }], summary: { ...summary, lost: 0, evidence } }, { id: 'a', streams });
    await catchUp();
    expect(state.findRide('a')!.summary).toMatchObject({ read: READ, evidence: { ...evidence, gaveWay: 0 } });
    // Once is enough.
    const now = state.findRide('a');
    await catchUp();
    expect(state.findRide('a')).toBe(now);
  });
});

describe('Signs of tiredness', () => {
  const today = '2027-01-20';
  const day = (n: number) => `2027-01-${String(n).padStart(2, '0')}`;
  const lesson = (n: number, heart?: number, felt?: number, tired = false) => ({ id: `r${n}`, at: n, before: 200, after: 200, doubt: 0.05, because: {}, pulse: [165, 80], tired, ...(heart === undefined ? {} : { heart }), ...(felt === undefined ? {} : { felt }) });
  const look = (list: ReturnType<typeof lesson>[], body: Parameters<typeof tiredness>[1] = []) => tiredness({ lessons: list } as unknown as Fitness, body, today, day);
  const usual = [lesson(2, 0, 0), lesson(5, 1, 0), lesson(8, -1, 0)];

  it('takes two of them', () => {
    expect(look(usual)).toBeNull();
    expect(look([...usual, lesson(15, 6), lesson(18, 5)])).toMatchObject({ tired: false });
    expect(look([...usual, lesson(15, 0, 2), lesson(18, 1, 1.5)])).toMatchObject({ tired: false, text: 'Effort +1.8 over expected' });
    expect(look([...usual, lesson(15, 6, 2), lesson(18, 5, 1.5)])).toMatchObject({ tired: true, lasting: true });
  });

  it('needs something to compare with, and forgets after a week', () => {
    expect(look([lesson(15, 6, 2), lesson(18, 5, 1.5)])).toMatchObject({ tired: false });
    expect(look([...usual, lesson(9, 6, 2), lesson(11, 5, 1.5)])).toBeNull();
  });

  it('knows a slow heart with heavy legs, and listens to the morning', () => {
    expect(look([...usual, lesson(18, -5, 2, true)])).toMatchObject({ tired: true });
    const mornings = Array.from({ length: 14 }, (_, i) => ({ date: day(i + 7), hrv: i === 13 ? 30 : 58 + (i % 3) * 4, restingHr: i === 13 ? 62 : 50 + (i % 3), updatedAt: 1 }));
    expect(look(usual, mornings)).toMatchObject({ tired: true, lasting: false });
    const low = mornings.map((m) => ({ ...m, restingHr: 51 }));
    expect(look(usual, low)).toMatchObject({ tired: false, lasting: false });
    expect(look([...usual, lesson(15, 6), lesson(18, 5)], low)).toMatchObject({ tired: true, lasting: true });
  });
});

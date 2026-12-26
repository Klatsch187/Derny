import { describe, expect, it } from 'vitest';
import { FADE } from '../../src/lib/fitness/curve';
import { fadeFrom, gainAfter, improved, levers, missing, neededFor, predict, RACES, rideOf, roomFor, runOf, speedAt, swimOf, weeksFor, type Racer } from '../../src/lib/fitness/race';

const race = (id: string) => RACES.find((r) => r.id === id)!;
const rider: Racer = { ftp: 215, kg: 75, fade: FADE.usual, position: 'bars', run10k: 52 * 60, swim400: 500 };
const hours = (s: number) => s / 3600;

describe('Speed on the road', () => {
  it('matches what riders know', () => {
    const kmh = (w: number, slope: number, kg = 75, drag = 0.35) => speedAt(w, slope, kg, drag) * 3.6;
    // 200 W on the flat with hands on the hoods are a bit over 33 km/h without wind.
    expect(kmh(200, 0)).toBeGreaterThan(32);
    expect(kmh(200, 0)).toBeLessThan(35);
    // 200 W up 8% are around 10 km/h for 85 kg with the bike.
    expect(kmh(200, 0.08)).toBeGreaterThan(9);
    expect(kmh(200, 0.08)).toBeLessThan(11);
    expect(kmh(200, 0, 75, 0.25)).toBeGreaterThan(kmh(200, 0) + 3);
  });

  it('takes the time that climbers with these watts per kilo need for Alpe d’Huez', () => {
    // Professionals with 6 W/kg need about 40 minutes. An FTP of 3 W/kg can't be held for all of a climb that takes twice as long.
    const time = (perKilo: number, kg = 70) => rideOf(race('climb'), { ftp: perKilo * kg, kg, fade: FADE.best, position: 'road' }).seconds / 60;
    expect(time(6)).toBeGreaterThan(37);
    expect(time(6)).toBeLessThan(44);
    expect(time(3)).toBeGreaterThan(70);
    expect(time(3)).toBeLessThan(88);
  });

  it('rides 40 km in about an hour with 250 W on a time trial bike', () => {
    const t = rideOf(race('tt'), { ftp: 260, kg: 75, fade: FADE.usual, position: 'tt' });
    expect(t.seconds / 60).toBeGreaterThan(57);
    expect(t.seconds / 60).toBeLessThan(65);
    expect(t.watts).toBeGreaterThan(240);
  });
});

describe('Predictions', () => {
  it('choose a power that leaves something for the run', () => {
    const part = (id: string) => rideOf(race(id), rider).watts / rider.ftp;
    expect(part('sprint')).toBeGreaterThan(0.92);
    expect(part('olympic')).toBeGreaterThan(0.84);
    expect(part('olympic')).toBeLessThan(0.92);
    expect(part('half')).toBeGreaterThan(0.73);
    expect(part('half')).toBeLessThan(0.82);
    expect(part('ironman')).toBeGreaterThan(0.63);
    expect(part('ironman')).toBeLessThan(0.73);
  });

  it('agree with the formula found with 126 hobby triathletes, within its error', () => {
    // Rüst and others (2011): Ironman = 152.1 + 1.332 x marathon + 1.964 x Olympic, in minutes, standard error 57.
    for (const r of [rider, { ...rider, ftp: 260, run10k: 44 * 60, swim400: 420, fade: 0.115 }, { ...rider, ftp: 180, run10k: 60 * 60, swim400: 600, fade: 0.15 }]) {
      const marathon = runOf(42.195, r.run10k!) / 1.13 / 60;
      const olympic = predict(race('olympic'), r).total / 60;
      const ironman = predict(race('ironman'), r).total / 60;
      expect(Math.abs(ironman - (152.1 + 1.332 * marathon + 1.964 * olympic))).toBeLessThan(57);
    }
  });

  it('are plausible for a hobby triathlete', () => {
    const total = (id: string) => hours(predict(race(id), rider).total);
    expect(total('sprint')).toBeGreaterThan(1.2);
    expect(total('sprint')).toBeLessThan(1.6);
    expect(total('olympic')).toBeGreaterThan(2.5);
    expect(total('olympic')).toBeLessThan(3.1);
    expect(total('half')).toBeGreaterThan(5.4);
    expect(total('half')).toBeLessThan(6.5);
    expect(total('ironman')).toBeGreaterThan(12);
    expect(total('ironman')).toBeLessThan(14.5);
    const legs = predict(race('half'), rider);
    expect(legs.doubt / legs.total).toBeGreaterThan(0.02);
    expect(legs.doubt / legs.total).toBeLessThan(0.05);
    expect(swimOf(1500, 480) / 60).toBeCloseTo(31.8, 1);
  });

  it('get faster with power, position and shape, and slower with weight on a climb', () => {
    const t = (id: string, r: Partial<Racer> = {}) => predict(race(id), { ...rider, ...r }).total;
    expect(t('half', { ftp: 240 })).toBeLessThan(t('half'));
    expect(t('half', { position: 'tt' })).toBeLessThan(t('half'));
    expect(t('half', { fade: FADE.best })).toBeLessThan(t('half'));
    expect(t('climb', { kg: 85 })).toBeGreaterThan(t('climb') * 1.08);
  });

  it('say what they need', () => {
    const { run10k: _, swim400: __, ...bike } = rider;
    expect(missing(race('half'), bike)).toEqual(['swim', 'run']);
    expect(missing(race('tt'), bike)).toEqual([]);
  });
});

describe('Getting better', () => {
  it('finds the improvement that a time takes', () => {
    const now = predict(race('half'), rider).total;
    const goal = now - 20 * 60;
    const gain = neededFor(race('half'), rider, goal)!;
    expect(gain).toBeGreaterThan(0.05);
    expect(gain).toBeLessThan(0.2);
    expect(predict(race('half'), improved(rider, gain)).total).toBeCloseTo(goal, -1);
    expect(neededFor(race('half'), rider, now + 600)!).toBeLessThan(0);
    expect(neededFor(race('half'), rider, 3600)).toBeNull();
  });

  it('leaves less room the fitter somebody is, and takes longer for more', () => {
    expect(roomFor(1.5)).toBe(roomFor(2));
    for (const [a, b] of [[2, 2.4], [2.6, 3], [3, 4], [4, 5], [5, 6]] as const) expect(roomFor(b)).toBeLessThan(roomFor(a));
    expect(gainAfter(0, 3)).toBe(0);
    expect(gainAfter(12, 3)).toBeGreaterThan(0.05);
    expect(gainAfter(12, 3)).toBeLessThan(0.1);
    const [soon, late] = weeksFor(0.05, 3)!;
    expect(soon).toBeLessThan(late!);
    expect(weeksFor(0.12, 3)![1]).toBeNull();
    expect(weeksFor(0.4, 3)).toBeNull();
  });

  it('knows what brings most', () => {
    const list = levers(race('half'), { ...rider, position: 'road' });
    expect(list.map((l) => l.what)).toEqual(expect.arrayContaining(['ftp', 'bars', 'tt', 'run', 'swim']));
    expect(list[0]!.what).toBe('tt');
    expect(levers(race('climb'), { ...rider, position: 'road' })[0]!.what).toBe('ftp');
  });

  it('judges endurance by long rides and hours', () => {
    expect(fadeFrom(45, 1)).toBe(FADE.worst);
    expect(fadeFrom(300, 12)).toBeCloseTo(FADE.best, 6);
    expect(fadeFrom(120, 5)).toBeLessThan(FADE.worst);
    expect(fadeFrom(120, 5)).toBeGreaterThan(FADE.best);
  });
});

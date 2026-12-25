import { Decoder, Stream } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { encodeCsv } from '../../src/lib/files/csv';
import { encodeFit } from '../../src/lib/files/fit';
import type { Lap, Streams } from '../../src/lib/ride/engine';
import { ftpFromTest, onTarget, resample, summarize, summarizeLaps } from '../../src/lib/ride/summary';
import type { Ride, RideData } from '../../src/lib/ride/types';
import { expand, parseProgram } from '../../src/lib/workout/parse';

const segments = expand(parseProgram('5m 50%\n3x 2m 100%, 2m 50%\n5m 50-40%'));

function makeRide(): { ride: Ride; data: RideData } {
  const streams: Streams = { power: [], target: [], cadence: [], heart: [] };
  const laps: Lap[] = segments.map((s) => ({ segment: s.index, start: s.start, end: s.end }));
  for (const s of segments) {
    for (let i = 0; i < s.duration; i++) {
      const target = s.load.unit === 'ftp' ? Math.round(((s.load.from + ((s.load.to - s.load.from) * i) / s.duration) / 100) * 200) : null;
      streams.target.push(target);
      streams.power.push((target ?? 0) + (i % 2 ? 2 : -2));
      streams.cadence.push(90);
      streams.heart.push(s.load.unit === 'ftp' && s.load.from === 100 ? 160 : 160 - Math.min(40, i * 0.6));
    }
  }
  const who = { ftp: 200, maxHr: 190, weight: 75 };
  const rideLaps = summarizeLaps(laps, segments, streams, 200);
  const n = streams.power.length;
  const ride: Ride = {
    id: 'r1',
    startedAt: Date.UTC(2026, 11, 26, 17, 3, 0),
    name: 'Threshold',
    workoutId: 'w',
    workoutText: '',
    ...who,
    demo: false,
    laps: rideLaps,
    pauses: [{ at: 400, ms: 90_000 }],
    summary: summarize(streams, rideLaps, who),
    updatedAt: 1,
  };
  const rrCount = new Array(n).fill(2);
  const rr = new Array(n * 2).fill(500);
  return { ride, data: { id: 'r1', streams, rr, rrCount } };
}

describe('ride summary', () => {
  const { ride } = makeRide();
  const s = ride.summary;

  it('adds up', () => {
    expect(s.seconds).toBe(1320);
    expect(s.power).toBeGreaterThan(120);
    expect(s.np).toBeGreaterThan(s.power);
    expect(s.kj).toBeCloseTo((s.power * s.seconds) / 1000, -1);
    expect(s.peaks[120]).toBe(200);
    expect(s.powerZones.reduce((a, b) => a + b)).toBe(1320);
    expect(s.zone).toBe(4);
    expect(s.trace).toHaveLength(180);
    expect(s.onTarget).toBe(1);
    expect(s.recovery).toBeGreaterThan(25);
    expect(s.distance).toBeGreaterThan(8000);
  });

  it('names and averages laps', () => {
    expect(ride.laps).toHaveLength(8);
    expect(ride.laps[1]).toMatchObject({ name: 'Threshold', target: 200, power: 200, heart: 160, cadence: 90, zone: 4 });
    expect(ride.laps[0]!.name).toBe('Recovery');
    expect(ride.laps.at(-1)!.name).toBe('Cool-down');
  });

  it('judges time on target fairly', () => {
    expect(onTarget(new Array(100).fill(200), new Array(100).fill(200))).toBe(1);
    expect(onTarget(new Array(100).fill(150), new Array(100).fill(200))).toBe(0);
    expect(onTarget(new Array(100).fill(150), new Array(100).fill(null))).toBeNull();
  });

  it('resamples', () => {
    expect(resample([1, 1, 3, 3], 2)).toEqual([1, 3]);
    expect(resample([1.4, 2.6], 5)).toEqual([1, 3]);
  });

  it('turns tests into an FTP', () => {
    expect(ftpFromTest('ramp', { ...s, peaks: { 60: 300 } })).toMatchObject({ ftp: 225 });
    expect(ftpFromTest('20min', { ...s, peaks: { 1200: 220 } })).toMatchObject({ ftp: 209 });
    expect(ftpFromTest('20min', { ...s, peaks: {} })).toBeNull();
  });
});

describe('exports', () => {
  const { ride, data } = makeRide();

  it("writes a FIT file that Garmin's own decoder accepts", () => {
    const bytes = encodeFit(ride, data);
    const decoder = new Decoder(Stream.fromByteArray([...bytes]));
    expect(decoder.isFIT()).toBe(true);
    expect(decoder.checkIntegrity()).toBe(true);
    const { messages, errors } = decoder.read();
    expect(errors).toEqual([]);

    const records = messages.recordMesgs!;
    expect(records).toHaveLength(1320);
    expect(records[400]).toMatchObject({ power: data.streams.power[400], cadence: 90 });
    const at = (i: number) => (records[i]!.timestamp as Date).getTime();
    expect(at(0)).toBe(ride.startedAt + 1000);
    expect(at(399)).toBe(ride.startedAt + 400_000);
    expect(at(400)).toBe(ride.startedAt + 401_000 + 90_000); // after the pause

    const session = messages.sessionMesgs![0]!;
    expect(session).toMatchObject({
      sport: 'cycling',
      subSport: 'indoorCycling',
      totalTimerTime: 1320,
      totalElapsedTime: 1410,
      avgPower: ride.summary.power,
      normalizedPower: ride.summary.np,
      thresholdPower: 200,
      avgHeartRate: ride.summary.heart,
      totalCalories: ride.summary.kcal,
    });
    expect(session.trainingStressScore as number).toBeCloseTo(ride.summary.load, 0);
    expect(session.totalDistance as number).toBeCloseTo(ride.summary.distance, -1);

    const laps = messages.lapMesgs!;
    expect(laps).toHaveLength(8);
    expect(laps[1]).toMatchObject({ avgPower: 200, totalTimerTime: 120 });
    expect(messages.eventMesgs!.map((e) => (e as { eventType: string }).eventType)).toEqual(['start', 'stopAll', 'start', 'stopAll']);
    expect(messages.activityMesgs![0]).toMatchObject({ numSessions: 1, totalTimerTime: 1320 });
    expect(messages.hrvMesgs).toHaveLength(1320);
  });

  it('leaves missing values out', () => {
    const streams = { power: [200, null], target: [200, 200], cadence: [90, null], heart: [null, null] };
    const { messages, errors } = new Decoder(Stream.fromByteArray([...encodeFit({ ...ride, laps: [], pauses: [] }, { id: 'x', streams })])).read();
    expect(errors).toEqual([]);
    expect(messages.recordMesgs![0]).not.toHaveProperty('heartRate');
    expect(messages.recordMesgs![1]).not.toHaveProperty('power');
  });

  it('writes CSV', () => {
    const csv = encodeCsv({ id: 'x', streams: { power: [200, null], target: [210, null], cadence: [90, 91], heart: [null, 140] } });
    expect(csv).toBe('second,target_w,power_w,cadence_rpm,heart_bpm\n1,210,200,90,\n2,,,91,140\n');
  });
});

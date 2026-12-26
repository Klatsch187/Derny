import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import * as state from '../../src/lib/store/state';
import { LIBRARY } from '../../src/lib/workout/library';
import { tryParse } from '../../src/lib/workout/parse';
import { planStats } from '../../src/lib/workout/plan';
import type { Ride, RideData } from '../../src/lib/ride/types';

const ride = (id: string, demo = false) => ({ id, startedAt: Date.now(), name: id, demo, updatedAt: 1, summary: { load: 50 } }) as Ride;
const data = (id: string) => ({ id, streams: { power: [1], target: [1], cadence: [1], heart: [1] } }) as RideData;

describe('state', () => {
  beforeAll(() => state.loadState());

  it('saves, edits, deletes and restores workouts', async () => {
    const w = await state.saveWorkout({ name: 'A', description: '', text: '5m 50%' });
    await state.saveWorkout({ ...w, name: 'B' });
    expect(state.myWorkouts.value.map((x) => x.name)).toEqual(['B']);
    expect(state.findWorkout(w.id)!.createdAt).toBe(w.createdAt);
    await state.deleteWorkout(w.id);
    expect(state.myWorkouts.value).toEqual([]);
    expect(state.everything().workouts).toHaveLength(1);
    await state.restoreWorkout(w);
    expect(state.myWorkouts.value).toHaveLength(1);
  });

  it('keeps demo rides out of the statistics', async () => {
    await state.putRide(ride('real'), data('real'));
    await state.putRide(ride('demo', true), data('demo'));
    expect(state.rides.value).toHaveLength(2);
    expect(state.realRides.value).toHaveLength(1);
    expect(state.form.value.at(-1)!.load).toBe(50);
    await state.deleteRide('demo');
    expect(state.everything().rides).toHaveLength(1);
  });

  it('trains with the newest weight', async () => {
    await state.saveBody('2026-12-20', { weight: 74, hrv: 61 });
    expect(state.profile.value.weight).toBe(74);
    await state.saveBody('2026-12-10', { weight: 80 });
    expect(state.profile.value.weight).toBe(74);
    await state.saveBody('2026-12-10', { weight: undefined });
    expect(state.body.value.map((b) => b.date)).toEqual(['2026-12-20']);
  });

  it('remembers FTP changes', async () => {
    await state.saveProfile({ ftp: 220 });
    await state.saveProfile({ ftp: 230 });
    expect(state.profile.value.ftpHistory.map((h) => h.ftp)).toEqual([230]);
  });

  it('restores a backup without losing newer edits', async () => {
    const file = JSON.stringify(await state.makeBackup());
    const w = state.myWorkouts.value[0]!;
    await state.saveWorkout({ ...w, name: 'Newer' });
    await state.deleteRide('real');
    expect(await state.readBackup(file)).toEqual({ rides: 0, workouts: 0, days: 0, others: 0, plan: false });
    expect(state.myWorkouts.value[0]!.name).toBe('Newer');
    await expect(state.readBackup('{}')).rejects.toThrow("isn't a Derny backup");
    await expect(state.readBackup('nope')).rejects.toThrow("isn't a Derny backup");
  });
});

describe('library', () => {
  it.each(LIBRARY.map((w) => [w.name, w] as const))('%s is a valid workout', (_, w) => {
    const { segments, error } = tryParse(w.text);
    expect(error).toBeNull();
    const s = planStats(segments, 200);
    expect(s.seconds).toBeGreaterThan(20 * 60);
    expect(s.seconds).toBeLessThan(100 * 60);
  });
});

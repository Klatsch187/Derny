import 'fake-indexeddb/auto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { option } from '../../src/lib/plan/advise';
import { logActivity, startPlan } from '../../src/lib/plan/live';
import type { PlanInput } from '../../src/lib/plan/types';
import type { Ride, RideData } from '../../src/lib/ride/types';
import { kvGet, kvSet } from '../../src/lib/store/db';
import * as state from '../../src/lib/store/state';
import { authorizeUrl, Strava, StravaError, type Tokens } from '../../src/lib/strava/api';
import * as link from '../../src/lib/strava/link';
import { FakeStrava } from '../fake-strava';

const NOW = new Date('2026-12-29T18:00:00');

const ride = (id: string, minutes = 40, extra: Partial<Ride> = {}): Ride => ({
  id,
  startedAt: NOW.getTime() - minutes * 60_000,
  name: 'Threshold 4 x 6',
  workoutId: null,
  workoutText: null,
  ftp: 200,
  maxHr: 190,
  weight: 75,
  demo: false,
  laps: [],
  pauses: [],
  summary: { seconds: minutes * 60, power: 150, maxPower: 200, np: 155, intensity: 0.8, load: 50, kj: 300, kcal: 300, distance: 9000, cadence: 88, heart: null, maxHeart: null, powerZones: [0, 0, 0, 0, 0, 0], heartZones: null, peaks: {}, onTarget: null, drift: null, recovery: null, zone: 4, trace: [] },
  updatedAt: 1,
  ...extra,
});
const data = (id: string, n = 60): RideData => ({ id, streams: { power: Array(n).fill(150), target: Array(n).fill(150), cadence: Array(n).fill(88), heart: Array(n).fill(null) } }) as unknown as RideData;

let strava: FakeStrava;
let opened: string[];

/** Goes through the whole sign-in. */
async function signIn() {
  await link.connectStrava(strava.app);
  await link.finishSignIn(strava.allow(opened.at(-1)!));
}
/** Lets everything that was started in the background come to an end. */
const settle = async () => {
  for (let i = 0; i < 60; i++) await vi.advanceTimersByTimeAsync(1000);
};

describe('Strava', () => {
  beforeAll(async () => {
    await state.loadState();
    await link.loadStrava();
  });
  beforeEach(async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    strava = new FakeStrava();
    link.useFetch(strava.fetch);
    opened = [];
    vi.stubGlobal('location', { origin: 'https://klatsch187.github.io', pathname: '/Derny/', assign: (u: string) => opened.push(u) });
    vi.stubGlobal('addEventListener', () => {});
    vi.stubGlobal('document', { addEventListener: () => {}, visibilityState: 'visible' });
    link.startStrava();
  });
  afterEach(async () => {
    await link.disconnectStrava();
    for (const r of state.rides.value) await state.deleteRide(r.id);
    for (const a of state.activities.value) await state.deleteActivity(a.id);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks for what it needs and nothing more', () => {
    const url = new URL(authorizeUrl({ id: '1', secret: 's' }, 'derny://klatsch187.github.io/strava', 'derny-x', true));
    expect(url.origin + url.pathname).toBe('https://www.strava.com/oauth/mobile/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: '1', redirect_uri: 'derny://klatsch187.github.io/strava', response_type: 'code', approval_prompt: 'auto', scope: 'activity:write,activity:read_all', state: 'derny-x' });
    expect(url.search).not.toContain('secret');
  });

  it('signs in, and forgets everything when it is disconnected', async () => {
    await signIn();
    expect(opened[0]).toContain(encodeURIComponent('https://klatsch187.github.io/Derny/'));
    expect(link.connected.value).toBe(true);
    expect(link.link.value).toMatchObject({ send: true, look: true });
    // The keys never leave the device with a backup.
    expect(JSON.stringify(await state.makeBackup())).not.toContain(strava.app.secret);
    await link.disconnectStrava();
    expect(strava.revoked).toBe(true);
    expect(await kvGet('strava')).toBeUndefined();
  });

  it('takes only the answer it is waiting for', async () => {
    await link.connectStrava(strava.app);
    await link.finishSignIn('https://klatsch187.github.io/Derny/?state=derny-someoneelse&code=code1&scope=activity:write');
    expect(link.connected.value).toBe(false);
    expect(link.problem.value).toContain('too old');
    expect(strava.requests).toEqual([]);

    await link.connectStrava(strava.app);
    const back = new URL(strava.allow(opened.at(-1)!));
    back.searchParams.delete('code');
    back.searchParams.set('error', 'access_denied');
    await link.finishSignIn(back.href);
    expect(link.problem.value).toContain('turned down');
  });

  it('says when the keys are wrong, and respects what the rider left out', async () => {
    await link.connectStrava({ ...strava.app, secret: 'b'.repeat(40) });
    await link.finishSignIn(strava.allow(opened.at(-1)!));
    expect(link.problem.value).toContain('Client ID and Client Secret');
    expect(link.connected.value).toBe(false);
    expect(link.link.value!.app.id).toBe(strava.app.id); // so that only the wrong part has to be typed again

    await link.connectStrava(strava.app);
    strava.offline = true;
    await link.finishSignIn(strava.allow(opened.at(-1)!));
    expect(link.problem.value).toBe('Strava didn’t answer. Try again in a moment.');
    strava.offline = false;

    strava.scope = 'read,activity:read_all';
    await signIn();
    expect(link.link.value).toMatchObject({ send: false, look: true });
    expect(link.may('write')).toBe(false);
  });

  it('sends every new ride by itself, but no short ones and no demos', async () => {
    await signIn();
    for (const [id, minutes, demo] of [['long', 40, false], ['short', 3, false], ['demo', 40, true]] as const) {
      await state.putRide(ride(id, minutes, { demo }), data(id));
      state.announceRide(id);
    }
    await settle();
    expect(strava.uploads).toEqual([{ external: 'derny-long', name: 'Threshold 4 x 6', description: null, trainer: '1', size: expect.any(Number), fit: true }]);
    expect(link.sentState('long')).toEqual({ at: expect.any(Number), activity: '10000000000000000100' });
    expect(link.sentState('short')).toBeNull();
    // By hand the short one goes too.
    await Promise.all([link.sendRide('short'), settle()]);
    expect(strava.uploads).toHaveLength(2);
  });

  it('keeps rides for later when there is no connection', async () => {
    await signIn();
    strava.offline = true;
    await state.putRide(ride('later'), data('later'));
    state.announceRide('later');
    await settle();
    expect(link.sentState('later')).toEqual({ waiting: true, error: expect.stringContaining("when you're online") });
    strava.offline = false;
    await link.setLink({ send: true }); // anything that wakes it up
    await settle();
    expect(link.sentState('later')!.at).toBeDefined();
    expect(strava.uploads).toHaveLength(1);
  });

  it('sends nothing more once the rider has switched it off', async () => {
    await signIn();
    strava.offline = true;
    await state.putRide(ride('no'), data('no'));
    state.announceRide('no');
    await settle();
    strava.offline = false;
    await link.setLink({ send: false });
    await state.putRide(ride('no2'), data('no2'));
    state.announceRide('no2');
    await settle();
    expect(strava.uploads).toEqual([]);
    expect(link.sentState('no')).toBeNull();
  });

  it('says in the settings when Strava refuses to show anything', async () => {
    await signIn();
    await settle();
    strava.status = 402;
    await link.lookAround(true);
    expect(link.problem.value).toContain('subscription');
    expect(link.connected.value).toBe(true);
    strava.status = 0;
    await link.lookAround(true);
    expect(link.problem.value).toBeNull();
  });

  it('counts a ride that is there already as sent', async () => {
    await signIn();
    await state.putRide(ride('twice'), data('twice'));
    await Promise.all([link.sendRide('twice'), settle()]);
    await kvSet('stravaSent', {});
    await link.loadStrava(); // a phone that doesn't remember
    await Promise.all([link.sendRide('twice'), settle()]);
    expect(strava.uploads).toHaveLength(1);
    expect(link.sentState('twice')!.activity).toBe('10000000000000000100');
  });

  it('gets new tokens in time, only once at a time', async () => {
    await signIn();
    const first = strava.refresh;
    vi.setSystemTime(NOW.getTime() + 7 * 3600_000);
    await Promise.all([link.lookAround(true), link.lookAround(true), link.lookAround(true)]);
    expect(strava.requests.filter((r) => r === 'POST /oauth/token')).toHaveLength(2);
    expect(strava.refresh).not.toBe(first);
    expect((await kvGet<link.Link>('strava'))!.tokens!.refresh).toBe(strava.refresh);
    expect(link.connected.value).toBe(true);
  });

  it('asks to connect again when Strava took the permission back', async () => {
    await signIn();
    strava.access = strava.refresh = 'gone';
    await state.putRide(ride('lost'), data('lost'));
    await Promise.all([link.sendRide('lost'), settle()]);
    expect(link.connected.value).toBe(false);
    expect(link.problem.value).toContain('Connect again');
    expect(link.sentState('lost')!.waiting).toBe(true);
    await signIn();
    await settle();
    expect(link.sentState('lost')!.at).toBeDefined(); // it went out after all
  });

  it('explains refusals in plain words', async () => {
    const say = async (status: number) => {
      strava.status = status;
      const t: Tokens = { access: 'a', refresh: 'r', expires: 9e15, scope: '' };
      const e = await new Strava(async () => t, strava.fetch).since(0).catch((x: StravaError) => x);
      return [(e as StravaError).kind, (e as StravaError).message];
    };
    expect(await say(403)).toEqual(['final', 'Strava refused this: Forbidden. Check whether your subscription is running and your API app is still active.']);
    expect((await say(429))[0]).toBe('later');
    expect((await say(503))[0]).toBe('later');
  });

  describe('what the rider did elsewhere', () => {
    const rider: PlanInput = { goal: 'olympic', date: '2027-05-16', days: [60, 60, 60, 60, 0, 120, 90], hours: 4, longRide: 60, longRun: 40, swim: 800, before: 'never', running: 'yes', strength: true, ftpKnown: true };

    it('is offered once, without what Derny knows already', async () => {
      strava.did('Run', '2026-12-28', 41);
      strava.did('Swim', '2026-12-27', 45);
      strava.did('Hike', '2026-12-27', 200);
      strava.did('Run', '2026-12-27', 3); // to the bus
      strava.did('WeightTraining', '2026-12-26', 0, { elapsed_time: 1800, moving_time: 0 });
      strava.did('Run', '2026-12-15', 30); // too long ago
      strava.did('VirtualRide', '2026-12-29', 40, { external_id: 'derny-abc.fit' });
      strava.did('Ride', '2026-12-29', 40, { start_date: new Date(NOW.getTime() - 41 * 60_000).toISOString() });
      await state.putRide(ride('mine', 40), data('mine')); // the same ride, uploaded by hand
      await logActivity({ date: '2026-12-27', sport: 'swim', name: 'Swim', minutes: 44, effort: 4 });
      await signIn();
      await link.lookAround(true);
      expect(link.news.value.map((d) => [d.sport, d.date, d.minutes])).toEqual([['run', '2026-12-28', 41], ['strength', '2026-12-26', 30]]);
      await link.settle(link.news.value[0]!.id);
      expect(link.news.value).toHaveLength(1);
      await link.setLink({ look: false });
      expect(link.news.value).toEqual([]);
      // Nothing of it is stored.
      expect(JSON.stringify(await Promise.all(['strava', 'stravaSent', 'stravaSettled'].map((k) => kvGet(k))))).not.toContain('Morning');
    });

    it('finds the session it belongs to', async () => {
      await startPlan(rider, option(rider, 'steady', '2026-12-28'));
      const run = state.plan.value!.sessions.find((s) => s.sport === 'run' && s.date <= '2026-12-29')!;
      strava.did('Run', run.date, run.minutes + 2);
      await signIn();
      await link.lookAround(true);
      const d = link.news.value[0]!;
      expect(link.sessionFor(d)!.id).toBe(run.id);
      await logActivity({ date: d.date, sport: 'run', name: run.name, minutes: d.minutes, effort: 4, sessionId: run.id });
      expect(link.news.value).toEqual([]);
      expect(link.sessionFor(d)?.id).not.toBe(run.id);
    });
  });

  it('forgets the numbers of activities after a week', async () => {
    await kvSet('stravaSent', { old: { at: NOW.getTime() - 8 * 86_400_000, activity: '1' }, new: { at: NOW.getTime() - 86_400_000, activity: '2' } });
    await kvSet('stravaSettled', { 1: NOW.getTime() - 8 * 86_400_000, 2: NOW.getTime() });
    await link.loadStrava();
    expect(link.sentState('old')).toEqual({ at: NOW.getTime() - 8 * 86_400_000 });
    expect(link.sentState('new')!.activity).toBe('2');
    expect(Object.keys((await kvGet<object>('stravaSettled'))!)).toEqual(['2']);
  });
});

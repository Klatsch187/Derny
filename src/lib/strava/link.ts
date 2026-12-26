import { computed, signal } from '@preact/signals';
import { encodeFit } from '../files/fit';
import { host } from '../host';
import { addDays } from '../metrics/form';
import { daysBetween } from '../plan/build';
import { statusOf } from '../plan/live';
import type { Session } from '../plan/types';
import { kvDelete, kvGet, kvSet } from '../store/db';
import { activities, findRide, plan, realRides, rideData, whenRideIsSaved } from '../store/state';
import { todayKey } from '../today';
import { authorizeUrl, renew, revoke, SCOPE, signIn, Strava, StravaError, type Done, type StravaApp, type Tokens } from './api';

/**
 * The rider's connection to Strava. Rides go there after they are saved, and what the rider did elsewhere is offered
 * for ticking off the plan.
 *
 * Apps may keep what they read from Strava for seven days at most. Derny doesn't store it at all: it looks at the last
 * week when it is opened, and only what the rider writes down stays. The keys stay on this device.
 */

export interface Link {
  app: StravaApp;
  /** Null until the rider has allowed the connection, or after Strava took it back. */
  tokens: Tokens | null;
  /** Send rides by themselves. */
  send: boolean;
  /** Offer what is on Strava for ticking off. */
  look: boolean;
}

/** What became of a ride's way to Strava. */
export interface Sent {
  at?: number;
  /** Its number there. Forgotten after a week, like everything that comes from Strava. */
  activity?: string;
  /** Goes out as soon as Strava can be reached. */
  waiting?: boolean;
  error?: string;
}

const WEEK = 7 * 86_400_000;
/** Shorter rides stay here unless the rider sends them. */
export const LEAST_MINUTES = 5;

export const link = signal<Link | null>(null);
export const connected = computed(() => !!link.value?.tokens);
/** Something the rider should know about the connection. */
export const problem = signal<string | null>(null);
export const signingIn = signal(false);
export const sending = signal<string | null>(null);
const sent = signal<Record<string, Sent>>({});
const found = signal<Done[]>([]);
/** Things from Strava that are done with, and since when. */
const settled = signal<Record<string, number>>({});

/** Tests put their own Strava here. */
let reachStrava: typeof fetch = (...a) => fetch(...a);
export const useFetch = (f: typeof fetch) => void (reachStrava = f);

const put = async (l: Link | null) => {
  link.value = l;
  await (l ? kvSet('strava', l) : kvDelete('strava'));
};
const alone = <T>(run: () => Promise<T>): Promise<T> => (typeof navigator !== 'undefined' && navigator.locks ? (navigator.locks.request('strava', run) as Promise<T>) : run());

let renewing: Promise<Tokens> | null = null;

/** Tokens that work. Only one tab at a time may renew them, because every renewal makes the ones before worthless. */
async function tokens(fresh: boolean): Promise<Tokens> {
  const now = link.value?.tokens;
  if (!now) throw new StravaError('Strava isn’t connected.', 'lost');
  const good = (t: Tokens) => t.expires - Date.now() > 5 * 60_000;
  if (!fresh && good(now)) return now;
  return (renewing ??= alone(async () => {
    const l = await kvGet<Link>('strava');
    if (!l?.tokens) throw new StravaError('Strava isn’t connected.', 'lost');
    if (l.tokens.access !== now.access && good(l.tokens)) {
      link.value = l; // another tab was faster
      return l.tokens;
    }
    const t = await renew(l.app, l.tokens, reachStrava);
    await put({ ...l, tokens: t });
    return t;
  }).finally(() => (renewing = null)));
}

const strava = new Strava(tokens, (...a) => reachStrava(...a));

/** Turns whatever went wrong into words, and gives up a connection that Strava no longer accepts. */
async function explain(e: unknown): Promise<StravaError> {
  const err = e instanceof StravaError ? e : new StravaError('Something went wrong with Strava. Derny tries again later.', 'later');
  if (!(e instanceof StravaError)) console.error(e);
  if (err.kind === 'lost' && link.value) {
    problem.value = err.message;
    await put({ ...link.value, tokens: null });
  }
  return err;
}

/* ---------- connecting ---------- */

const randomText = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Leads to the page on Strava where the rider allows the connection. */
export async function connectStrava(app: StravaApp) {
  const state = `derny-${randomText()}`;
  problem.value = null;
  await put({ app, tokens: null, send: link.value?.send ?? true, look: link.value?.look ?? true });
  await kvSet('stravaState', state);
  location.assign(authorizeUrl(app, host.comeBack(), state, host.app));
}

/** Whether an address is the way back from that page. */
export const isWayBack = (url: string) => /[?&]state=derny-/.test(url);

let isLoaded: () => void;
const loaded = new Promise<void>((r) => (isLoaded = r));

/** Whether Derny is still waiting for the rider to come back from Strava. */
export const signInPending = async () => (await kvGet<string>('stravaState')) !== undefined;

/** Finishes the sign-in with the address Strava sent the rider back to. */
export async function finishSignIn(url: string) {
  await loaded;
  const q = new URL(url).searchParams;
  const expected = await kvGet<string>('stravaState');
  await kvDelete('stravaState');
  const l = link.value;
  if (!l || q.get('state') !== expected) {
    problem.value = 'This sign-in is too old. Connect again.';
    return;
  }
  const code = q.get('code');
  if (!code) {
    problem.value = 'Strava isn’t connected, because the request was turned down there.';
    return;
  }
  signingIn.value = true;
  try {
    const t = await signIn(l.app, code, q.get('scope') ?? SCOPE, reachStrava);
    // The rider can leave parts out on Strava's page.
    await put({ ...l, tokens: t, send: l.send && t.scope.includes('activity:write'), look: l.look && t.scope.includes('activity:read') });
    problem.value = null;
    void work();
  } catch (e) {
    const err = await explain(e);
    problem.value = err.kind === 'later' ? 'Strava didn’t answer. Try again in a moment.' : err.message;
  } finally {
    signingIn.value = false;
  }
}

export const may = (what: 'write' | 'read') => !!link.value?.tokens?.scope.includes(`activity:${what}`);

export async function setLink(patch: Partial<Pick<Link, 'send' | 'look'>>) {
  if (link.value) await put({ ...link.value, ...patch });
  if (patch.send === false) await dropWaiting();
  void work();
}

/** Takes the permission back on Strava and forgets the keys. */
export async function disconnectStrava() {
  const l = link.value;
  await put(null);
  problem.value = null;
  found.value = [];
  settled.value = {};
  await Promise.all([kvDelete('stravaSettled'), dropWaiting()]);
  if (l?.tokens) await revoke(l.app, l.tokens, reachStrava).catch(() => false);
}

/* ---------- sending rides ---------- */

const putSent = async (id: string, s: Sent) => {
  sent.value = { ...sent.value, [id]: s };
  await kvSet('stravaSent', sent.value);
};

/** Rides that haven't gone out yet stay here. */
async function dropWaiting() {
  sent.value = Object.fromEntries(Object.entries(sent.value).filter(([, s]) => s.at));
  await kvSet('stravaSent', sent.value);
}

/** What is known about a ride's way to Strava. */
export const sentState = (id: string): Sent | null => sent.value[id] ?? null;

/** Sends a ride because the rider asked for it. */
export async function sendRide(id: string): Promise<void> {
  // One at a time: if another one is on its way, this one goes next.
  if (sending.value) await putSent(id, { waiting: true });
  else await send(id);
  void work();
}

async function send(id: string) {
  sending.value = id;
  const ride = findRide(id);
  const data = await rideData(id);
  if (!ride || ride.demo || !data) {
    sending.value = null;
    // Deleted before it could go out.
    const { [id]: _, ...rest } = sent.value;
    sent.value = rest;
    await kvSet('stravaSent', rest);
    return;
  }
  try {
    const activity = await strava.send(encodeFit(ride, data), { rideId: id, name: ride.name });
    await putSent(id, { at: Date.now(), ...(activity ? { activity } : {}) });
    problem.value = null;
  } catch (e) {
    const err = await explain(e);
    await putSent(id, { error: err.message, ...(err.kind === 'final' ? {} : { waiting: true }) });
  } finally {
    sending.value = null;
  }
}

async function rideSaved(id: string) {
  const ride = findRide(id);
  if (!ride || ride.demo || !link.value?.send || ride.summary.seconds < LEAST_MINUTES * 60) return;
  await putSent(id, { waiting: true });
  await work();
}

/* ---------- looking at Strava ---------- */

let lookedAt = 0;

/** Asks Strava for the last week, at most every ten minutes. */
export async function lookAround(now = false) {
  if (!connected.value || !link.value!.look || (!now && Date.now() - lookedAt < 600_000)) return;
  lookedAt = Date.now();
  try {
    found.value = await strava.since(Date.now() - WEEK);
    problem.value = null;
  } catch (e) {
    const err = await explain(e);
    if (err.kind === 'final') problem.value = err.message;
  }
}

/** What is on Strava and not in Derny yet, the latest first. */
export const news = computed<Done[]>(() => {
  if (!link.value?.look) return [];
  const since = addDays(todayKey(), -6);
  return found.value
    .filter(
      (d) =>
        !d.own &&
        d.minutes >= LEAST_MINUTES &&
        d.date >= since &&
        !settled.value[d.id] &&
        !(d.sport === 'bike' && realRides.value.some((r) => Math.abs(r.startedAt - d.start) < 15 * 60_000)) &&
        !activities.value.some((a) => a.sport === d.sport && a.date === d.date && Math.abs(a.minutes - d.minutes) <= 3),
    )
    .sort((a, b) => b.start - a.start);
});

/** The session of the plan it most likely was: the same sport, the nearest day, then the nearest length. */
export function sessionFor(d: Done): Session | null {
  const today = todayKey();
  const far = (s: Session) => Math.abs(daysBetween(s.date, d.date)) * 1000 + Math.abs(s.minutes - d.minutes);
  return (
    plan.value?.sessions
      .filter((s) => s.sport === d.sport && Math.abs(daysBetween(s.date, d.date)) <= 1 && ['open', 'missed'].includes(statusOf(s, today)))
      .sort((a, b) => far(a) - far(b))[0] ?? null
  );
}

/** Counted or not wanted: it isn't offered again. */
export async function settle(id: string) {
  settled.value = { ...settled.value, [id]: Date.now() };
  await kvSet('stravaSettled', settled.value);
}

/* ---------- in the background ---------- */

let working = false;
let again = false;

/** Sends what is waiting, each ride once, and looks what is new. */
async function work() {
  again = true;
  if (working) return;
  working = true;
  try {
    while (again) {
      again = false;
      for (const id of Object.keys(sent.value)) {
        if (sent.value[id]!.waiting && !sending.value && connected.value && navigator.onLine !== false) await send(id);
      }
      if (navigator.onLine !== false) await lookAround();
    }
  } finally {
    working = false;
  }
}

const recent = (at: number | undefined) => at !== undefined && Date.now() - at < WEEK;

export async function loadStrava() {
  link.value = (await kvGet<Link>('strava')) ?? null;
  const s = (await kvGet<Record<string, Sent>>('stravaSent')) ?? {};
  sent.value = Object.fromEntries(Object.entries(s).map(([id, { activity, ...x }]) => [id, activity && recent(x.at) ? { ...x, activity } : x]));
  const t = (await kvGet<Record<string, number>>('stravaSettled')) ?? {};
  settled.value = Object.fromEntries(Object.entries(t).filter(([, at]) => recent(at)));
  await Promise.all([kvSet('stravaSent', sent.value), kvSet('stravaSettled', settled.value)]);
  isLoaded();
}

export function startStrava() {
  whenRideIsSaved((id) => void rideSaved(id));
  addEventListener('online', () => void work());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void work());
  void work();
}

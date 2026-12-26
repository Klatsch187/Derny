import type { Sport } from '../plan/types';

/**
 * Strava's API as far as Derny uses it: sign in, send a ride, look at the last days.
 *
 * Signing in needs a secret that belongs to one registered app, and a public app can't keep a secret. So every rider
 * registers an app of their own on Strava and enters its keys, which stay on the device.
 */

export interface StravaApp {
  id: string;
  secret: string;
}

export interface Tokens {
  access: string;
  refresh: string;
  /** When the access token stops working, in ms. */
  expires: number;
  /** What the rider allowed. */
  scope: string;
}

/** Something the rider did, as Strava lists it. */
export interface Done {
  id: string;
  sport: Sport;
  /** The day where it happened, and the moment it began in ms. */
  date: string;
  start: number;
  minutes: number;
  name: string;
  /** Sent by Derny itself. */
  own: boolean;
}

export class StravaError extends Error {
  constructor(
    message: string,
    /** `lost`: the connection has to be made again. `later`: trying again may help. */
    readonly kind: 'lost' | 'later' | 'final' = 'final',
  ) {
    super(message);
  }
}

const WEB = 'https://www.strava.com';
const API = `${WEB}/api/v3`;
export const SCOPE = 'activity:write,activity:read_all';
/** How Derny recognises its own rides on Strava. */
const MARK = 'derny-';

export const NEW_APP = `${WEB}/settings/api`;
export const UPLOAD_PAGE = `${WEB}/upload/select`;
export const activityUrl = (id: string) => `${WEB}/activities/${id}`;

/** The page where the rider allows the connection. On a phone, Strava's own app takes over from the mobile address. */
export function authorizeUrl(app: StravaApp, redirect: string, state: string, mobile: boolean): string {
  const q = new URLSearchParams({ client_id: app.id, redirect_uri: redirect, response_type: 'code', approval_prompt: 'auto', scope: SCOPE, state });
  return `${WEB}/oauth/${mobile ? 'mobile/' : ''}authorize?${q}`;
}

type Fetch = typeof fetch;

async function reach(fetchFn: Fetch, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetchFn(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new StravaError("Couldn't reach Strava. Derny tries again when you're online.", 'later');
  }
}

interface Answer {
  message?: string;
  errors?: { resource?: string; field?: string; code?: string }[];
}
const answer = async (r: Response): Promise<Answer> => ((await r.json().catch(() => ({}))) ?? {}) as Answer;

async function token(app: StravaApp, grant: Record<string, string>, fetchFn: Fetch): Promise<Omit<Tokens, 'scope'> & { scope?: string }> {
  const r = await reach(fetchFn, `${WEB}/oauth/token`, { method: 'POST', body: new URLSearchParams({ client_id: app.id, client_secret: app.secret, ...grant }) });
  if (r.status === 429 || r.status >= 500) throw new StravaError('Strava is busy right now. Derny tries again later.', 'later');
  if (!r.ok) {
    const { errors = [] } = await answer(r);
    const wrong = errors[0];
    if (wrong?.resource === 'Application') throw new StravaError('Strava doesn’t know this Client ID and Client Secret. Check both, and whether your subscription is still running.', 'lost');
    throw new StravaError('Strava no longer accepts this connection. Connect again.', 'lost');
  }
  const t = (await r.json()) as { access_token: string; refresh_token: string; expires_at: number; scope?: string };
  return { access: t.access_token, refresh: t.refresh_token, expires: t.expires_at * 1000, ...(t.scope ? { scope: t.scope } : {}) };
}

/** Turns the code from the sign-in into tokens. */
export async function signIn(app: StravaApp, code: string, scope: string, fetchFn: Fetch): Promise<Tokens> {
  return { scope, ...(await token(app, { grant_type: 'authorization_code', code }, fetchFn)) };
}

/** An hour before the end Strava hands out a new token. The old refresh token is worthless from then on. */
export async function renew(app: StravaApp, t: Tokens, fetchFn: Fetch): Promise<Tokens> {
  return { scope: t.scope, ...(await token(app, { grant_type: 'refresh_token', refresh_token: t.refresh }, fetchFn)) };
}

/** Takes the permission back. Best effort: the rider can also do it on Strava. */
export async function revoke(app: StravaApp, t: Tokens, fetchFn: Fetch): Promise<boolean> {
  const r = await reach(fetchFn, `${WEB}/oauth/revoke`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${app.id}:${app.secret}`)}` },
    body: new URLSearchParams({ token: t.refresh, token_type_hint: 'refresh_token' }),
  });
  return r.ok;
}

const SPORTS: Record<string, Sport> = {
  Run: 'run',
  TrailRun: 'run',
  VirtualRun: 'run',
  Swim: 'swim',
  Ride: 'bike',
  VirtualRide: 'bike',
  GravelRide: 'bike',
  MountainBikeRide: 'bike',
  EBikeRide: 'bike',
  EMountainBikeRide: 'bike',
  Velomobile: 'bike',
  Handcycle: 'bike',
  WeightTraining: 'strength',
  Crossfit: 'strength',
  HighIntensityIntervalTraining: 'strength',
};

interface Listed {
  id: number;
  id_str?: string;
  name: string;
  sport_type?: string;
  type?: string;
  start_date: string;
  start_date_local: string;
  moving_time: number;
  elapsed_time: number;
  external_id?: string | null;
}

/** Without tags, since some of Strava's messages come with links in them. */
const plain = (html: string) => html.replace(/<[^>]*>/g, '').trim();

/** Speaks for one rider. `tokens` hands out tokens that work, new ones if asked for. */
export class Strava {
  constructor(
    private readonly tokens: (fresh: boolean) => Promise<Tokens>,
    private readonly fetchFn: Fetch = (...a) => fetch(...a),
  ) {}

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const send = async (fresh: boolean) => reach(this.fetchFn, `${API}${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${(await this.tokens(fresh)).access}` } });
    let r = await send(false);
    if (r.status === 401) r = await send(true);
    if (r.status === 401) throw new StravaError('Strava no longer accepts this connection. Connect again.', 'lost');
    if (r.status === 402 || r.status === 403) {
      const { message } = await answer(r);
      throw new StravaError(`Strava refused this${message ? `: ${plain(message)}` : ''}. Check whether your subscription is running and your API app is still active.`);
    }
    if (r.status === 429) throw new StravaError('Strava allows only so many requests a day. Derny tries again later.', 'later');
    if (r.status >= 500) throw new StravaError('Strava is busy right now. Derny tries again later.', 'later');
    return r;
  }

  /** Sends a ride and waits until Strava has made an activity of it. Resolves to its id, if Strava is quick enough. */
  async send(file: Uint8Array, o: { rideId: string; name: string }, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Promise<string | null> {
    const form = new FormData();
    form.append('data_type', 'fit');
    form.append('external_id', `${MARK}${o.rideId}`);
    form.append('name', o.name);
    form.append('trainer', '1');
    form.append('file', new Blob([file as BlobPart], { type: 'application/vnd.ant.fit' }), `${MARK}${o.rideId}.fit`);
    let r = await this.call('/uploads', { method: 'POST', body: form });
    for (let i = 0; ; i++) {
      const text = await r.text();
      // The numbers can be too long for JavaScript, so they are read as text.
      const activity = text.match(/"activity_id"\s*:\s*"?(\d+)/)?.[1];
      if (activity) return activity;
      let status: { error?: string | null; id_str?: string } = {};
      try {
        status = JSON.parse(text) as typeof status;
      } catch {
        // handled below
      }
      if (status.error) {
        const twin = /duplicate/i.test(status.error);
        if (twin) return status.error.match(/activities\/(\d+)/)?.[1] ?? status.error.match(/activity (\d+)/)?.[1] ?? null;
        throw new StravaError(`Strava couldn’t read the ride: ${plain(status.error)}`);
      }
      const upload = status.id_str ?? text.match(/"id"\s*:\s*(\d+)/)?.[1];
      if (!r.ok || !upload) throw new StravaError(`Strava answered with an error (${r.status}).`);
      if (i >= 15) return null; // it will turn up there sooner or later
      await wait(i < 5 ? 2000 : 5000);
      r = await this.call(`/uploads/${upload}`);
    }
  }

  /** What the rider did since a moment in time, in the sports Derny plans. */
  async since(ms: number): Promise<Done[]> {
    const r = await this.call(`/athlete/activities?after=${Math.floor(ms / 1000)}&per_page=100`);
    if (!r.ok) throw new StravaError(`Strava answered with an error (${r.status}).`);
    const text = (await r.text()).replace(/"id"\s*:\s*(\d{16,})/g, '"id":"$1"');
    const list = JSON.parse(text) as Listed[];
    return list.flatMap((a) => {
      const sport = SPORTS[a.sport_type ?? a.type ?? ''];
      if (!sport) return [];
      const seconds = sport === 'strength' || !a.moving_time ? a.elapsed_time : a.moving_time;
      return [{ id: a.id_str ?? String(a.id), sport, date: a.start_date_local.slice(0, 10), start: Date.parse(a.start_date), minutes: Math.round(seconds / 60), name: a.name, own: a.external_id?.startsWith(MARK) ?? false }];
    });
  }
}

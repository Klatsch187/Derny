/** Just enough of Strava, in memory: one rider, one API app, tokens that end after six hours. */
export class FakeStrava {
  readonly app = { id: '180001', secret: 'a'.repeat(40) };
  now = () => Date.now();
  requests: string[] = [];
  uploads: { external: string; name: string; description: string | null; trainer: string | null; size: number; fit: boolean }[] = [];
  /** What the rider did elsewhere, as Strava's API lists it. */
  list: Record<string, unknown>[] = [];
  /** Polls until an upload has become an activity. */
  slow = 1;
  status = 0;
  offline = false;
  revoked = false;
  scope = 'read,activity:write,activity:read_all';
  access = '';
  refresh = '';
  private expires = 0;
  private codes = new Set<string>();
  private polls = new Map<string, number>();
  private n = 0;

  /** The rider presses "Authorize". */
  allow(url: string): string {
    const q = new URL(url).searchParams;
    if (q.get('client_id') !== this.app.id) throw new Error('unknown app');
    const code = `code${++this.n}`;
    this.codes.add(code);
    return `${q.get('redirect_uri')}?${new URLSearchParams({ state: q.get('state')!, code, scope: this.scope })}`;
  }

  private json = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  private hand() {
    this.access = `access${++this.n}`;
    this.refresh = `refresh${++this.n}`;
    this.expires = this.now() + 21600_000;
    return this.json({ token_type: 'Bearer', access_token: this.access, refresh_token: this.refresh, expires_at: Math.floor(this.expires / 1000), expires_in: 21600, scope: this.scope });
  }

  async answer(method: string, url: string, headers: Headers, body: FormData | URLSearchParams | null): Promise<Response> {
    const { pathname: path, searchParams } = new URL(url);
    this.requests.push(`${method} ${path}`);
    if (this.offline) throw new TypeError('Failed to fetch');
    if (this.status) return this.json({ message: 'Forbidden' }, this.status);
    const error = (resource: string, field: string, status = 401) => this.json({ message: 'Authorization Error', errors: [{ resource, field, code: 'invalid' }] }, status);
    if (path === '/oauth/token') {
      const q = body as URLSearchParams;
      if (q.get('client_id') !== this.app.id || q.get('client_secret') !== this.app.secret) return error('Application', '');
      if (q.get('grant_type') === 'refresh_token') return q.get('refresh_token') === this.refresh ? this.hand() : error('RefreshToken', 'refresh_token', 400);
      return this.codes.delete(q.get('code') ?? '') ? this.hand() : error('AuthorizationCode', 'code', 400);
    }
    if (path === '/oauth/revoke') {
      if (headers.get('authorization') !== `Basic ${btoa(`${this.app.id}:${this.app.secret}`)}`) return error('Application', '');
      this.revoked = true;
      this.access = this.refresh = '';
      return new Response(null, { status: 200 });
    }
    if (!this.access || headers.get('authorization') !== `Bearer ${this.access}` || this.now() > this.expires) return error('Athlete', 'access_token');
    if (path === '/api/v3/uploads' && method === 'POST') {
      const f = body as FormData;
      const file = f.get('file') as File;
      const bytes = new Uint8Array(await file.arrayBuffer());
      const external = String(f.get('external_id'));
      const twin = this.uploads.findIndex((u) => u.external === external);
      const id = String(900000 + this.uploads.length);
      const answer = (o: object) => this.json({ id: Number(id), id_str: id, external_id: external, error: null, status: 'Your activity is still being processed.', activity_id: null, ...o }, 201);
      if (twin >= 0) return answer({ error: `${external}.fit duplicate of <a href='/activities/${this.activity(twin)}' target='_blank'>${f.get('name')}</a>`, status: 'There was an error processing your activity.' });
      this.uploads.push({ external, name: String(f.get('name')), description: f.get('description') as string | null, trainer: f.get('trainer') as string | null, size: bytes.length, fit: String.fromCharCode(...bytes.subarray(8, 12)) === '.FIT' });
      return answer({});
    }
    const upload = path.match(/^\/api\/v3\/uploads\/(\d+)$/)?.[1];
    if (upload) {
      const polls = (this.polls.get(upload) ?? 0) + 1;
      this.polls.set(upload, polls);
      const ready = polls >= this.slow;
      // Longer than JavaScript's numbers, like Strava's will be from 2027 on.
      return this.json(`{"id":${upload},"id_str":"${upload}","external_id":"x","error":null,"status":"${ready ? 'Your activity is ready.' : 'Your activity is still being processed.'}","activity_id":${ready ? this.activity(Number(upload) - 900000) : null}}`);
    }
    if (path === '/api/v3/athlete/activities') {
      const after = Number(searchParams.get('after')) * 1000;
      return this.json(this.list.filter((a) => Date.parse(String(a.start_date)) > after));
    }
    return this.json({ message: 'Record Not Found' }, 404);
  }

  activity = (i: number) => `10000000000000000${100 + i}`;

  fetch = (async (url: string, init: RequestInit = {}) => {
    const b = init.body;
    return this.answer(init.method ?? 'GET', url, new Headers(init.headers), b instanceof FormData || b instanceof URLSearchParams ? b : null);
  }) as typeof fetch;

  /** Adds something the rider recorded with a watch, `day` as YYYY-MM-DD. */
  did(sport_type: string, day: string, minutes: number, extra: Record<string, unknown> = {}) {
    const id = 500 + this.list.length;
    this.list.push({ id, id_str: String(id), name: `Morning ${sport_type}`, sport_type, start_date: `${day}T07:10:00Z`, start_date_local: `${day}T08:10:00Z`, moving_time: minutes * 60, elapsed_time: minutes * 60 + 240, external_id: 'garmin_push_1', ...extra });
  }
}

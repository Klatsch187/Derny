import { beforeEach, describe, expect, it } from 'vitest';
import type { Ride, RideData } from '../../src/lib/ride/types';
import type { BodyEntry, Profile } from '../../src/lib/store/types';
import { DEFAULT_PROFILE } from '../../src/lib/store/types';
import { GitHubSync, ridePath, tokenUrl, type LocalStore, type RemoteMemory } from '../../src/lib/sync/github';
import type { Workout } from '../../src/lib/workout/types';

/** Just enough of GitHub's REST API, in memory. */
class FakeGitHub {
  files = new Map<string, { sha: string; content: string }>();
  commits: string[] = [];
  requests: string[] = [];
  isPrivate = true;
  canPush = true;
  status = 0;
  private n = 0;

  fetch = (async (url: string, init: RequestInit = {}) => {
    const path = url.replace('https://api.github.com/repos/me/log', '');
    this.requests.push(`${init.method ?? 'GET'} ${path}`);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (this.status) return json({}, this.status);
    if (path === '') return json({ private: this.isPrivate, default_branch: 'main', permissions: { push: this.canPush } });
    if (path.startsWith('/git/trees/')) {
      if (!this.files.size) return json({ message: 'Git Repository is empty.' }, 409);
      return json({ tree: [...this.files].map(([p, f]) => ({ path: p, type: 'blob', sha: f.sha })) });
    }
    if (path.startsWith('/git/blobs/')) {
      const f = [...this.files.values()].find((x) => x.sha === path.slice(11))!;
      return json({ content: f.content.replace(/(.{60})/g, '$1\n') });
    }
    if (path.startsWith('/contents/') && init.method === 'PUT') {
      const p = decodeURIComponent(path.slice(10));
      const b = JSON.parse(init.body as string) as { message: string; content: string; sha?: string };
      if (this.files.get(p)?.sha !== b.sha) return json({ message: 'sha mismatch' }, 409);
      const sha = `sha${++this.n}`;
      this.files.set(p, { sha, content: b.content });
      this.commits.push(b.message);
      return json({ content: { sha } }, 201);
    }
    return json({}, 404);
  }) as typeof fetch;

  json(path: string) {
    return JSON.parse(Buffer.from(this.files.get(path)!.content, 'base64').toString('utf8'));
  }
}

class FakeDevice implements LocalStore {
  workouts: Workout[] = [];
  rides: Ride[] = [];
  body: BodyEntry[] = [];
  profile: Profile = DEFAULT_PROFILE;
  rideData = new Map<string, RideData>();
  memory: RemoteMemory | undefined;

  all = () => ({ workouts: this.workouts, rides: this.rides, body: this.body, profile: this.profile });
  data = async (id: string) => this.rideData.get(id);
  putWorkout = async (w: Workout) => void (this.workouts = [...this.workouts.filter((x) => x.id !== w.id), w]);
  putRide = async (r: Ride, d: RideData | null) => {
    this.rides = [...this.rides.filter((x) => x.id !== r.id), r];
    if (d) this.rideData.set(r.id, d);
    if (r.deleted) this.rideData.delete(r.id);
  };
  putBody = async (b: BodyEntry) => void (this.body = [...this.body.filter((x) => x.date !== b.date), b]);
  putProfile = async (p: Profile) => void (this.profile = p);

  async sync(gh: FakeGitHub) {
    const { memory, result } = await new GitHubSync({ repo: 'me/log', token: 't' }, gh.fetch).sync(this, this.memory);
    this.memory = memory;
    return result;
  }
}

const ride = (id: string, at: number, extra: Partial<Ride> = {}): Ride =>
  ({ id, startedAt: at, name: 'Über-Tempo', demo: false, updatedAt: at, summary: { seconds: 3720, power: 187, load: 74 }, ...extra }) as Ride;
const data = (id: string): RideData => ({ id, streams: { power: [200, 201], target: [200, 200], cadence: [90, 90], heart: [140, 141] } });

describe('GitHub sync', () => {
  let gh: FakeGitHub;
  let phone: FakeDevice;
  let laptop: FakeDevice;
  const T = Date.UTC(2026, 11, 26, 17);

  beforeEach(() => {
    gh = new FakeGitHub();
    phone = new FakeDevice();
    laptop = new FakeDevice();
  });

  it('turns every ride into a commit', async () => {
    await phone.putRide(ride('b', T + 86_400_000, { name: 'Second' }), data('b'));
    await phone.putRide(ride('a', T), data('a'));
    await phone.putRide(ride('demo', T, { demo: true }), data('demo'));
    expect(await phone.sync(gh)).toEqual({ sent: 2, received: 0 });
    expect(gh.commits).toEqual(['Start training log', 'Ride: Über-Tempo, 62 min, 187 W average, load 74', 'Ride: Second, 62 min, 187 W average, load 74']);
    expect(ridePath(ride('a', T))).toBe('rides/2026/2026-12-26-a.json');
    expect(gh.json('rides/2026/2026-12-26-a.json')).toMatchObject({ ride: { name: 'Über-Tempo' }, data: { streams: { power: [200, 201] } } });
  });

  it('does nothing when nothing changed', async () => {
    await phone.putRide(ride('a', T), data('a'));
    await phone.sync(gh);
    gh.requests = [];
    expect(await phone.sync(gh)).toEqual({ sent: 0, received: 0 });
    expect(gh.requests).toEqual(['GET ', 'GET /git/trees/main?recursive=1']);
  });

  it('brings a second device up to date and back', async () => {
    await phone.putRide(ride('a', T), data('a'));
    await phone.putWorkout({ id: 'w', name: 'Mine', description: '', text: '5m 50%', createdAt: 1, updatedAt: 1 });
    await phone.putProfile({ ...DEFAULT_PROFILE, ftp: 240, updatedAt: 5 });
    await phone.sync(gh);

    await laptop.putBody({ date: '2026-12-26', weight: 74, updatedAt: 3 });
    expect(await laptop.sync(gh)).toEqual({ sent: 1, received: 3 });
    expect(laptop.rides[0]!.name).toBe('Über-Tempo');
    expect(laptop.rideData.get('a')!.streams.power).toEqual([200, 201]);
    expect(laptop.workouts[0]!.name).toBe('Mine');
    expect(laptop.profile.ftp).toBe(240);

    expect(await phone.sync(gh)).toEqual({ sent: 0, received: 1 });
    expect(phone.body).toEqual([{ date: '2026-12-26', weight: 74, updatedAt: 3 }]);
  });

  it('lets the newest edit win', async () => {
    await phone.putRide(ride('a', T), data('a'));
    await phone.sync(gh);
    await laptop.sync(gh);
    await laptop.putRide({ ...laptop.rides[0]!, note: 'Good legs', updatedAt: T + 10 }, null);
    await laptop.sync(gh);
    await phone.sync(gh);
    expect(phone.rides[0]!.note).toBe('Good legs');
    expect(phone.rideData.get('a')).toBeDefined();
  });

  it('carries deletions across without bringing rides back', async () => {
    await phone.putRide(ride('a', T), data('a'));
    await phone.sync(gh);
    await laptop.sync(gh);
    await phone.putRide({ ...phone.rides[0]!, deleted: true, updatedAt: T + 10 }, null);
    await phone.sync(gh);
    expect(gh.json('rides/2026/2026-12-26-a.json').data).toBeNull();
    await laptop.sync(gh);
    expect(laptop.rides[0]!.deleted).toBe(true);
    expect(await laptop.sync(gh)).toEqual({ sent: 0, received: 0 });
    expect(await phone.sync(gh)).toEqual({ sent: 0, received: 0 });
  });

  it('refuses public repositories', async () => {
    gh.isPrivate = false;
    await phone.putRide(ride('a', T), data('a'));
    await expect(phone.sync(gh)).rejects.toThrow('public');
    expect(gh.commits).toEqual([]);
  });

  it('explains token problems', async () => {
    gh.status = 401;
    await expect(phone.sync(gh)).rejects.toThrow('did not accept the token');
    gh.status = 404;
    await expect(phone.sync(gh)).rejects.toThrow("can't find this repository");
    gh.status = 0;
    gh.canPush = false;
    await expect(phone.sync(gh)).rejects.toThrow('read and write');
    await expect(new GitHubSync({ repo: 'nonsense', token: '' }, gh.fetch).check()).rejects.toThrow('owner/name');
  });

  it('prefills the token page', () => {
    const u = new URL(tokenUrl('Klatsch187'));
    expect(u.searchParams.get('contents')).toBe('write');
    expect(u.searchParams.get('target_name')).toBe('Klatsch187');
  });
});

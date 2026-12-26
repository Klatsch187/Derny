import type { Activity, Plan } from '../plan/types';
import type { Ride, RideData } from '../ride/types';
import type { BodyEntry, Profile } from '../store/types';
import type { Workout } from '../workout/types';

/**
 * Backs up to a private GitHub repository: one commit per ride, plus JSON files for
 * workouts, body numbers and profile. The same repository can be used from several devices.
 */

export interface RepoConfig {
  repo: string; // owner/name
  token: string;
}

/** What was last seen in the repository, so only changes are fetched and sent. */
export interface RemoteMemory {
  repo: string;
  /** path → blob sha */
  shas: Record<string, string>;
  /** ride id → updatedAt of the version in the repository */
  rides: Record<string, number>;
}

export interface LocalStore {
  all(): { workouts: Workout[]; rides: Ride[]; body: BodyEntry[]; profile: Profile; plan: Plan | null; activities: Activity[] };
  data(id: string): Promise<RideData | undefined>;
  putWorkout(w: Workout): Promise<void>;
  putRide(r: Ride, d: RideData | null): Promise<void>;
  putBody(b: BodyEntry): Promise<void>;
  putProfile(p: Profile): Promise<void>;
  putPlan(p: Plan): Promise<void>;
  putActivity(a: Activity): Promise<void>;
}

export interface SyncResult {
  sent: number;
  received: number;
}

export class SyncError extends Error {}

interface RideFile {
  version: 1;
  ride: Ride;
  data: RideData | null;
}

const API = 'https://api.github.com';

const toBase64 = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

const pad = (n: number) => String(n).padStart(2, '0');

export function ridePath(r: Pick<Ride, 'id' | 'startedAt'>): string {
  const d = new Date(r.startedAt);
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return `rides/${d.getUTCFullYear()}/${day}-${r.id}.json`;
}

const rideIdFrom = (path: string) => path.match(/^rides\/\d{4}\/\d{4}-\d{2}-\d{2}-(.+)\.json$/)?.[1] ?? null;

export function commitMessage(r: Ride): string {
  if (r.deleted) return `Remove ride: ${r.name}`;
  const s = r.summary;
  return `Ride: ${r.name}, ${Math.round(s.seconds / 60)} min, ${s.power} W average, load ${s.load}`;
}

const README = `# Training log

Written by Derny, one commit per ride.

- \`rides/\` holds every ride with its second-by-second data
- \`workouts.json\` holds my own workouts
- \`body.json\` holds weight, resting heart rate, HRV and sleep
- \`plan.json\` holds my training plan
- \`activities.json\` holds swims, runs, strength and rides outside
- \`profile.json\` holds FTP and the other numbers training is based on

Keep this repository private: it contains health data.
`;

export class GitHubSync {
  private branch = 'main';

  constructor(
    private readonly config: RepoConfig,
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
  ) {}

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    let res: Response;
    try {
      res = await this.fetchFn(`${API}/repos/${this.config.repo}${path}`, {
        ...init,
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
    } catch {
      throw new SyncError("Couldn't reach GitHub. It will try again when you're online.");
    }
    if (res.status === 401) throw new SyncError('GitHub did not accept the token. It may have expired; create a new one.');
    if (res.status === 403) throw new SyncError('The token may not write to this repository. It needs “Contents: read and write”.');
    return res;
  }

  /** Makes sure the repository exists, is private and can be written to. */
  async check(): Promise<void> {
    if (!/^[\w.-]+\/[\w.-]+$/.test(this.config.repo)) throw new SyncError('Write the repository as owner/name, for example yourname/training-log.');
    const res = await this.call('');
    if (res.status === 404) throw new SyncError("GitHub can't find this repository, or the token has no access to it.");
    if (!res.ok) throw new SyncError(`GitHub answered with an error (${res.status}).`);
    const info = (await res.json()) as { private: boolean; default_branch: string; permissions?: { push?: boolean } };
    if (!info.private) throw new SyncError('This repository is public. Rides contain health data, so use a private one.');
    if (info.permissions && !info.permissions.push) throw new SyncError('The token may not write to this repository. It needs “Contents: read and write”.');
    this.branch = info.default_branch;
  }

  private async tree(): Promise<Map<string, string>> {
    const res = await this.call(`/git/trees/${encodeURIComponent(this.branch)}?recursive=1`);
    if (res.status === 404 || res.status === 409) return new Map(); // still empty
    if (!res.ok) throw new SyncError(`GitHub answered with an error (${res.status}).`);
    const { tree } = (await res.json()) as { tree: { path: string; type: string; sha: string }[] };
    return new Map(tree.filter((t) => t.type === 'blob').map((t) => [t.path, t.sha]));
  }

  private async read<T>(sha: string): Promise<T> {
    const res = await this.call(`/git/blobs/${sha}`);
    if (!res.ok) throw new SyncError(`GitHub answered with an error (${res.status}).`);
    const { content } = (await res.json()) as { content: string };
    return JSON.parse(fromBase64(content)) as T;
  }

  /** Writes one file as one commit. Returns the new blob sha. */
  private async write(path: string, content: string, message: string, sha?: string): Promise<string> {
    const res = await this.call(`/contents/${path.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'PUT',
      body: JSON.stringify({ message, content: toBase64(content), ...(sha ? { sha } : {}) }),
    });
    if (res.status === 409 || res.status === 422) throw new SyncError('The repository changed while syncing. It will try again.');
    if (!res.ok) throw new SyncError(`GitHub answered with an error (${res.status}).`);
    return ((await res.json()) as { content: { sha: string } }).content.sha;
  }

  async sync(local: LocalStore, memory: RemoteMemory | undefined): Promise<{ memory: RemoteMemory; result: SyncResult }> {
    await this.check();
    const mem: RemoteMemory = memory?.repo === this.config.repo ? structuredClone(memory) : { repo: this.config.repo, shas: {}, rides: {} };
    const result: SyncResult = { sent: 0, received: 0 };
    const tree = await this.tree();

    if (!tree.has('README.md')) await this.write('README.md', README, 'Start training log');

    // Rides: fetch what changed there, then send what is newer here.
    for (const [path, sha] of tree) {
      const id = rideIdFrom(path);
      if (!id || mem.shas[path] === sha) continue;
      const file = await this.read<RideFile>(sha);
      mem.shas[path] = sha;
      mem.rides[id] = file.ride.updatedAt;
      const mine = local.all().rides.find((r) => r.id === id);
      if (!mine || file.ride.updatedAt > mine.updatedAt) {
        await local.putRide(file.ride, file.data);
        result.received++;
      }
    }
    for (const ride of [...local.all().rides].sort((a, b) => a.startedAt - b.startedAt)) {
      if (ride.demo) continue;
      const path = ridePath(ride);
      const there = tree.has(path) ? mem.rides[ride.id] : undefined;
      if (there !== undefined && there >= ride.updatedAt) continue;
      if (ride.deleted && there === undefined) continue; // never was there
      const file: RideFile = { version: 1, ride, data: ride.deleted ? null : ((await local.data(ride.id)) ?? null) };
      mem.shas[path] = await this.write(path, `${JSON.stringify(file)}\n`, commitMessage(ride), tree.get(path));
      mem.rides[ride.id] = ride.updatedAt;
      result.sent++;
    }

    const all = local.all();
    await this.syncList('workouts.json', 'workouts', all.workouts, (w) => w.id, local.putWorkout, 'Update workouts', tree, mem, result);
    await this.syncList('body.json', 'days', all.body, (b) => b.date, local.putBody, 'Update body numbers', tree, mem, result);
    await this.syncList('activities.json', 'activities', all.activities, (a) => a.id, local.putActivity, 'Update other trainings', tree, mem, result);
    await this.syncList('plan.json', 'plan', all.plan ? [all.plan] : [], () => 'plan', local.putPlan, 'Update training plan', tree, mem, result);
    await this.syncList('profile.json', 'profile', all.profile.updatedAt ? [all.profile] : [], () => 'profile', local.putProfile, 'Update profile', tree, mem, result);
    return { memory: mem, result };
  }

  /** Merges a list file: for every key the newest version wins, on both sides. */
  private async syncList<T extends { updatedAt: number }>(
    path: string,
    field: string,
    mine: T[],
    key: (x: T) => string,
    put: (x: T) => Promise<void>,
    message: string,
    tree: Map<string, string>,
    mem: RemoteMemory,
    result: SyncResult,
  ) {
    const sha = tree.get(path);
    const theirs = sha ? ((await this.read<Record<string, T[]>>(sha))[field] ?? []) : [];
    const merged = new Map(theirs.map((x) => [key(x), x]));
    let changed = false;
    for (const x of mine) {
      const other = merged.get(key(x));
      if (!other || x.updatedAt > other.updatedAt) {
        merged.set(key(x), x);
        changed = true;
      }
    }
    for (const x of theirs) {
      const own = mine.find((m) => key(m) === key(x));
      if (!own || x.updatedAt > own.updatedAt) {
        await put(x);
        result.received++;
      }
    }
    if (sha) mem.shas[path] = sha;
    if (!changed) return;
    const list = [...merged.values()].sort((a, b) => (key(a) < key(b) ? -1 : 1));
    mem.shas[path] = await this.write(path, `${JSON.stringify({ version: 1, [field]: list }, null, 2)}\n`, message, sha);
    result.sent++;
  }
}

/** Opens GitHub's token page with the right settings filled in. */
export function tokenUrl(owner: string): string {
  const q = new URLSearchParams({
    name: 'Derny training log',
    description: 'Lets the Derny app save rides to my private training log repository.',
    expires_in: '365',
    contents: 'write',
    ...(owner ? { target_name: owner } : {}),
  });
  return `https://github.com/settings/personal-access-tokens/new?${q}`;
}

export const newRepoUrl = () =>
  `https://github.com/new?${new URLSearchParams({ name: 'training-log', visibility: 'private', description: 'My rides and health metrics, saved by Derny' })}`;

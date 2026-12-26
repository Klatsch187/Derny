import { useRef, useState } from 'preact/hooks';
import { STRAVA_CONNECTION } from '../../lib/features';
import { saveFile } from '../../lib/files/save';
import { host } from '../../lib/host';
import { dayKey } from '../../lib/metrics/form';
import { POWER_ZONES } from '../../lib/metrics/zones';
import { APK, newVersion, phoneBrowser, REPO, VERSION } from '../../lib/release';
import { usualCadence } from '../../lib/ride/cadence';
import { ownCadence } from '../../lib/ride/session';
import { deleteRide, makeBackup, prefs, profile, readBackup, realRides, rides, savePrefs, saveProfile } from '../../lib/store/state';
import { newRepoUrl, tokenUrl } from '../../lib/sync/github';
import { config, connectRepo, disconnectRepo, lastSync, syncError, syncing, syncNow } from '../../lib/sync/auto';
import { NumberField } from '../components/NumbersSheet';
import { count, day, time } from '../format';
import { toast } from '../toast';
import { StravaSettings } from './StravaSettings';
import { rangeText } from './WorkoutDetail';

export function Settings() {
  const p = profile.value;
  const num = (k: 'ftp' | 'weight' | 'maxHr' | 'restingHr') => (v: number | undefined) => {
    if (v !== undefined && v !== profile.value[k]) void saveProfile({ [k]: v, set: true });
  };
  return (
    <div class="stack settings">
      <h1>Settings</h1>
      <section>
        <h2>Your numbers</h2>
        <div class="grid-fields">
          <NumberField key={`f${p.ftp}`} label="FTP" unit="W" value={p.ftp} min={50} max={600} onChange={num('ftp')} />
          <NumberField key={`w${p.weight}`} label="Weight" unit="kg" value={p.weight} min={30} max={200} step={0.1} onChange={num('weight')} />
          <NumberField label="Maximum heart rate" unit="bpm" value={p.maxHr} min={120} max={230} onChange={num('maxHr')} />
          <NumberField key={`r${p.restingHr}`} label="Resting heart rate" unit="bpm" value={p.restingHr} min={30} max={110} onChange={num('restingHr')} />
          <NumberField label="Comfortable cadence" unit="rpm" value={p.cadence} min={60} max={110} placeholder={String(ownCadence())} onChange={(v) => v !== profile.value.cadence && void saveProfile({ cadence: v })} />
        </div>
        {p.cadence === undefined && <p class="small soft">{usualCadence(realRides.value) ? `Your rides say ${ownCadence()} rpm is your cadence. Fill it in only if you want something else.` : `Derny starts with ${ownCadence()} rpm and learns your cadence from your rides.`}</p>}
        <Switch on={p.learn !== false} set={(learn) => void saveProfile({ learn })} title="Learn from my rides" text="After a ride, move my FTP by 3% up or 4% down at most and my next hard sessions by a step, if my heart rate and effort say so" />
        <ul class="zone-list">
          {POWER_ZONES.map((z) => (
            <li key={z.n}>
              <i style={{ background: `var(--z${z.n})` }} />
              <b>{z.name}</b>
              <span class="soft tnum">{rangeText(z.n, p.ftp)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>While riding</h2>
        <Toggle k="sound" title="Beeps" text="Count down the last three seconds of every step" />
        <Toggle k="voice" title="Spoken steps" text="Say what comes next, like “3 minutes at 240 watts”" />
        <Toggle k="autoPause" title="Pause when I stop pedalling" text="And carry on, easing back in, when I start again" />
        <Toggle k="cadenceLight" title="Show my cadence as light" text="The colour goes dark when I pedal too slowly, and white when I pedal too fast" />
      </section>

      {STRAVA_CONNECTION && (
        <section>
          <h2>Strava</h2>
          <StravaSettings />
        </section>
      )}

      <section>
        <h2>Training log on GitHub</h2>
        <GitHub />
      </section>

      <section>
        <h2>Backup file</h2>
        <BackupFile />
      </section>

      <DemoRides />

      <section>
        <h2>{host.app ? 'About' : 'Android app'}</h2>
        <AppInfo />
      </section>
    </div>
  );
}

const Toggle = ({ k, title, text }: { k: 'sound' | 'voice' | 'autoPause' | 'cadenceLight'; title: string; text: string }) => <Switch on={prefs.value[k]} set={(v) => void savePrefs({ [k]: v })} title={title} text={text} />;

function Switch({ on, set, title, text }: { on: boolean; set(v: boolean): void; title: string; text: string }) {
  return (
    <button class="switch" role="switch" aria-checked={on} onClick={() => set(!on)}>
      <span>
        <b>{title}</b>
        <small class="small soft">{text}</small>
      </span>
      <i />
    </button>
  );
}

function GitHub() {
  const c = config.value;
  const [repo, setRepo] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (c) {
    return (
      <div class="rows-gap">
        <p>
          Every ride becomes a commit in{' '}
          <a href={`https://github.com/${c.repo}`} target="_blank" rel="noreferrer">
            {c.repo}
          </a>
          . Workouts and body numbers are kept there too, so your other devices can pick them up.
        </p>
        <p class="soft" role="status">
          {syncing.value ? 'Saving now' : syncError.value ? syncError.value : lastSync.value ? `Last saved ${day(lastSync.value)} at ${time(lastSync.value)}` : 'Not saved yet'}
        </p>
        <div class="actions">
          <button class="btn" disabled={syncing.value} onClick={() => void syncNow()}>
            Save now
          </button>
          <button class="btn btn-line" onClick={() => void disconnectRepo().then(() => toast('Disconnected. Nothing was deleted on GitHub.'))}>
            Disconnect
          </button>
        </div>
      </div>
    );
  }
  const owner = repo.includes('/') ? repo.split('/')[0]!.trim() : '';
  return (
    <form
      class="rows-gap"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setProblem(null);
        try {
          await connectRepo({ repo: repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, ''), token: token.trim() });
          toast('Connected. Your rides are being saved.');
        } catch (err) {
          setProblem((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>Keep a copy of every ride in a private GitHub repository, one commit per ride. It also carries your data between phone and laptop.</p>
      <ol class="howto">
        <li>
          <a href={newRepoUrl()} target="_blank" rel="noreferrer">
            Create a private repository
          </a>{' '}
          for the log.
        </li>
        <li>
          <a href={tokenUrl(owner)} target="_blank" rel="noreferrer">
            Create a token
          </a>{' '}
          that may only read and write the contents of that repository.
        </li>
        <li>Enter both here. The token stays on this device.</li>
      </ol>
      <div class="grid-fields">
        <label class="field">
          <span>Repository</span>
          <input class="input" value={repo} placeholder="owner/name" autocapitalize="off" autocomplete="off" spellcheck={false} onInput={(e) => setRepo(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span>Token</span>
          <input class="input" type="password" value={token} autocomplete="off" onInput={(e) => setToken(e.currentTarget.value)} />
        </label>
      </div>
      {problem && (
        <p class="notice" role="alert">
          {problem}
        </p>
      )}
      <div>
        <button class="btn btn-main" disabled={busy || !repo.trim() || !token.trim()}>
          {busy ? 'Checking' : 'Connect'}
        </button>
      </div>
    </form>
  );
}

function BackupFile() {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div class="rows-gap">
      <p>Everything in one file: rides, workouts, body numbers and settings.</p>
      <div class="actions">
        <button class="btn" onClick={async () => saveFile(`derny-${dayKey(new Date())}.json`, JSON.stringify(await makeBackup()), 'application/json')}>
          Save backup
        </button>
        <button class="btn btn-line" onClick={() => input.current!.click()}>
          Restore from file
        </button>
        <input
          ref={input}
          type="file"
          accept={host.fileTypes('.json,application/json')}
          hidden
          onChange={async (e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (!f) return;
            try {
              const r = await readBackup(await f.text());
              const parts = [count(r.rides, 'ride'), count(r.workouts, 'workout'), `${count(r.days, 'day')} of body numbers`, ...(r.others ? [count(r.others, 'other session')] : []), ...(r.plan ? ['your training plan'] : [])];
              setMessage(r.rides + r.workouts + r.days + r.others || r.plan ? `Added ${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}.` : 'Everything in this file is already here.');
            } catch (err) {
              setMessage((err as Error).message);
            }
          }}
        />
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  );
}

function AppInfo() {
  if (host.app) {
    return (
      <div class="rows-gap">
        {newVersion.value && (
          <div>
            <a class="btn btn-main" href={APK} target="_blank" rel="noreferrer">
              Download Derny {newVersion.value}
            </a>
          </div>
        )}
        <p>
          This is Derny {VERSION}. See{' '}
          <a href={`${REPO}/releases`} target="_blank" rel="noreferrer">
            what's new
          </a>{' '}
          or{' '}
          <a href={REPO} target="_blank" rel="noreferrer">
            the source code
          </a>
          .{!newVersion.value && ' The app tells you when there is a new version.'}
        </p>
      </div>
    );
  }
  return (
    <div class="rows-gap">
      <p>On an Android phone Derny also runs as an app. It finds your KICKR by itself, keeps riding while you use other apps, and can shrink to a small window on top of them.</p>
      {phoneBrowser() ? (
        <div>
          <a class="btn" href={APK}>
            Download for Android
          </a>
        </div>
      ) : (
        <div class="app-qr">
          <img src="./app-qr.svg" width="148" height="148" alt="" />
          <p>
            Scan this with the phone's camera, or <a href={APK}>download the file</a> and send it to the phone.
          </p>
        </div>
      )}
      <p class="soft">Rides you did here stay here. To take them along, save a backup file and restore it in the app, or connect both to the training log on GitHub.</p>
    </div>
  );
}

function DemoRides() {
  const list = rides.value.filter((r) => r.demo);
  if (!list.length) return null;
  return (
    <section>
      <h2>Demo rides</h2>
      <div class="rows-gap">
        <p>You have {count(list.length, 'ride')} from the demo trainer. They don't count towards your fitness.</p>
        <div>
          <button class="btn btn-line" onClick={() => void Promise.all(list.map((r) => deleteRide(r.id))).then(() => toast('Demo rides deleted'))}>
            Delete demo rides
          </button>
        </div>
      </div>
    </section>
  );
}

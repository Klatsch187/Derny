import { useState } from 'preact/hooks';
import { host } from '../../lib/host';
import { NEW_APP } from '../../lib/strava/api';
import { connected, connectStrava, disconnectStrava, LEAST_MINUTES, link, may, problem, setLink, signingIn } from '../../lib/strava/link';
import { toast } from '../toast';

/** The part of the address Strava compares when it sends the rider back. */
const domain = () => new URL(host.comeBack()).hostname;

export function StravaSettings() {
  const l = link.value;
  if (signingIn.value) return <p role="status">Connecting to Strava</p>;
  if (l && connected.value) {
    return (
      <div class="rows-gap">
        {problem.value && (
          <p class="notice" role="alert">
            {problem.value}
          </p>
        )}
        <div>
          <Switch on={l.send} off={!may('write')} title="Send my rides" text={may('write') ? `Every ride of ${LEAST_MINUTES} minutes or more goes to Strava when you save it` : 'You left this out when you connected. Connect again to allow it'} set={(send) => void setLink({ send })} />
          <Switch on={l.look} off={!may('read')} title="Show what I did on Strava" text={may('read') ? 'Runs, swims and rides of the last seven days, for ticking off your plan' : 'You left this out when you connected. Connect again to allow it'} set={(look) => void setLink({ look })} />
        </div>
        <div class="actions">
          <button class="btn btn-line" onClick={() => void disconnectStrava().then(() => toast('Disconnected. Your rides stay on Strava.'))}>
            Disconnect
          </button>
        </div>
      </div>
    );
  }
  return <Connect />;
}

function Connect() {
  const l = link.value;
  const [id, setId] = useState(l?.app.id ?? '');
  const [secret, setSecret] = useState(l?.app.secret ?? '');
  const ready = /^\d+$/.test(id.trim()) && secret.trim().length >= 20;
  return (
    <form
      class="rows-gap"
      onSubmit={(e) => {
        e.preventDefault();
        void connectStrava({ id: id.trim(), secret: secret.trim() });
      }}
    >
      <p>Your rides go to Strava by themselves, and runs, swims and rides you recorded there can tick off your plan.</p>
      <p>
        For this you need keys from Strava, and since June 2026 it gives them only to subscribers. Without a subscription you can still put single rides there for free: open a ride and press “Send to Strava”.
      </p>
      <ol class="howto">
        <li>
          <a href={NEW_APP} target="_blank" rel="noreferrer">
            Create an API app
          </a>{' '}
          on Strava. As “Authorization Callback Domain” enter <Copy text={domain()} />
          <br />
          The rest is up to you.
        </li>
        <li>Copy its Client ID and Client Secret into these fields, on the device you ride with. They stay there.</li>
        <li>Press the button and allow what Derny asks for.</li>
      </ol>
      <div class="grid-fields">
        <label class="field">
          <span>Client ID</span>
          <input class="input" inputMode="numeric" value={id} autocomplete="off" onInput={(e) => setId(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span>Client Secret</span>
          <input class="input" type="password" value={secret} autocomplete="off" onInput={(e) => setSecret(e.currentTarget.value)} />
        </label>
      </div>
      {problem.value && (
        <p class="notice" role="alert">
          {problem.value}
        </p>
      )}
      <div>
        <button class="btn btn-main" disabled={!ready}>
          Connect with Strava
        </button>
      </div>
    </form>
  );
}

function Copy({ text }: { text: string }) {
  return (
    <button
      type="button"
      class="copy"
      aria-label={`Copy ${text}`}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => toast('Copied'),
          () => {},
        )
      }
    >
      {text}
    </button>
  );
}

function Switch({ on, off, title, text, set }: { on: boolean; off: boolean; title: string; text: string; set(on: boolean): void }) {
  return (
    <button class="switch" role="switch" aria-checked={on && !off} disabled={off} onClick={() => set(!on)}>
      <span>
        <b>{title}</b>
        <small class="small soft">{text}</small>
      </span>
      <i />
    </button>
  );
}

import { useState } from 'preact/hooks';
import { STRAVA_CONNECTION } from '../../lib/features';
import { encodeFit } from '../../lib/files/fit';
import { saveFile } from '../../lib/files/save';
import type { Ride, RideData } from '../../lib/ride/types';
import { activityUrl, UPLOAD_PAGE } from '../../lib/strava/api';
import { connected, may, sending, sendRide, sentState } from '../../lib/strava/link';
import { date } from '../format';
import { href } from '../router';
import { toast } from '../toast';
import { Sheet } from './Sheet';

/** Sends a ride to Strava, or shows how to do it by hand when Strava isn't connected. */
export function SendToStrava({ ride, data, file }: { ride: Ride; data: RideData; file: string }) {
  const [byHand, setByHand] = useState(false);
  const s = sentState(ride.id);
  if (s?.at) {
    return s.activity ? (
      <a class="btn" href={activityUrl(s.activity)} target="_blank" rel="noreferrer">
        View on Strava
      </a>
    ) : null;
  }
  const direct = STRAVA_CONNECTION && connected.value && may('write');
  const busy = sending.value === ride.id;
  return (
    <>
      <button
        class="btn"
        disabled={busy}
        onClick={() => {
          if (!direct) return setByHand(true);
          void sendRide(ride.id).then(() => sentState(ride.id)?.at && toast('The ride is on Strava'));
        }}
      >
        {busy ? 'Sending to Strava' : 'Send to Strava'}
      </button>
      {byHand && (
        <Sheet title="Put this ride on Strava" onClose={() => setByHand(false)}>
          <ol class="howto">
            <li>
              Save the file of the ride.
              <br />
              <button class="btn btn-small" onClick={() => saveFile(`${file}.fit`, encodeFit(ride, data), 'application/vnd.ant.fit')}>
                Save .fit
              </button>
            </li>
            <li>
              Open{' '}
              <a href={UPLOAD_PAGE} target="_blank" rel="noreferrer">
                {UPLOAD_PAGE.replace('https://www.', '')}
              </a>{' '}
              in the browser, sign in and choose the file.{matchMedia('(pointer: coarse)').matches && ' If the page doesn’t let you on the phone, switch the browser to the desktop site.'}
            </li>
          </ol>
          {STRAVA_CONNECTION && (
            <p class="small soft">
              With a Strava subscription Derny can do this by itself.{' '}
              <a href={href('/settings')} onClick={() => setByHand(false)}>
                Connect Strava
              </a>
            </p>
          )}
        </Sheet>
      )}
    </>
  );
}

/** Where a ride stands with Strava, if there is anything to say. */
export function StravaState({ id }: { id: string }) {
  const s = sentState(id);
  if (!s || (sending.value !== id && !s.at && !s.waiting && !s.error)) return null;
  return (
    <p class="soft" role="status">
      {sending.value === id ? (
        'On its way to Strava.'
      ) : s.at ? (
        <>
          On Strava since {date(s.at)}.{' '}
          {s.activity && (
            <a href={activityUrl(s.activity)} target="_blank" rel="noreferrer">
              View on Strava
            </a>
          )}
        </>
      ) : (
        `Not on Strava yet. ${s.error ?? 'It goes there when you are online.'}`
      )}
    </p>
  );
}

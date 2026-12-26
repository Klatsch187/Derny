import { useEffect, useState } from 'preact/hooks';
import { activityUrl, type Done } from '../../lib/strava/api';
import { lookAround, news, sessionFor, settle } from '../../lib/strava/link';
import { day, hours, weekday } from '../format';
import { LogSheet } from '../screens/plan/Sheets';
import { SPORT_NAME } from './SessionRow';

/** What the rider did on Strava in the last days, offered for ticking off. */
export function FromStrava() {
  const [counting, setCounting] = useState<Done | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => void lookAround(), []);
  const list = news.value;
  if (!list.length && !counting) return null;
  const session = counting && sessionFor(counting);
  return (
    <section class="strava">
      <h2>On Strava, not in Derny yet</h2>
      <ul>
        {(all ? list : list.slice(0, 3)).map((d) => {
          const s = sessionFor(d);
          return (
            <li key={d.id}>
              <p>
                <b>
                  {d.sport === 'bike' ? 'Ride' : SPORT_NAME[d.sport]}, {hours(d.minutes * 60)}
                </b>{' '}
                on {day(d.date)}
                {s && (
                  <span class="soft">
                    , probably {weekday(s.date)}’s “{s.name}”
                  </span>
                )}
                .{' '}
                <a class="whole" href={activityUrl(d.id)} target="_blank" rel="noreferrer">
                  View on Strava
                </a>
              </p>
              <div class="actions">
                <button class="btn btn-small" onClick={() => setCounting(d)}>
                  Count it
                </button>
                <button class="link small" onClick={() => void settle(d.id)}>
                  Leave it out
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {!all && list.length > 3 && (
        <button class="link small" onClick={() => setAll(true)}>
          Show {list.length - 3} more
        </button>
      )}
      {counting && (
        <LogSheet
          {...(session ? { session } : {})}
          from={counting}
          onSaved={() => void settle(counting.id)}
          onClose={() => setCounting(null)}
        />
      )}
    </section>
  );
}

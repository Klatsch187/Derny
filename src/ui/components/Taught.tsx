import { better, changeBy, ENOUGH, fitness, lessonOf, undoChange } from '../../lib/fitness/now';
import type { Lesson } from '../../lib/fitness/learn';
import { adjustmentOf, findSession, rateRide, statusOf, wentOf } from '../../lib/plan/live';
import type { Session } from '../../lib/plan/types';
import type { Ride } from '../../lib/ride/types';
import { plan, PLANNED, profile, realRides, saveProfile } from '../../lib/store/state';
import { count, day } from '../format';
import { href } from '../router';
import { toast } from '../toast';
import { EffortPicker } from './Effort';

const about = (n: number, high: string, low: string) => (n > 0 ? high : low);

/** What a ride says about the rider, in sentences. */
export function saying(l: Lesson): string[] {
  const out: string[] = [];
  if (l.because.break && l.because.break < -0.01) out.push('After the break some fitness is gone.');
  if (l.heart !== undefined) {
    const n = Math.round(Math.abs(l.heart));
    out.push(n < 2 ? 'Your heart rate was what Derny expected for these watts.' : `Your heart beat ${count(n, 'time')} a minute ${about(l.heart, 'faster', 'slower')} than Derny expected for these watts.`);
  }
  if (l.felt !== undefined) out.push(Math.abs(l.felt) < 1 ? 'It felt as hard as it should.' : `It felt ${about(l.felt, 'harder', 'easier')} than it should have.`);
  if (l.tired) out.push('A slow heart with heavy legs is a sign of tiredness, not of fitness, so it doesn’t count.');
  if ((l.because.best ?? 0) > 0.003) out.push('You held more power than your FTP promised.');
  return out;
}

const KIND: Record<string, string> = { tempo: 'tempo', sweetspot: 'sweet spot', threshold: 'threshold', vo2: 'VO2 max', micro: '30/15', overunder: 'over-under', race: 'race pace' };

/** What the ride has done to the plan, or null if everything stays. */
function planned(s: Session | null): string | null {
  const p = plan.value;
  if (!p || !s?.rung) return null;
  const family = s.rung.split(':')[0]!;
  const next = p.sessions.find((x) => x.date > s.date && x.rung?.startsWith(`${family}:`) && statusOf(x) === 'open');
  const why = next && adjustmentOf(p, next);
  if (!why || why.after.id !== s.id) return null;
  const outcome = wentOf(s)?.outcome;
  const name = KIND[family];
  return `Your next ${name} session, on ${day(next.date)}, ${outcome === 'easy' ? 'skips a step' : outcome === 'hard' ? 'doesn’t get longer yet' : 'is a step easier'}.`;
}

const DAY = 86_400_000;

/** Right after a ride: how hard it was, what Derny makes of it, and what changes because of it. */
export function Taught({ ride }: { ride: Ride }) {
  if (ride.demo) return null;
  const p = profile.value;
  const newest = realRides.value[0]?.id === ride.id;
  const lesson = lessonOf(ride.id);
  const change = changeBy(ride.id);
  const s = ride.workoutId?.startsWith(PLANNED) ? findSession(ride.workoutId.slice(PLANNED.length)) : null;
  const next = newest ? planned(s) : null;
  const fresh = newest && Date.now() - ride.startedAt < 3 * DAY;
  if (!ride.effort && fresh && ride.summary.seconds >= ENOUGH) {
    return (
      <div class="notice taught">
        <h2>How hard was it?</h2>
        <EffortPicker value={undefined} onPick={(n) => void rateRide(ride.id, n)} hint={`10 is everything you had. Your answer helps Derny to find your FTP${plan.value ? ' and to plan what comes next' : ''}.`} />
      </div>
    );
  }
  if (!lesson || ride.test) return null;
  const words = saying(lesson);
  const top = ride.summary.evidence?.top ?? 0;
  const higher = newest && top === p.maxHr && top > ride.maxHr;
  if (!words.length && !change && !higher) return null;
  const idea = newest && p.learn === false ? better.value : null;
  return (
    <div class="notice taught">
      <h2>What this ride tells</h2>
      <p>
        {words.join(' ')}
        {higher && ` Your heart reached ${top} bpm, a new maximum, and your heart rate zones go up to there now.`}
      </p>
      <p>
        {change ? (
          <>
            <b>
              Your FTP went from {change.from} to {change.ftp} W.
            </b>{' '}
          </>
        ) : idea ? (
          `Derny would put your FTP at ${idea} W. `
        ) : newest && !p.set ? (
          ''
        ) : newest ? (
          `Your FTP stays at ${p.ftp} W. `
        ) : (
          ''
        )}
        {next && `${next} `}
        <a href={href('/fitness')}>Your fitness</a>
      </p>
      {newest && change && p.ftp === change.ftp && (
        <button class="btn btn-small btn-line" onClick={() => void undoChange(ride.id).then(() => toast(`FTP is back at ${change.from} W`))}>
          Keep {change.from} W
        </button>
      )}
      {idea && (
        <button class="btn btn-small btn-line" onClick={() => void saveProfile({ ftp: idea }, { by: 'rides' }).then(() => toast(`FTP is now ${idea} W`))}>
          Use {idea} W
        </button>
      )}
    </div>
  );
}

/** Rides that count for the estimate, for a sentence. */
export const basis = () => {
  const f = fitness.value;
  return [f.tests && count(f.tests, 'test'), f.beats && `the heart rate of ${count(f.beats, 'ride')}`, f.ratings && `how hard ${count(f.ratings, 'ride')} felt`].filter(Boolean) as string[];
};

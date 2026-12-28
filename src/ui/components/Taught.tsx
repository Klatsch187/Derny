import type { Lesson } from '../../lib/fitness/learn';
import { better, changeBy, ENOUGH, lessonOf, undoChange } from '../../lib/fitness/now';
import { adjustmentOf, findSession, rateRide, statusOf, wentOf } from '../../lib/plan/live';
import type { Session } from '../../lib/plan/types';
import type { Ride } from '../../lib/ride/types';
import { plan, PLANNED, profile, realRides, saveProfile } from '../../lib/store/state';
import { day, signed } from '../format';
import { toast } from '../toast';
import { EffortPicker } from './Effort';
import { Facts } from './Facts';

/** What the numbers alone don't say. */
const remarks = (l: Lesson): string[] =>
  [l.because.break && l.because.break < -0.01 && 'Less after the break', l.tired && 'Slow heart, heavy legs: tired, so it doesn’t count', (l.because.best ?? 0) > 0.003 && 'More power than your FTP promised'].filter((x): x is string => !!x);

const KIND: Record<string, string> = { tempo: 'tempo', sweetspot: 'sweet spot', threshold: 'threshold', vo2: 'VO2 max', micro: '30/15s', overunder: 'over-unders', race: 'race pace' };

/** What the ride has done to the plan, or null if everything stays. */
function planned(s: Session | null): string | null {
  const p = plan.value;
  if (!p || !s?.rung) return null;
  const family = s.rung.split(':')[0]!;
  const next = p.sessions.find((x) => x.date > s.date && x.rung?.startsWith(`${family}:`) && statusOf(x) === 'open');
  const why = next && adjustmentOf(p, next);
  if (!why || why.after.id !== s.id) return null;
  const outcome = wentOf(s)?.outcome;
  return `Next ${KIND[family]}, ${day(next.date)}: ${outcome === 'easy' ? 'one step skipped' : outcome === 'hard' ? 'same step again' : 'one step easier'}`;
}

const DAY = 86_400_000;
const isNewest = (r: Ride) => realRides.value[0]?.id === r.id;

/** Whether it is time to ask how hard the ride was. */
export const asksFor = (r: Ride) => !r.demo && !r.effort && isNewest(r) && Date.now() - r.startedAt < 3 * DAY && r.summary.seconds >= ENOUGH;

/** The way back to the FTP from before the ride, as long as nothing newer has moved it. */
export function Keep({ ride }: { ride: Ride }) {
  const change = changeBy(ride.id);
  if (!change?.from || !isNewest(ride) || profile.value.ftp !== change.ftp) return null;
  return (
    <button class="btn btn-small btn-line" onClick={() => void undoChange(ride.id).then(() => toast(`FTP is back at ${change.from} W`))}>
      Keep {change.from} W
    </button>
  );
}

/** Right after a ride: how hard it was, how it compares with what was expected, and what changes because of it. */
export function Taught({ ride }: { ride: Ride }) {
  if (ride.demo) return null;
  if (asksFor(ride)) {
    return (
      <div class="notice taught">
        <h2>How hard was it?</h2>
        <EffortPicker value={undefined} onPick={(n) => void rateRide(ride.id, n)} />
      </div>
    );
  }
  const lesson = lessonOf(ride.id);
  if (!lesson || ride.test) return null;
  const p = profile.value;
  const newest = isNewest(ride);
  const change = changeBy(ride.id);
  const next = newest ? planned(ride.workoutId?.startsWith(PLANNED) ? findSession(ride.workoutId.slice(PLANNED.length)) : null) : null;
  const top = ride.summary.evidence?.top ?? 0;
  const higher = newest && top === p.maxHr && top > ride.maxHr;
  const idea = newest && p.learn === false ? better.value : null;
  if (lesson.heart === undefined && lesson.felt === undefined && !change && !higher) return null;
  return (
    <div class="notice taught">
      <Facts
        list={[
          change?.from ? [`${change.ftp} W`, `FTP, was ${change.from}`] : [newest && p.set && `${p.ftp} W`, 'FTP'],
          [lesson.heart !== undefined && signed(Math.round(lesson.heart)), 'bpm vs. usual'],
          [lesson.felt !== undefined && signed(Math.round(lesson.felt)), 'effort vs. usual'],
          [higher && top, 'bpm, new maximum'],
        ]}
      />
      {[...remarks(lesson), next].map((x) => x && <p key={x}>{x}</p>)}
      <Keep ride={ride} />
      {idea && (
        <button class="btn btn-small btn-line" onClick={() => void saveProfile({ ftp: idea }, { by: 'rides' }).then(() => toast(`FTP is now ${idea} W`))}>
          Use {idea} W
        </button>
      )}
    </div>
  );
}

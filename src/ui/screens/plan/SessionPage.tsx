import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { dayKey } from '../../../lib/metrics/form';
import { powerZoneRange, POWER_ZONES } from '../../../lib/metrics/zones';
import { spell } from '../../../lib/plan/advise';
import { goalOf } from '../../../lib/plan/goals';
import { adjustmentOf, easeSession, easier, findSession, legsNote, linkRide, looseRides, moveSession, restoreSession, resultOf, skipSession, statusOf, undoResult } from '../../../lib/plan/live';
import { todayKey } from '../../../lib/today';
import { sessionShape } from '../../../lib/plan/shape';
import type { Session } from '../../../lib/plan/types';
import { plan, plannedWorkout, profile } from '../../../lib/store/state';
import { tryParse } from '../../../lib/workout/parse';
import { planStats } from '../../../lib/workout/plan';
import { EFFORT } from '../../components/Effort';
import { Name } from '../../components/Name';
import { Profile } from '../../components/Profile';
import { Velodrome } from '../../components/Velodrome';
import { ZoneBars } from '../../components/ZoneBars';
import { day, longDay, minutes } from '../../format';
import { useSize } from '../../hooks';
import { IconCheck, IconSport } from '../../icons';
import { go, href } from '../../router';
import { toast } from '../../toast';
import { startWorkout } from '../Home';
import { rangeText, Steps } from '../WorkoutDetail';
import { LogSheet, MoveSheet } from './Sheets';

export function SessionPage({ id }: { id: string }) {
  const s = findSession(id);
  if (!s) {
    return (
      <div class="stack">
        <h1>This session is no longer in your plan</h1>
        <p>
          <a href={href('/plan')}>Back to the plan</a>
        </p>
      </div>
    );
  }
  return <Page s={s} />;
}

function Page({ s }: { s: Session }) {
  const today = todayKey();
  const { ftp } = profile.value;
  const [sheet, setSheet] = useState<'log' | 'move' | 'change' | null>(null);
  const [ref, { width }] = useSize<HTMLDivElement>();
  const segments = useMemo(() => sessionShape(s, goalOf(plan.value!.input)), [s]);
  const status = statusOf(s, today);
  const result = resultOf(s);
  const ride = s.sport === 'bike';
  const race = s.sport === 'race';
  const height = Math.min(430, Math.max(280, width * (width < 520 ? 0.76 : 0.52)));
  const loose = ride && !result ? looseRides(plan.value!, s)[0] : undefined;
  const gentle = status === 'open' && !race ? easier(s) : null;
  const zone = s.sport === 'strength' ? null : s.zone;
  const legs = legsNote(plan.value!, s);
  const moved = adjustmentOf(plan.value!, s);

  return (
    <div class="detail">
      <div class="detail-lap" ref={ref} style={{ height: `${height}px` }}>
        {width > 0 && (
          <Velodrome segments={segments} ftp={ride ? ftp : 200} width={width} height={height} band={Math.min(44, Math.max(28, width * 0.062))} margin={4} zone={zone} plain={!ride} flood>
            <div class="next-card next-card-plain">
              <div class="next-body">
                {!ride && (
                  <span class="session-sport">
                    <IconSport sport={s.sport} />
                  </span>
                )}
                <h1 class="next-name">
                  <Name>{s.name}</Name>
                </h1>
                <p class="next-meta">
                  <span>{s.date === today ? 'Today' : day(s.date)}</span>
                  {!race && <span>{spell(s.minutes)}</span>}
                  {!race && s.load > 0 && <span>load {s.load}</span>}
                </p>
                {result ? (
                  <p class="session-done">
                    <IconCheck size={20} /> Done
                  </p>
                ) : ride ? (
                  <button class="btn btn-ink next-go" onClick={() => startWorkout(plannedWorkout(s))}>
                    Ride this
                  </button>
                ) : (
                  (!race || s.date <= today) && (
                    <button class="btn btn-ink next-go" onClick={() => setSheet('log')}>
                      {race ? 'How it went' : 'I did this'}
                    </button>
                  )
                )}
              </div>
            </div>
          </Velodrome>
        )}
      </div>

      <div class="detail-side">
        {result && <Done s={s} result={result} onChange={() => setSheet('change')} />}
        {status === 'skipped' && <Note action="Put it back" run={() => void skipSession(s.id, false)}>You left this one out.</Note>}
        {status === 'missed' && (
          <Note action="Do it today" run={() => void moveSession(s.id, today).then(() => toast('Moved to today', { label: 'Undo', run: () => void moveSession(s.id, s.date) }))}>
            Missed on {day(s.date)}. One missed session costs nothing; no need to make up for it.
          </Note>
        )}
        {moved && status === 'open' && (
          <p class="notice">
            Derny has adjusted this one: the plan had {moved.was}, but {moved.outcome === 'missed' ? `you left out ${moved.after.name} on ${day(moved.after.date)}` : `${moved.after.name} on ${day(moved.after.date)} was ${moved.outcome === 'easy' ? 'easy for you' : 'too hard'}`}.
          </p>
        )}
        {s.full && status === 'open' && (
          <Note action="Bring it back" run={() => void restoreSession(s.id)}>
            Made easier. The plan had {s.full.name}, {spell(s.full.minutes)}.
          </Note>
        )}
        {loose && status !== 'done' && (
          <Note action="Count it" run={() => void linkRide(s.id, loose.id)}>
            You rode {loose.name} on {day(loose.startedAt)}, {minutes(loose.summary.seconds)}. Was that this session?
          </Note>
        )}
        <p>
          {s.why} {!race && s.effort > 0 && s.load > 0 && <span class="soft">It should feel {EFFORT[s.effort]}.</span>}
        </p>
        {legs && <p>{legs}</p>}
        {status !== 'done' && status !== 'skipped' && !race && (
          <div class="actions">
            <button class="btn" onClick={() => setSheet('move')}>
              Move
            </button>
            {gentle && (
              <button class="btn btn-line" onClick={() => void easeSession(s.id).then(() => toast('Made easier', { label: 'Undo', run: () => void restoreSession(s.id) }))}>
                Make it easier
              </button>
            )}
            {ride && (
              <button class="btn btn-line" onClick={() => setSheet('log')}>
                I rode outside
              </button>
            )}
            <button class="btn btn-line" onClick={() => void skipSession(s.id, true).then(() => toast('Left out', { label: 'Undo', run: () => void skipSession(s.id, false) }))}>
              Leave out
            </button>
          </div>
        )}
        {s.was && s.was !== s.date && <p class="small soft">Moved from {day(s.was)}.</p>}
      </div>

      {ride && s.text ? <RidePlan text={s.text} ftp={ftp} /> : <Todo s={s} ftp={ftp} />}

      <p class="detail-wide">
        <a href={href('/plan')}>Back to the week</a>
      </p>
      {sheet === 'log' && <LogSheet session={s} onClose={() => setSheet(null)} />}
      {sheet === 'change' && result?.activity && <LogSheet session={s} activity={result.activity} onClose={() => setSheet(null)} />}
      {sheet === 'move' && <MoveSheet session={s} onClose={() => setSheet(null)} />}
    </div>
  );
}

function Note({ children, action, run }: { children: ComponentChildren; action: string; run(): void }) {
  return (
    <div class="notice">
      <p>{children}</p>
      <button class="btn btn-small btn-line" onClick={run}>
        {action}
      </button>
    </div>
  );
}

function Done({ s, result, onChange }: { s: Session; result: NonNullable<ReturnType<typeof resultOf>>; onChange(): void }) {
  const { ride, activity } = result;
  const when = ride ? dayKey(new Date(ride.startedAt)) : activity!.date;
  return (
    <div class="notice">
      <p>
        <b>{spell(result.minutes)}</b>
        {s.sport !== 'race' && ` of ${spell(s.minutes)}`}
        {result.load > 0 && `, load ${result.load}`}, on {longDay(when)}.
      </p>
      <div class="actions">
        {ride ? (
          <button class="btn btn-small btn-line" onClick={() => go(`/history/${ride.id}`)}>
            See the ride
          </button>
        ) : (
          <button class="btn btn-small btn-line" onClick={onChange}>
            Change
          </button>
        )}
        {(activity || s.rideId) && (
          <button class="link small" onClick={() => void undoResult(s).then(() => toast('Open again'))}>
            Not done
          </button>
        )}
      </div>
    </div>
  );
}

function RidePlan({ text, ftp }: { text: string; ftp: number }) {
  const { program, segments } = useMemo(() => tryParse(text), [text]);
  const stats = useMemo(() => planStats(segments, ftp), [segments, ftp]);
  return (
    <>
      <section class="detail-wide">
        <h2>Profile</h2>
        <Profile segments={segments} ftp={ftp} />
      </section>
      <section>
        <h2>Step by step</h2>
        <Steps lines={program!.lines.flatMap((l) => (l.kind === 'seq' ? [l.items] : []))} segments={segments} ftp={ftp} ours />
      </section>
      <section>
        <h2>Time in zones</h2>
        <ZoneBars seconds={stats.zoneSeconds} label={(z) => POWER_ZONES[z - 1]!.name} range={(z) => rangeText(z, ftp)} />
      </section>
    </>
  );
}

/** The colour of a step: hard parts have the zone of the session, everything else is easy. */
function stepZone(line: string, s: Session): number {
  if (s.sport === 'strength' || s.sport === 'race') return 0;
  if (/^\d+ times \d+ min(?! easy)|race effort|hard|without a break/.test(line)) return s.zone;
  return /walk|drill|m easy$/.test(line) && !/times/.test(line) ? 1 : /^\d|times/.test(line) ? 2 : 0;
}

function Todo({ s, ftp }: { s: Session; ftp: number }) {
  const race = goalOf(plan.value!.input).race.percent;
  const watts = (p: number) => Math.round((p / 100) * ftp);
  const [, top] = powerZoneRange(2, ftp);
  return (
    <section>
      <h2>{s.sport === 'race' ? 'For the day' : 'What to do'}</h2>
      <ol class="steps">
        {s.steps!.map((line) => (
          <li key={line} class="step" style={{ '--c': stepZone(line, s) ? `var(--z${stepZone(line, s)})` : 'var(--seam)' }}>
            <span>
              {line}
              {s.sport === 'race' && line.startsWith('Ride:') && (
                <i>
                  For you that is {watts(race - 4)} to {watts(race)} W{top && watts(race) <= top ? ', still easy to talk' : ''}.
                </i>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

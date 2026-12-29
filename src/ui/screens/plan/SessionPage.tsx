import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { dayKey } from '../../../lib/metrics/form';
import { raceOn, racer } from '../../../lib/fitness/rider';
import { POWER_ZONES, powerZone } from '../../../lib/metrics/zones';
import { eventOn, roadOfEvent, type Event } from '../../../lib/route/events';
import { paced } from '../../../lib/route/pace';
import { routeOf } from '../../../lib/route/road';
import { hm, spell } from '../../../lib/span';
import { daysBetween } from '../../../lib/plan/build';
import { goalOf } from '../../../lib/plan/goals';
import { adjustmentOf, easeSession, easier, findSession, insteadOf, legsNote, linkRide, looseRides, restoreSession, resultOf, skipSession, statusOf, undoResult } from '../../../lib/plan/live';
import { todayKey } from '../../../lib/today';
import { sessionShape } from '../../../lib/plan/shape';
import type { Session } from '../../../lib/plan/types';
import { plan, plannedWorkout, profile } from '../../../lib/store/state';
import { tryParse } from '../../../lib/workout/parse';
import { planStats } from '../../../lib/workout/plan';
import { EFFORT } from '../../components/Effort';
import { Climbs, RaceClimbs } from '../../components/Climbs';
import { Facts, Fold } from '../../components/Facts';
import { Name } from '../../components/Name';
import { Profile } from '../../components/Profile';
import { partsOf, RoadView } from '../../components/RoadView';
import { Velodrome } from '../../components/Velodrome';
import { ZoneBars } from '../../components/ZoneBars';
import { date, day, hours, one } from '../../format';
import { useSize } from '../../hooks';
import { IconCheck, IconSport } from '../../icons';
import { go, href } from '../../router';
import { toast } from '../../toast';
import { startWorkout } from '../Home';
import { Steps } from '../WorkoutDetail';
import { LogSheet, MoveSheet, SkipSheet } from './Sheets';

export function SessionPage({ id }: { id: string }) {
  const s = findSession(id);
  if (!s) {
    return (
      <div class="stack">
        <h1>No longer in your plan</h1>
        <p>
          <a href={href('/plan')}>Plan</a>
        </p>
      </div>
    );
  }
  return <Page s={s} />;
}

function Page({ s }: { s: Session }) {
  const today = todayKey();
  const { ftp } = profile.value;
  const [sheet, setSheet] = useState<'log' | 'move' | 'change' | 'skip' | null>(null);
  const [ref, { width }] = useSize<HTMLDivElement>();
  const { program, segments } = useMemo(() => (s.text ? tryParse(plannedWorkout(s).text) : { program: null, segments: sessionShape(s, goalOf(plan.value!.input)) }), [s]);
  const stats = useMemo(() => (program ? planStats(segments, ftp) : null), [program, segments, ftp]);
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
  const parts = useMemo(() => partsOf(s.course, segments, ftp), [s, segments, ftp]);
  const road = parts.length ? routeOf(s.course!.route) : null;
  const event = eventOn(plan.value!.input.course?.route);
  const steps = program && <Steps lines={program.lines.flatMap((l) => (l.kind === 'seq' ? [l.items] : []))} segments={segments} ftp={ftp} ours />;
  /** Whether there is a good way to make up for it. */
  const late = useMemo(() => status === 'missed' && daysBetween(s.date, today) < 7 && insteadOf(s).length > 0, [s, status, today]);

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
                      {race ? 'How it went' : 'Mark done'}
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
        {status === 'skipped' && <Note action="Put back" run={() => void skipSession(s.id, false)}>Skipped</Note>}
        {status === 'missed' && (
          <Note {...(late ? { action: 'Make up for it', run: () => setSheet('skip') } : {})}>Missed. One hardly matters.</Note>
        )}
        {moved && status === 'open' && (
          <p class="notice">
            Adjusted from {moved.was}: {moved.after.name} on {date(moved.after.date)} was {moved.outcome === 'missed' ? 'skipped' : moved.outcome === 'less' ? 'cut down' : moved.outcome === 'short' ? 'ended early' : moved.outcome === 'easy' ? 'easy' : 'too hard'}.
          </p>
        )}
        {s.full && status === 'open' && (
          <Note action="Undo" run={() => void restoreSession(s.id)}>
            Was {s.full.name}, {spell(s.full.minutes)}
          </Note>
        )}
        {loose && status !== 'done' && (
          <Note action="Count it" run={() => void linkRide(s.id, loose.id)}>
            Was it {loose.name}, {date(loose.startedAt)}, {hours(loose.summary.seconds)}?
          </Note>
        )}
        <Facts
          list={[
            [!race && s.effort > 0 && s.load > 0 && `${s.effort}/10`, `effort, ${EFFORT[s.effort]}`],
            [stats && Math.round(stats.np), 'W normalized'],
            [stats && `${Math.round(stats.intensity * 100)}%`, 'of FTP'],
          ]}
        />
        {(brief(s.why) || legs) && <p>{[brief(s.why), legs].filter(Boolean).join('. ')}</p>}
        {status !== 'done' && status !== 'skipped' && !race && (
          <div class="actions">
            <button class="btn" onClick={() => setSheet('move')}>
              Move
            </button>
            {gentle && (
              <button class="btn btn-line" onClick={() => void easeSession(s.id).then(() => toast('Made easier', { label: 'Undo', run: () => void restoreSession(s.id) }))}>
                Easier
              </button>
            )}
            {ride && (
              <button class="btn btn-line" onClick={() => setSheet('log')}>
                Rode outside
              </button>
            )}
            {status === 'open' && (
              <button class="btn btn-line" onClick={() => setSheet('skip')}>
                Skip
              </button>
            )}
          </div>
        )}
        {s.was && s.was !== s.date && <p class="small soft">Moved from {day(s.was)}</p>}
      </div>

      {program && stats ? (
        <>
          {road && (
            <section class="detail-wide">
              <h2 class={s.course!.timed ? undefined : 'sr'}>{s.course!.timed ? 'On your climbs' : 'Road'}</h2>
              <RoadView route={road} parts={parts} />
            </section>
          )}
          {(!road || s.course!.timed) && (
            <section class="detail-wide">
              <h2 class="sr">Profile</h2>
              <Profile segments={segments} ftp={ftp} />
            </section>
          )}
          {road && !s.course!.timed && <Climbs route={road} from={parts[0]!.from} to={parts.at(-1)!.to} parts={parts} />}
          {road && !s.course!.timed ? (
            <section>
              <h2>Zones</h2>
              <ZoneBars seconds={stats.zoneSeconds} label={(z) => POWER_ZONES[z - 1]!.name} />
              <Fold title="Steps">{steps}</Fold>
            </section>
          ) : (
            <>
              <section>
                <h2>Steps</h2>
                {steps}
              </section>
              <section>
                <h2>Zones</h2>
                <ZoneBars seconds={stats.zoneSeconds} label={(z) => POWER_ZONES[z - 1]!.name} />
              </section>
            </>
          )}
        </>
      ) : (
        <>
          <Todo s={s} ftp={ftp} />
          {race && event && <RaceRoad event={event} />}
        </>
      )}

      {sheet === 'log' && <LogSheet session={s} onClose={() => setSheet(null)} />}
      {sheet === 'change' && result?.activity && <LogSheet session={s} activity={result.activity} onClose={() => setSheet(null)} />}
      {sheet === 'move' && <MoveSheet session={s} onClose={() => setSheet(null)} />}
      {sheet === 'skip' && <SkipSheet session={s} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** What a training is for. Plans from before version 1.7 say it in whole sentences, which are left out. */
const brief = (why: string) => (why.length < 36 ? why : '');

function Note({ children, action, run }: { children: ComponentChildren; action?: string; run?(): void }) {
  return (
    <div class="notice">
      <p>{children}</p>
      {action && (
        <button class="btn btn-small btn-line" onClick={run}>
          {action}
        </button>
      )}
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
        {result.load > 0 && `, load ${result.load}`}
        {when !== s.date && `, ${day(when)}`}
      </p>
      <div class="actions">
        {ride ? (
          <button class="btn btn-small btn-line" onClick={() => go(`/history/${ride.id}`)}>
            Ride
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

/** The bike course of the race with the watts and times that make sense for the rider of today. */
function RaceRoad({ event }: { event: Event }) {
  const route = roadOfEvent(event);
  const r = racer.value;
  // In the middle of what the plan has for the day.
  const percent = goalOf(plan.value!.input).race.percent - 2;
  const { parts, seconds } = useMemo(() => {
    // Corners and wind take their share, spread over the whole way.
    const k = 1 + raceOn(event).lost;
    let start = 0;
    const list = paced(route, 0, route.km * event.laps, percent, r).map((p) => {
      const part = { from: p.from, to: p.to, zone: powerZone(p.percent, 100), watts: Math.round((p.percent / 100) * r.ftp), start, seconds: p.seconds * k };
      start += part.seconds;
      return part;
    });
    return { parts: list, seconds: start };
  }, [event, r, percent]);
  return (
    <>
      <section>
        <h2>Bike</h2>
        <Facts
          list={[
            [Math.round((percent / 100) * r.ftp), 'W normalized'],
            [hm(seconds / 60), 'h'],
            [one(((route.km * event.laps) / seconds) * 3600), 'km/h'],
          ]}
        />
        <div class="race-climbs">
          <RaceClimbs route={route} laps={event.laps} parts={parts} />
        </div>
        <p class="small soft">With your FTP of today, {r.ftp} W, without wind and heat</p>
      </section>
      <section class="detail-wide">
        <h2 class="sr">Course</h2>
        <RoadView route={route} parts={parts.filter((p) => p.from < route.km - 0.1)} />
      </section>
    </>
  );
}

/** The colour of a step: hard parts have the zone of the session, everything else is easy. */
function stepZone(line: string, s: Session): number {
  if (s.sport === 'strength' || s.sport === 'race') return 0;
  if (/^\d+ (x|times) \d+ min(?! easy)|race effort|hard|without a break/.test(line)) return s.zone;
  return /walk|drill|m easy$/.test(line) && !/times|min easy run/.test(line) ? 1 : /^\d/.test(line) ? 2 : 0;
}

function Todo({ s, ftp }: { s: Session; ftp: number }) {
  const race = goalOf(plan.value!.input).race.percent;
  const watts = (p: number) => Math.round((p / 100) * ftp);
  return (
    <section>
      <h2 class="sr">Steps</h2>
      <ol class="steps">
        {s.steps!.map((line) => (
          <li key={line} class="step" style={{ '--c': stepZone(line, s) ? `var(--z${stepZone(line, s)})` : 'var(--seam)' }}>
            <span>
              {line}
              {s.sport === 'race' && line.startsWith('Ride:') && (
                <i>
                  {watts(race - 4)}–{watts(race)} W
                </i>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

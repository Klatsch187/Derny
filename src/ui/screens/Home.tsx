import { useMemo, useRef, useState } from 'preact/hooks';
import { dayKey, addDays, weekStart } from '../../lib/metrics/form';
import { APK, phoneBrowser } from '../../lib/release';
import { draft, dropDraft, openSession, saveDraftAsRide } from '../../lib/ride/session';
import { bestNow, cutTo, resultOf, sessionsIn, sessionsOn, statusOf, TIMES, usualTime } from '../../lib/plan/live';
import type { Session } from '../../lib/plan/types';
import { todayKey } from '../../lib/today';
import { activities, body, form, myWorkouts, plan, PLANNED, plannedWorkout, prefs, profile, realRides, rides, savePrefs, whoRides } from '../../lib/store/state';
import { roads } from '../../lib/route/rides';
import { LIBRARY } from '../../lib/workout/library';
import { tryParse } from '../../lib/workout/parse';
import { planStats } from '../../lib/workout/plan';
import type { Workout } from '../../lib/workout/types';
import { hm } from '../../lib/span';
import { Facts } from '../components/Facts';
import { Name } from '../components/Name';
import { Velodrome } from '../components/Velodrome';
import { clock, day, hours, one, signed } from '../format';
import { useKeys, useSize } from '../hooks';
import { IconLeft, IconRight } from '../icons';
import { go, href } from '../router';
import { toast } from '../toast';
import { NumbersSheet } from '../components/NumbersSheet';
import { RideRows } from '../components/RideRows';
import { SessionRow } from '../components/SessionRow';
import { zoneFrom } from '../../lib/plan/land';
import { TiredToday } from './plan/Plan';
import { SkipSheet } from './plan/Sheets';

export function startWorkout(w: Workout) {
  openSession(w);
  go('/ride');
}

export function Home() {
  const [asking, setAsking] = useState(false);
  return (
    <div class="home">
      <h1 class="sr">Ride</h1>
      {draft.value && <Interrupted />}
      {plan.value && <TiredToday p={plan.value} today={todayKey()} />}
      {!profile.value.set && (
        <div class="notice">
          <p>
            <b>FTP {profile.value.ftp} W</b> is a guess
          </p>
          <button class="btn btn-main btn-small" onClick={() => setAsking(true)}>
            Set yours
          </button>
        </div>
      )}
      <NextRide />
      {phoneBrowser() && prefs.value.appHint && (
        <div class="notice">
          <p>
            <b>Derny for Android</b>
          </p>
          <div class="actions">
            <a class="btn btn-main btn-small" href={APK}>
              Download
            </a>
            <button class="link small" onClick={() => void savePrefs({ appHint: false })}>
              Not now
            </button>
          </div>
        </div>
      )}
      <aside class="home-side">
        <Planned />
        <ThisWeek />
        <Body />
      </aside>
      <LastRides />
      {asking && <NumbersSheet onClose={() => setAsking(false)} />}
    </div>
  );
}

function Interrupted() {
  const d = draft.value!;
  const ridden = d.engine.ridden;
  return (
    <div class="notice">
      <p>
        <b>{d.workout.name}</b>, stopped at {clock(ridden)}
      </p>
      <div class="actions">
        <button
          class="btn btn-main btn-small"
          onClick={() => {
            openSession(d.workout, d);
            draft.value = null;
            go('/ride');
          }}
        >
          Continue
        </button>
        <button
          class="btn btn-small btn-line"
          onClick={async () => {
            const id = await saveDraftAsRide();
            if (id) go(`/history/${id}`);
          }}
        >
          Save
        </button>
        <button class="link small" onClick={() => void dropDraft().then(() => toast('Ride discarded'))}>
          Discard
        </button>
      </div>
    </div>
  );
}

/** Rides the plan has for today that are still to do. */
const dueToday = () => {
  const p = plan.value;
  const today = todayKey();
  return p ? sessionsOn(p, today).filter((s) => s.sport === 'bike' && s.text && statusOf(s, today) === 'open') : [];
};

/** The lap with the ride of the plan or the best one for right now, and behind the arrows all the others. */
function NextRide() {
  const due = dueToday();
  /** Minutes the rider has. A ride of the plan takes as long as planned until they say something else. */
  const [picked, setPicked] = useState<number | null>(null);
  const time = picked ?? (due.length ? null : usualTime());
  const first = due.length ? due.map((s, i) => ({ workout: time && !i ? cutTo(s, time) : plannedWorkout(s), label: 'Today', because: null })) : [{ ...bestNow(time!), label: 'Best now' }];
  const who = whoRides();
  const rest = useMemo(() => [...myWorkouts.value, ...LIBRARY, ...roads(who)], [myWorkouts.value, who]);
  const list = [...first.map((x) => x.workout), ...rest.filter((w) => !first.some((x) => x.workout.id === w.id))];
  const [chosen, setId] = useState<string | null>(null);
  const index = Math.max(0, list.findIndex((w) => w.id === chosen));
  const workout = list[index]!;
  const lead = first[index];
  const session = lead && due[index];
  const [skipping, setSkipping] = useState<Session | null>(null);
  const { ftp } = profile.value;
  const { segments, stats } = useMemo(() => {
    const { segments: s } = tryParse(workout.text);
    return { segments: s, stats: planStats(s, ftp) };
  }, [workout.text, ftp]);
  const [ref, size] = useSize<HTMLElement>();
  const move = (d: number) => {
    const to = (index + d + list.length) % list.length;
    // The first one is whatever is best, also when that changes.
    setId(to ? list[to]!.id : null);
  };
  useKeys((e) => {
    if (skipping) return;
    if (e.key === 'ArrowLeft') move(-1);
    if (e.key === 'ArrowRight') move(1);
  });
  const have = (t: number) => {
    const same = !!lead && time === t;
    setId(null);
    setPicked(due.length && same ? null : t);
    if (!due.length) void savePrefs({ minutes: t });
  };

  const swipe = useRef<number | null>(null);
  const w = size.width;
  const h = Math.min(480, Math.max(300, w * (w < 520 ? 0.8 : 0.58)), Math.max(280, innerHeight - 100));
  const band = Math.min(46, Math.max(28, w * 0.062));
  const why = lead?.because ?? workout.description;
  return (
    <div class="lead">
      <section
        class="next"
        aria-label="Next ride"
        ref={ref}
        style={{ height: `${h}px` }}
        onPointerDown={(e) => (swipe.current = e.clientX)}
        onPointerUp={(e) => {
          const dx = e.clientX - (swipe.current ?? e.clientX);
          swipe.current = null;
          if (Math.abs(dx) > 60) move(dx < 0 ? 1 : -1);
        }}
      >
        <Velodrome segments={segments} ftp={ftp} width={w} height={h} band={band} margin={4} zone={stats.zone} flood>
          <div class="next-card">
            <button class="next-arrow" onClick={() => move(-1)} aria-label="Previous workout">
              <IconLeft />
            </button>
            <div class="next-body">
              {lead && <p class="next-for">{lead.label}</p>}
              <a class="next-name" href={href(workout.id.startsWith(PLANNED) ? `/plan/${workout.id.slice(PLANNED.length)}` : `/workouts/${workout.id}`)}>
                <Name>{workout.name}</Name>
              </a>
              <p class="next-meta">
                <span>{hours(stats.seconds)}</span>
                {!workout.test && <span>load {Math.round(stats.load)}</span>}
              </p>
              <button class="btn btn-ink next-go" onClick={() => startWorkout(workout)}>
                Ride this
              </button>
            </div>
            <button class="next-arrow" onClick={() => move(1)} aria-label="Next workout">
              <IconRight />
            </button>
          </div>
        </Velodrome>
      </section>
      <div class="have">
        <div class="choice choice-wide" role="group" aria-label="Minutes you have">
          {TIMES.map((t) => (
            <button key={t} aria-pressed={!!lead && time === t} aria-label={`${t} minutes`} onClick={() => have(t)}>
              {t}
            </button>
          ))}
        </div>
        <span class="have-unit" aria-hidden="true">
          min
        </span>
        <p class="have-why" aria-live="polite">
          <span>{why.length < 60 ? why : ''}</span>
          {session && (
            <button class="link" onClick={() => setSkipping(session)}>
              Not today
            </button>
          )}
        </p>
      </div>
      {skipping && <SkipSheet session={skipping} onClose={() => setSkipping(null)} />}
    </div>
  );
}

function LastRides() {
  const list = rides.value.slice(0, 3);
  if (!list.length) return null;
  return (
    <section class="home-last">
      <h2>Last rides</h2>
      <RideRows list={list} />
    </section>
  );
}

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function ThisWeek() {
  const today = dayKey(new Date());
  const monday = weekStart(today);
  const p = plan.value;
  const asked = p ? sessionsIn(p, monday).filter((s) => s.sport !== 'race') : [];
  const days = LETTERS.map((letter, i) => {
    const key = addDays(monday, i);
    const done = [
      ...realRides.value.filter((r) => dayKey(new Date(r.startedAt)) === key).map((r) => ({ load: r.summary.load, seconds: r.summary.seconds, zone: r.summary.zone })),
      ...activities.value.filter((a) => a.date === key && a.load > 0).map((a) => ({ load: a.load, seconds: a.sport === 'strength' ? 0 : a.minutes * 60, zone: zoneFrom(a.effort) })),
    ].sort((x, y) => y.load - x.load);
    const todo = asked.filter((s) => s.date === key).sort((x, y) => y.load - x.load);
    return { key, letter, name: NAMES[i]!, load: done.reduce((n, x) => n + x.load, 0), seconds: done.reduce((n, x) => n + x.seconds, 0), zone: done[0]?.zone ?? 0, plan: todo.reduce((n, s) => n + s.load, 0), planZone: todo[0]?.zone ?? 0 };
  });
  const load = days.reduce((a, d) => a + d.load, 0);
  const seconds = days.reduce((a, d) => a + d.seconds, 0);
  const aim = asked.reduce((a, s) => a + (s.sport === 'strength' ? 0 : s.minutes * 60), 0);
  const top = Math.max(100, ...days.map((d) => Math.max(d.load, d.plan)));
  const tall = (v: number) => `${Math.max(v ? 8 : 0, (v / top) * 64)}px`;
  const f = form.value.at(-1);
  const enough = form.value.length >= 14;
  return (
    <section class="panel">
      <h2>This week</h2>
      <ol class="week">
        {days.map((d) => (
          <li key={d.key} data-today={d.key === today ? '' : undefined} aria-label={`${d.name}: ${d.load ? `load ${d.load}${d.seconds ? `, ${hours(d.seconds)}` : ''}` : 'nothing done'}${d.plan ? `, planned load ${d.plan}` : ''}`}>
            <span class="week-load num">{d.load || ''}</span>
            <span class="week-bars" style={{ height: tall(Math.max(d.load, d.plan)) }}>
              {d.plan > 0 && <i class="week-plan" style={{ height: tall(d.plan), background: `var(--z${d.planZone})` }} />}
              {d.load > 0 && <i style={{ height: tall(d.load), background: `var(--z${d.zone})` }} />}
            </span>
            <span class="week-day">{d.letter}</span>
          </li>
        ))}
      </ol>
      <Facts
        list={[
          [hm(seconds / 60), aim ? `of ${hm(aim / 60)} h` : 'h'],
          [load, 'load'],
          [f && enough && signed(Math.round(f.form)), `form, ${f ? formWord(f.form) : ''}`],
        ]}
      />
    </section>
  );
}

/** What the plan has today besides the ride on the lap, or what comes next. */
function Planned() {
  const p = plan.value;
  const today = todayKey();
  if (!p) {
    if (!prefs.value.planHint) return null;
    return (
      <section class="panel">
        <h2>Training plan</h2>
        <div class="actions panel-actions">
          <a class="btn btn-small" href={href('/plan')}>
            Make a plan
          </a>
          <button class="link small" onClick={() => void savePrefs({ planHint: false })}>
            Not now
          </button>
        </div>
      </section>
    );
  }
  const all = sessionsOn(p, today);
  const due = dueToday();
  const list = all.filter((s) => !due.includes(s));
  const next = p.sessions.find((s) => s.date > today && !s.skipped && !resultOf(s));
  if (!all.length && !next) return null;
  return (
    <section class="panel">
      {list.length > 0 && <h2>Today</h2>}
      {list.map((s) => (
        <SessionRow key={s.id} s={s} today={today} />
      ))}
      {next && (
        <>
          <h2>{next.date === addDays(today, 1) ? 'Tomorrow' : day(next.date)}</h2>
          <SessionRow s={next} today={today} />
        </>
      )}
    </section>
  );
}

/** The usual reading of form (fitness minus fatigue). */
export const formWord = (v: number) => (v > 5 ? 'fresh' : v >= -10 ? 'balanced' : v >= -30 ? 'building' : 'very tired');

/** The newest numbers of the body, once there are any. */
function Body() {
  const list = body.value;
  if (!list.length) return null;
  const last = (k: 'hrv' | 'restingHr' | 'weight') => list.findLast((b) => b[k] !== undefined)?.[k];
  const hrv = last('hrv');
  const weight = last('weight');
  return (
    <section class="panel">
      <h2>
        <a href={href('/fitness/body')}>Body</a>
      </h2>
      <Facts
        list={[
          [hrv && Math.round(hrv), 'HRV, ms'],
          [last('restingHr'), 'resting bpm'],
          [weight && one(weight), 'kg'],
        ]}
      />
    </section>
  );
}

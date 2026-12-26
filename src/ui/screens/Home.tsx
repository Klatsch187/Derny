import { useMemo, useRef, useState } from 'preact/hooks';
import { dayKey, addDays, weekStart } from '../../lib/metrics/form';
import { APK, phoneBrowser } from '../../lib/release';
import { draft, dropDraft, openSession, saveDraftAsRide } from '../../lib/ride/session';
import { resultOf, sessionsIn, sessionsOn, statusOf } from '../../lib/plan/live';
import { todayKey } from '../../lib/today';
import { activities, body, form, myWorkouts, plan, PLANNED, plannedWorkout, prefs, profile, realRides, rides, savePrefs } from '../../lib/store/state';
import { LIBRARY } from '../../lib/workout/library';
import { tryParse } from '../../lib/workout/parse';
import { planStats } from '../../lib/workout/plan';
import type { Workout } from '../../lib/workout/types';
import { Name } from '../components/Name';
import { Velodrome } from '../components/Velodrome';
import { clock, date, day, hours, minutes, one, signed } from '../format';
import { useKeys, useSize } from '../hooks';
import { IconLeft, IconRight } from '../icons';
import { go, href } from '../router';
import { toast } from '../toast';
import { NumbersSheet } from '../components/NumbersSheet';
import { RideRows } from '../components/RideRows';
import { SessionRow } from '../components/SessionRow';
import { zoneFrom } from '../../lib/plan/land';
import { TiredToday } from './plan/Plan';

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
          <p>Workouts scale to your FTP, the power you can hold for the better part of an hour. Right now Derny assumes 200 W.</p>
          <button class="btn btn-main btn-small" onClick={() => setAsking(true)}>
            Set your numbers
          </button>
        </div>
      )}
      <NextRide />
      {phoneBrowser() && prefs.value.appHint && (
        <div class="notice">
          <p>Derny is also an app for your phone. It finds your KICKR by itself and keeps riding while you use other apps.</p>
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
        <b>{d.workout.name}</b> was cut off after {clock(ridden)}. You can pick it up where it stopped.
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
          Save as it is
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

function NextRide() {
  const due = dueToday();
  const list = useMemo(() => [...due.map(plannedWorkout), ...myWorkouts.value, ...LIBRARY], [myWorkouts.value, due.map((s) => s.id + s.name).join()]);
  const [chosen, setId] = useState<string | null>(null);
  // Today's ride comes first, also when it only arrives while the page is open.
  const id = chosen ?? list.find((w) => w.id.startsWith(PLANNED))?.id ?? prefs.value.lastWorkout ?? myWorkouts.value[0]?.id;
  const found = list.findIndex((w) => w.id === id);
  const index = found < 0 ? Math.max(0, list.findIndex((w) => w.id === 'sweet-spot-3x10')) : found;
  const workout = list[index]!;
  const planned = workout.id.startsWith(PLANNED);
  const { ftp } = profile.value;
  const { segments, stats } = useMemo(() => {
    const { segments: s } = tryParse(workout.text);
    return { segments: s, stats: planStats(s, ftp) };
  }, [workout, ftp]);
  const [ref, size] = useSize<HTMLElement>();
  const move = (d: number) => setId(list[(index + d + list.length) % list.length]!.id);
  useKeys((e) => {
    if (e.key === 'ArrowLeft') move(-1);
    if (e.key === 'ArrowRight') move(1);
  });

  const swipe = useRef<number | null>(null);
  const w = size.width;
  const h = Math.min(480, Math.max(300, w * (w < 520 ? 0.8 : 0.58)), Math.max(280, innerHeight - 100));
  const band = Math.min(46, Math.max(28, w * 0.062));
  return (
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
            {planned && <p class="next-for">Today in your plan</p>}
            <a class="next-name" href={href(planned ? `/plan/${workout.id.slice(PLANNED.length)}` : `/workouts/${workout.id}`)}>
              <Name>{workout.name}</Name>
            </a>
            <p class="next-meta">
              <span>{minutes(stats.seconds)}</span>
              <span>load {Math.round(stats.load)}</span>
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
  const tapering = p?.weeks.find((w) => w.start === monday)?.phase === 'taper';
  return (
    <section class="panel">
      <h2>This week</h2>
      <ol class="week">
        {days.map((d) => (
          <li key={d.key} data-today={d.key === today ? '' : undefined} aria-label={`${d.name}: ${d.load ? `load ${d.load}${d.seconds ? `, ${minutes(d.seconds)}` : ''}` : 'nothing done'}${d.plan ? `, planned load ${d.plan}` : ''}`}>
            <span class="week-load num">{d.load || ''}</span>
            <span class="week-bars" style={{ height: tall(Math.max(d.load, d.plan)) }}>
              {d.plan > 0 && <i class="week-plan" style={{ height: tall(d.plan), background: `var(--z${d.planZone})` }} />}
              {d.load > 0 && <i style={{ height: tall(d.load), background: `var(--z${d.zone})` }} />}
            </span>
            <span class="week-day">{d.letter}</span>
          </li>
        ))}
      </ol>
      <p class="soft">
        {aim ? (seconds ? `${hours(seconds)} of ${hours(aim)} done, load ${load}.` : `${hours(aim)} planned.`) : seconds ? `${hours(seconds)} done, load ${load}.` : 'Nothing done yet.'}
        {f && enough && ` Form\u00a0${signed(Math.round(f.form))}: ${tapering && f.form > 5 ? 'rested, just as planned' : formWords(f.form)}.`}
      </p>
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
        <h2>Training for something?</h2>
        <p class="soft">Tell Derny your goal and how much time you have, and it plans your weeks: rides, runs, swims and rest.</p>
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
      <h2>{list.length ? 'Today' : all.length || today < p.sessions[0]!.date ? 'Next in your plan' : 'Day off'}</h2>
      {list.map((s) => (
        <SessionRow key={s.id} s={s} today={today} />
      ))}
      <p class="soft">
        {next && `${list.length || (!all.length && today >= p.sessions[0]!.date) ? 'Next: ' : ''}${next.name}, ${next.date === addDays(today, 1) ? 'tomorrow' : day(next.date)}. `}
        <a href={href('/plan')}>See your week</a>
      </p>
    </section>
  );
}

/** The usual reading of form (fitness minus fatigue). */
export function formWords(v: number): string {
  if (v > 20) return 'very fresh, maybe too little training';
  if (v > 5) return 'fresh';
  if (v >= -10) return 'balanced';
  if (v >= -30) return 'building, carrying some fatigue';
  return 'very tired, plan some easy days';
}

function Body() {
  const list = body.value;
  const last = (k: 'hrv' | 'restingHr' | 'weight') => list.findLast((b) => b[k] !== undefined);
  const hrv = last('hrv');
  const rest = last('restingHr');
  const weight = last('weight');
  const newest = list.at(-1);
  return (
    <section class="panel">
      <h2>Body</h2>
      {newest ? (
        <>
          <dl class="trio">
            <div>
              <dd class="num">{hrv ? Math.round(hrv.hrv!) : '–'}</dd>
              <dt>HRV, ms</dt>
            </div>
            <div>
              <dd class="num">{rest ? rest.restingHr : '–'}</dd>
              <dt>resting bpm</dt>
            </div>
            <div>
              <dd class="num">{weight ? one(weight.weight!) : '–'}</dd>
              <dt>kg</dt>
            </div>
          </dl>
          <p class="soft">
            Last logged {date(newest.date)}. <a href={href('/fitness/body')}>See your trends</a>
          </p>
        </>
      ) : (
        <p class="soft">
          Weight, resting heart rate and HRV show how you handle the training. <a href={href('/fitness/body')}>Log your first numbers</a>
        </p>
      )}
    </section>
  );
}

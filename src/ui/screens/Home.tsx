import { useMemo, useRef, useState } from 'preact/hooks';
import { dayKey, addDays, weekStart } from '../../lib/metrics/form';
import { APK, phoneBrowser } from '../../lib/release';
import { draft, dropDraft, openSession, saveDraftAsRide } from '../../lib/ride/session';
import { body, form, myWorkouts, prefs, profile, realRides, rides, savePrefs } from '../../lib/store/state';
import { LIBRARY } from '../../lib/workout/library';
import { tryParse } from '../../lib/workout/parse';
import { planStats } from '../../lib/workout/plan';
import type { Workout } from '../../lib/workout/types';
import { Name } from '../components/Name';
import { Velodrome } from '../components/Velodrome';
import { clock, date, hours, minutes, one, signed } from '../format';
import { useKeys, useSize } from '../hooks';
import { IconLeft, IconRight } from '../icons';
import { go, href } from '../router';
import { toast } from '../toast';
import { NumbersSheet } from '../components/NumbersSheet';
import { RideRows } from '../components/RideRows';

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
      {!profile.value.set && (
        <div class="notice">
          <p>Workouts scale to your FTP, the power you can hold for an hour. Right now Derny assumes 200 W.</p>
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

function NextRide() {
  const list = useMemo(() => [...myWorkouts.value, ...LIBRARY], [myWorkouts.value]);
  const [id, setId] = useState(() => prefs.value.lastWorkout ?? myWorkouts.value[0]?.id ?? 'sweet-spot-3x10');
  const index = Math.max(0, list.findIndex((w) => w.id === id));
  const workout = list[index]!;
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
  const h = Math.min(480, Math.max(300, w * (w < 520 ? 0.8 : 0.58)));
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
            <a class="next-name" href={href(`/workouts/${workout.id}`)}>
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
  const days = LETTERS.map((letter, i) => {
    const key = addDays(monday, i);
    const rides = realRides.value.filter((r) => dayKey(new Date(r.startedAt)) === key);
    return { key, letter, name: NAMES[i]!, load: rides.reduce((a, r) => a + r.summary.load, 0), seconds: rides.reduce((a, r) => a + r.summary.seconds, 0), zone: rides[0]?.summary.zone ?? 0 };
  });
  const load = days.reduce((a, d) => a + d.load, 0);
  const seconds = days.reduce((a, d) => a + d.seconds, 0);
  const top = Math.max(100, ...days.map((d) => d.load));
  const f = form.value.at(-1);
  const enough = form.value.length >= 14;
  return (
    <section class="panel">
      <h2>This week</h2>
      <ol class="week">
        {days.map((d) => (
          <li key={d.key} data-today={d.key === today ? '' : undefined} aria-label={`${d.name}: ${d.load ? `load ${d.load}, ${minutes(d.seconds)}` : 'no ride'}`}>
            <span class="week-load num">{d.load || ''}</span>
            <span class="week-bar" style={{ height: `${Math.max(d.load ? 8 : 0, (d.load / top) * 64)}px`, background: `var(--z${d.zone})` }} />
            <span class="week-day">{d.letter}</span>
          </li>
        ))}
      </ol>
      <p class="soft">
        {seconds ? `${hours(seconds)} ridden, load ${load}.` : 'No rides yet.'}
        {f && enough && ` Form\u00a0${signed(Math.round(f.form))}: ${formWords(f.form)}.`}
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
            Last logged {date(newest.date)}. <a href={href('/health')}>See your trends</a>
          </p>
        </>
      ) : (
        <p class="soft">
          Weight, resting heart rate and HRV show how you handle the training. <a href={href('/health')}>Log your first numbers</a>
        </p>
      )}
    </section>
  );
}

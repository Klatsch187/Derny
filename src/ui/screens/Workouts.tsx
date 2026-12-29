import { useMemo, useRef, useState } from 'preact/hooks';
import { host } from '../../lib/host';
import { roads } from '../../lib/route/rides';
import { climbingOf, routeOf } from '../../lib/route/road';
import { myWorkouts, prefs, profile, savePrefs, saveWorkout, whoRides } from '../../lib/store/state';
import { importFile } from '../../lib/workout/files';
import { LIBRARY } from '../../lib/workout/library';
import { tryParse } from '../../lib/workout/parse';
import { planStats } from '../../lib/workout/plan';
import type { Workout } from '../../lib/workout/types';
import { MiniRoad } from '../components/MiniRoad';
import { partsOf } from '../components/RoadView';
import { Amount } from '../components/SessionRow';
import { MiniPlan } from '../components/Velodrome';
import { hours, one } from '../format';
import { IconPlus } from '../icons';
import { go, href } from '../router';
import { toast } from '../toast';

export async function importWorkouts(files: Iterable<File>) {
  const problems: string[] = [];
  let last: Workout | null = null;
  let n = 0;
  for (const f of files) {
    try {
      last = await saveWorkout(importFile(f.name, await f.text()));
      n++;
    } catch (e) {
      problems.push(`${f.name}: ${(e as Error).message}`);
    }
  }
  if (n === 1 && last) {
    toast(`Imported ${last.name}`);
    go(`/workouts/${last.id}`);
  } else if (n) toast(`Imported ${n} workouts`);
  return problems;
}

export function Workouts() {
  const input = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const { shelf } = prefs.value;
  const take = async (files: Iterable<File>) => setProblems(await importWorkouts(files));
  return (
    <div
      class="stack"
      data-over={over ? '' : undefined}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void take(Array.from(e.dataTransfer?.files ?? []));
      }}
    >
      <div class="head">
        <h1>Workouts</h1>
        <div class="actions">
          <button class="btn btn-line" onClick={() => input.current!.click()}>
            Import
          </button>
          <a class="btn btn-main" href={href('/workouts/new')}>
            <IconPlus />
            New
          </a>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            accept={host.fileTypes('.zwo,.xml,.erg,.mrc,.txt,text/plain,application/xml')}
            onChange={(e) => {
              void take(Array.from(e.currentTarget.files ?? []));
              e.currentTarget.value = '';
            }}
          />
        </div>
      </div>
      {problems.map((p) => (
        <p key={p} class="notice" role="alert">
          {p}
        </p>
      ))}
      {myWorkouts.value.length > 0 && (
        <section>
          <h2>Mine</h2>
          <Rows list={myWorkouts.value} />
        </section>
      )}
      <section class="shelf">
        <h2 class="sr">Included</h2>
        <div class="choice choice-wide" role="group" aria-label="Kind">
          {(['routes', 'intervals'] as const).map((k) => (
            <button key={k} aria-pressed={shelf === k} onClick={() => void savePrefs({ shelf: k })}>
              {k === 'routes' ? 'Routes' : 'Intervals'}
            </button>
          ))}
        </div>
        <Rows list={shelf === 'routes' ? roads(whoRides()) : LIBRARY} />
      </section>
    </div>
  );
}

function Rows({ list }: { list: Workout[] }) {
  return (
    <ul class="rows">
      {list.map((w) => (
        <Row key={w.id} w={w} />
      ))}
    </ul>
  );
}

function Row({ w }: { w: Workout }) {
  const { ftp } = profile.value;
  const { segments, stats, route, parts } = useMemo(() => {
    const { segments: s } = tryParse(w.text);
    return { segments: s, stats: s.length ? planStats(s, ftp) : null, route: w.course && routeOf(w.course.route), parts: partsOf(w.course, s, ftp) };
  }, [w, ftp]);
  return (
    <li>
      <a class="row" href={href(`/workouts/${w.id}`)}>
        {route ? <MiniRoad route={route} parts={parts} /> : stats ? <MiniPlan segments={segments} ftp={ftp} zone={stats.zone} /> : <span class="mini" />}
        <span class="row-text">
          <b>{w.name}</b>
          <span class="row-numbers">
            {route && (
              <>
                <span>{one(route.km)} km</span>
                <span>{climbingOf(route, { from: 0, to: route.km })} m</span>
              </>
            )}
            {stats ? route ? <span>{hours(stats.seconds)}</span> : <Amount minutes={stats.seconds / 60} load={Math.round(stats.load)} /> : 'Needs fixing'}
          </span>
        </span>
      </a>
    </li>
  );
}

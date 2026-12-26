import { useMemo, useRef, useState } from 'preact/hooks';
import { host } from '../../lib/host';
import { myWorkouts, profile, saveWorkout } from '../../lib/store/state';
import { importFile } from '../../lib/workout/files';
import { LIBRARY } from '../../lib/workout/library';
import { tryParse } from '../../lib/workout/parse';
import { planStats } from '../../lib/workout/plan';
import type { Workout } from '../../lib/workout/types';
import { MiniPlan } from '../components/Velodrome';
import { minutes } from '../format';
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
            Import files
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
      <section>
        <h2>Mine</h2>
        {myWorkouts.value.length ? (
          <Rows list={myWorkouts.value} />
        ) : (
          <p class="soft">Write a workout in a few lines of text, or import .zwo, .erg and .mrc files from Zwift, TrainerDay or your coach.</p>
        )}
      </section>
      <section>
        <h2>Included</h2>
        <Rows list={LIBRARY} />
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
  const { segments, stats } = useMemo(() => {
    const { segments: s } = tryParse(w.text);
    return { segments: s, stats: s.length ? planStats(s, ftp) : null };
  }, [w, ftp]);
  return (
    <li>
      <a class="row" href={href(`/workouts/${w.id}`)}>
        {stats ? <MiniPlan segments={segments} ftp={ftp} zone={stats.zone} /> : <span class="mini" />}
        <span class="row-text">
          <b>{w.name}</b>
          <span class="soft">{stats ? `${minutes(stats.seconds)}, load ${Math.round(stats.load)}` : 'Needs fixing'}</span>
        </span>
      </a>
    </li>
  );
}

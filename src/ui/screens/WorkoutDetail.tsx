import { useMemo } from 'preact/hooks';
import { powerZoneRange, POWER_ZONES } from '../../lib/metrics/zones';
import { aimFor } from '../../lib/ride/cadence';
import { ownCadence } from '../../lib/ride/session';
import { deleteWorkout, findWorkout, profile, restoreWorkout, saveWorkout } from '../../lib/store/state';
import { saveFile, slug } from '../../lib/files/save';
import { describeStep, exportZwo } from '../../lib/workout/files';
import { tryParse } from '../../lib/workout/parse';
import { planStats, segmentZone, targetWatts } from '../../lib/workout/plan';
import type { Node, Range, Segment, Step } from '../../lib/workout/types';
import { Name } from '../components/Name';
import { Profile } from '../components/Profile';
import { Velodrome } from '../components/Velodrome';
import { ZoneBars } from '../components/ZoneBars';
import { minutes } from '../format';
import { useSize } from '../hooks';
import { go, href } from '../router';
import { toast } from '../toast';
import { startWorkout } from './Home';

export function WorkoutDetail({ id }: { id: string }) {
  const w = findWorkout(id);
  const { ftp } = profile.value;
  const [ref, { width }] = useSize<HTMLDivElement>();
  const { program, segments, error } = useMemo(() => tryParse(w?.text ?? ''), [w]);
  const stats = useMemo(() => (segments.length ? planStats(segments, ftp) : null), [segments, ftp]);
  if (!w) {
    return (
      <div class="stack">
        <h1>This workout is gone</h1>
        <p>
          <a href={href('/workouts')}>Back to all workouts</a>
        </p>
      </div>
    );
  }
  const height = Math.min(430, Math.max(280, width * (width < 520 ? 0.76 : 0.52)));

  const remove = async () => {
    await deleteWorkout(w.id);
    go('/workouts');
    toast(`Deleted ${w.name}`, { label: 'Undo', run: () => void restoreWorkout(w) });
  };
  const copy = async () => {
    const c = await saveWorkout({ name: `${w.name} (my version)`, description: w.description, text: w.text });
    go(`/workouts/${c.id}/edit`);
  };

  return (
    <div class="detail">
      <div class="detail-lap" ref={ref} style={{ height: `${height}px` }}>
        {stats && width > 0 && (
          <Velodrome segments={segments} ftp={ftp} width={width} height={height} band={Math.min(44, Math.max(28, width * 0.062))} margin={4} zone={stats.zone}>
            <div class="next-card next-card-plain">
              <div class="next-body">
                <h1 class="next-name">
                  <Name>{w.name}</Name>
                </h1>
                <p class="next-meta">
                  <span>{minutes(stats.seconds)}</span>
                  <span>load {Math.round(stats.load)}</span>
                </p>
                <button class="btn btn-ink next-go" onClick={() => startWorkout(w)}>
                  Ride this
                </button>
              </div>
            </div>
          </Velodrome>
        )}
      </div>

      <div class="detail-side">
        {error && (
          <p class="notice" role="alert">
            Line {error.line}: {error.message}
          </p>
        )}
        {w.description && <p>{w.description}</p>}
        <div class="actions">
          {w.builtin ? (
            <button class="btn" onClick={() => void copy()}>
              Copy and edit
            </button>
          ) : (
            <a class="btn" href={href(`/workouts/${w.id}/edit`)}>
              Edit
            </a>
          )}
          <button class="btn btn-line" onClick={() => saveFile(`${slug(w.name)}.zwo`, exportZwo(w.name, w.description, w.text, ftp), 'application/xml')}>
            Export .zwo
          </button>
          {!w.builtin && (
            <button class="btn btn-line" onClick={() => void remove()}>
              Delete
            </button>
          )}
        </div>
        {stats && (
          <dl class="trio">
            <div>
              <dd class="num">{Math.round(stats.np)}</dd>
              <dt>W normalized</dt>
            </div>
            <div>
              <dd class="num">{Math.round(stats.intensity * 100)}%</dd>
              <dt>of FTP</dt>
            </div>
            <div>
              <dd class="num">{Math.round(stats.kcal)}</dd>
              <dt>kcal</dt>
            </div>
          </dl>
        )}
      </div>

      {stats && (
        <>
          <section class="detail-wide">
            <h2>Profile</h2>
            <Profile segments={segments} ftp={ftp} />
          </section>
          <section>
            <h2>Step by step</h2>
            <Steps lines={program!.lines.flatMap((l) => (l.kind === 'seq' ? [l.items] : []))} segments={segments} ftp={ftp} ours={!!w.builtin} />
          </section>
          <section>
            <h2>Time in zones</h2>
            <ZoneBars seconds={stats.zoneSeconds} label={(z) => POWER_ZONES[z - 1]!.name} range={(z) => rangeText(z, ftp)} />
          </section>
        </>
      )}
    </div>
  );
}

export function rangeText(z: number, ftp: number): string {
  const [low, high] = powerZoneRange(z, ftp);
  if (high === null) return `over ${low - 1} W`;
  return low === 0 ? `up to ${high} W` : `${low} to ${high} W`;
}

/** `ours` for Derny's own workouts, whose cadences move along with the rider's. */
export function Steps({ lines, segments, ftp, ours }: { lines: Node[][]; segments: Segment[]; ftp: number; ours: boolean }) {
  const own = ownCadence();
  const [zone, aim] = useMemo(() => {
    const z = new Map<Step, number>();
    const a = new Map<Step, Range>();
    for (const s of segments) z.set(s.step, segmentZone(s, ftp)), s.cadence && a.set(s.step, aimFor(s, ftp, own, ours));
    return [z, a];
  }, [segments, ftp, own, ours]);
  const render = (n: Node, i: number) =>
    n.kind === 'repeat' ? (
      <li key={i} class="step-group">
        <b>{n.count} times</b>
        <ol class="steps">{n.items.map(render)}</ol>
      </li>
    ) : (
      <li key={i} class="step" style={{ '--c': `var(--z${zone.get(n) ?? 0})` }}>
        <span>
          {describeStep(n)}
          {aim.has(n) && `, ${aim.get(n)!.from} to ${aim.get(n)!.to} rpm`}
          {n.note && <i>{n.note}</i>}
        </span>
        {n.load.unit === 'ftp' && <span class="soft tnum">{watts(n, ftp)}</span>}
      </li>
    );
  return <ol class="steps">{lines.flat().map(render)}</ol>;
}

const watts = (s: Step, ftp: number) => {
  const a = Math.round(targetWatts(s.load, 0, ftp)!);
  const b = Math.round(targetWatts(s.load, 1, ftp)!);
  return a === b ? `${a} W` : `${a} to ${b} W`;
};

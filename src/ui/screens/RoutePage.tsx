import { useMemo, useState } from 'preact/hooks';
import { saveFile, slug } from '../../lib/files/save';
import { POWER_ZONES } from '../../lib/metrics/zones';
import type { Level } from '../../lib/route/pace';
import { choices, chosenOf, routeId, routeWorkout } from '../../lib/route/rides';
import { climbingOf, type Route } from '../../lib/route/road';
import { profile, whoRides } from '../../lib/store/state';
import { exportZwo } from '../../lib/workout/files';
import { tryParse } from '../../lib/workout/parse';
import { planStats } from '../../lib/workout/plan';
import { Climbs } from '../components/Climbs';
import { Facts, Fold } from '../components/Facts';
import { partsOf, RoadView } from '../components/RoadView';
import { ZoneBars } from '../components/ZoneBars';
import { hours, one } from '../format';
import { href } from '../router';
import { startWorkout } from './Home';
import { Steps } from './WorkoutDetail';

const LEVEL: Record<Level, string> = { easy: 'Easy', steady: 'Steady', race: 'Race', hard: 'Hard' };
/** On the road of the race there is one more way to ride it. */
export const levelsOf = (r: Pick<Route, 'id'>): Level[] => (r.id === 'thun' ? ['easy', 'race', 'hard'] : ['easy', 'steady', 'hard']);

/** A road to ride: which part of it, how hard, and what that means. */
export function RoutePage({ id }: { id: string }) {
  const [now, setNow] = useState(id);
  const chosen = chosenOf(now)!;
  const { route, level, from, to } = chosen;
  const who = whoRides();
  const { ftp } = profile.value;
  const w = routeWorkout(now, who)!;
  const { program, segments } = useMemo(() => tryParse(w.text), [w]);
  const stats = useMemo(() => planStats(segments, ftp), [segments, ftp]);
  const parts = useMemo(() => partsOf(w.course, segments, ftp), [w, segments, ftp]);
  const road = parts.reduce((a, p) => a + p.seconds, 0);
  const change = (next: Partial<typeof chosen>) => {
    const to = routeId({ ...chosen, ...next });
    setNow(to);
    // Without a jump to the top of the page.
    history.replaceState(null, '', href(`/workouts/${to}`));
  };
  const options = choices(route);
  return (
    <div class="detail route">
      <div class="route-road">
        <div class="route-head">
          <h1>{route.name}</h1>
          <p class="row-numbers">
            <span>{to - from < 100 ? one(to - from) : Math.round(to - from)} km</span>
            <span>{climbingOf(route, chosen)} m up</span>
            <span>{hours(stats.seconds)}</span>
          </p>
        </div>
        <RoadView route={route} parts={parts} />
      </div>

      <div class="detail-side route-side">
        {options.length > 1 && (
          <div class="pills" role="group" aria-label="Part">
            {options.map((o) => (
              <button key={o.name} aria-pressed={Math.abs(o.from - from) < 0.02 && Math.abs(o.to - to) < 0.02} onClick={() => change({ from: o.from, to: o.to })}>
                {o.name}
              </button>
            ))}
          </div>
        )}
        <div class="choice choice-wide" role="group" aria-label="Effort">
          {levelsOf(route).map((l) => (
            <button key={l} aria-pressed={l === level} onClick={() => change({ level: l })}>
              {LEVEL[l]}
            </button>
          ))}
        </div>
        <div class="actions">
          <button class="btn btn-main" onClick={() => startWorkout(w)}>
            Ride this
          </button>
          <button class="btn btn-line" onClick={() => saveFile(`${slug(w.name)}.zwo`, exportZwo(w.name, w.description, w.text, ftp), 'application/xml')}>
            .zwo
          </button>
        </div>
        <Facts
          list={[
            [Math.round(stats.np), 'W normalized'],
            [`${Math.round(stats.intensity * 100)}%`, 'of FTP'],
            [one(((to - from) / road) * 3600), 'km/h'],
            [Math.round(stats.load), 'load'],
            [Math.round(stats.kcal), 'kcal'],
          ]}
        />
      </div>

      <Climbs route={route} from={from} to={to} parts={parts} />
      <section>
        <h2>Zones</h2>
        <ZoneBars seconds={stats.zoneSeconds} label={(z) => POWER_ZONES[z - 1]!.name} />
        <Fold title="Steps">
          <Steps lines={program!.lines.flatMap((l) => (l.kind === 'seq' ? [l.items] : []))} segments={segments} ftp={ftp} ours />
        </Fold>
      </section>
      <p class="small soft detail-wide">
        {route.about}. Without wind. <a href={href('/plan/about')}>How it works</a>
      </p>
    </div>
  );
}

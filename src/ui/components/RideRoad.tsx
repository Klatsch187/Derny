import { useMemo } from 'preact/hooks';
import type { RideSession } from '../../lib/ride/session';
import { climbsIn, placeAt, slopeAt } from '../../lib/route/road';
import { useSize } from '../hooks';
import { RoadMap } from './RoadMap';
import { RoadProfile } from './RoadProfile';
import { partsOf } from './RoadView';

/** How much of the road is in view. On a wide screen it is more, so that the hills keep their shape. */
const view = (width: number) => Math.min(24, Math.max(6, width / 42)); // km
/** Metres on the ground to a pixel of the map. */
const SCALE = 11;

/** The road during the ride: where on the map, what comes next, how steep and how fast. */
export function RideRoad({ s }: { s: RideSession }) {
  const { route } = s.road!;
  const parts = useMemo(() => partsOf(s.workout.course, s.segments, s.ftp), [s]);
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  // To the nearest ten metres: more often than that nothing on it moves.
  const km = Math.round(s.km.value! * 100) / 100;
  const [first, last] = useMemo(() => [Math.min(...parts.map((p) => p.from)), Math.max(...parts.map((p) => p.to))], [parts]);
  const span = view(width);
  const from = Math.max(first, Math.min(km - span / 5, last - span));
  const to = Math.min(last, from + span);
  // Where the road comes back the other way, the map shows what is ahead.
  const near = useMemo(() => {
    const [a, b] = [Math.floor(km) - 2, Math.floor(km) + 9];
    return parts.flatMap((p) => (p.to > a && p.from < b ? [{ zone: p.zone, from: Math.max(a, p.from), to: Math.min(b, p.to) }] : [])).reverse();
  }, [parts, Math.floor(km)]);
  const slope = slopeAt(route, km) * 100;
  const speed = s.speed.value;
  // Intervals go from climb to climb, so there how far it is to the end says nothing.
  const { timed } = s.road!;
  /** Beside the road: the climb that comes next, or where the road starts. */
  const ahead = (timed && climbsIn(route, km, last).find((c) => c.to > km + 0.1)?.name) || placeAt(route, km);
  return (
    <section class="ride-road" aria-label="Road">
      <RoadMap route={route} parts={near} at={km} follow={SCALE} />
      <div class="ride-road-ahead">
        <p class="ride-road-numbers">
          {s.rolling.value ? (
            <>
              <span>
                <b class="num tnum">{Math.abs(slope).toFixed(1)}</b>% {slope < -0.05 ? 'down' : 'up'}
              </span>
              <span>
                <b class="num tnum">{speed === null ? '–' : Math.round(speed * 3.6)}</b> km/h
              </span>
            </>
          ) : (
            <span>
              <b>{ahead}</b>
            </span>
          )}
          {!timed && (
            <span>
              <b class="num tnum">{(last - km).toFixed(1)}</b> km left
            </span>
          )}
        </p>
        <div class="ride-road-heights" ref={ref}>
          {height > 0 && <RoadProfile route={route} from={from} to={to} parts={parts} height={height} at={km} small />}
        </div>
      </div>
    </section>
  );
}

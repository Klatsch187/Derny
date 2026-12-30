import { useMemo } from 'preact/hooks';
import type { RideSession } from '../../lib/ride/session';
import { climbsIn, placeAt, slopeAt } from '../../lib/route/road';
import { useSize } from '../hooks';
import { RoadProfile } from './RoadProfile';
import { partsOf } from './RoadView';

/** How much of the road is in view. On a wide screen it is more, so that the hills keep their shape. */
const view = (width: number) => Math.min(24, Math.max(6, width / 42)); // km
/** Pixels between the edge and the start or the end of the road, so that the rider is never cut in half. */
const EDGE = 16;

/** The road during the ride: how steep, how fast, and what comes next. */
export function RideRoad({ s }: { s: RideSession }) {
  const { route } = s.road!;
  const parts = useMemo(() => partsOf(s.workout.course, s.segments, s.ftp), [s]);
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  // To the nearest ten metres: more often than that nothing on it moves.
  const km = Math.round(s.km.value! * 100) / 100;
  const [first, last] = useMemo(() => [Math.min(...parts.map((p) => p.from)), Math.max(...parts.map((p) => p.to))], [parts]);
  const span = view(width);
  const edge = width ? (EDGE / width) * span : 0;
  const from = Math.max(first - edge, Math.min(km - span / 5, last + edge - span));
  const to = Math.min(last + edge, from + span);
  const slope = slopeAt(route, km) * 100;
  const speed = s.speed.value;
  // Intervals go from climb to climb, so there how far it is to the end says nothing.
  const { timed } = s.road!;
  /** Beside the road: the climb that comes next, or where the road starts. */
  const ahead = (timed && climbsIn(route, km, last).find((c) => c.to > km + 0.1)?.name) || placeAt(route, km);
  return (
    <section class="ride-road" aria-label="Road">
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
        {height > 0 && <RoadProfile route={route} from={from} to={to} parts={parts} height={height} at={km} riding />}
      </div>
    </section>
  );
}

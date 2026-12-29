import { useMemo } from 'preact/hooks';
import { goalOf } from '../../lib/plan/goals';
import { didIt, resultOf, statusOf, undoResult } from '../../lib/plan/live';
import { sessionShape, type Drawn } from '../../lib/plan/shape';
import type { Session, Sport } from '../../lib/plan/types';
import { routeOf } from '../../lib/route/road';
import { plan } from '../../lib/store/state';
import { hours } from '../format';
import { IconCheck, SportMark } from '../icons';
import { href } from '../router';
import { toast } from '../toast';
import { Name } from './Name';
import { MiniRoad } from './MiniRoad';
import { partsOf } from './RoadView';
import { MiniPlan } from './Velodrome';

/** A small lap for any training: rides show their steps, the others a sign for their sport. */
export function MiniSession({ s, width = 92, height = 54 }: { s: Drawn & Pick<Session, 'course'>; width?: number; height?: number }) {
  const segments = useMemo(() => sessionShape(s, plan.value ? goalOf(plan.value.input) : undefined), [s]);
  const road = s.course && !s.course.timed ? routeOf(s.course.route) : null;
  const parts = useMemo(() => (road ? partsOf(s.course, segments, 200) : []), [s, segments]);
  if (road && parts.length) return <MiniRoad route={road} parts={parts} width={width} height={height} />;
  return (
    <MiniPlan segments={segments} ftp={200} zone={s.sport === 'strength' ? 0 : s.zone} width={width} height={height}>
      {s.sport !== 'bike' && (
        <g style={{ color: s.sport === 'strength' ? 'var(--chalk)' : 'var(--ink)' }}>
          <SportMark sport={s.sport} x={width / 2} y={height / 2} size={height * 0.4} />
        </g>
      )}
    </MiniPlan>
  );
}

export const SPORT_NAME: Record<Sport, string> = { bike: 'Ride', run: 'Run', swim: 'Swim', strength: 'Strength', race: 'Event' };

/** Time and load, without the load for what has none. */
export const Amount = ({ minutes, load }: { minutes: number; load: number }) => (
  <>
    <span>{hours(minutes * 60)}</span>
    {load > 0 && <span>load {load}</span>}
  </>
);

export function SessionRow({ s, today }: { s: Session; today: string }) {
  const status = statusOf(s, today);
  const r = resultOf(s);
  const row = (
    <a class="row plan-row" href={href(`/plan/${s.id}`)} data-status={status}>
      <MiniSession s={s} />
      <span class="row-text">
        <b>
          <Name>{s.name}</Name>
        </b>
        <span class="row-numbers">
          {s.sport === 'race' ? 'Race day' : r ? <Amount minutes={r.minutes} load={r.load} /> : status === 'missed' ? 'Missed' : status === 'skipped' ? 'Skipped' : <Amount minutes={s.minutes} load={s.load} />}
          {status === 'open' && s.base && <span>adjusted</span>}
        </span>
      </span>
      {status === 'done' && (
        <span class="tick" role="img" aria-label="Done">
          <IconCheck size={18} />
        </span>
      )}
    </a>
  );
  // Derny needs to know no more about strength training than that it happened, so one tap is enough.
  if (s.sport !== 'strength' || s.date > today || status === 'done' || status === 'skipped') return row;
  return (
    <div class="plan-row-do">
      {row}
      <button class="tick-do" aria-label={`Tick off ${s.name}`} onClick={() => void didIt(s).then(() => toast(`${s.name} is done`, { label: 'Undo', run: () => void undoResult(s) }))}>
        <span class="tick">
          <IconCheck size={18} />
        </span>
      </button>
    </div>
  );
}

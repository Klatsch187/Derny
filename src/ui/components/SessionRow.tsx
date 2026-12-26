import { useMemo } from 'preact/hooks';
import { goalOf } from '../../lib/plan/goals';
import { resultOf, statusOf } from '../../lib/plan/live';
import { sessionShape } from '../../lib/plan/shape';
import type { Session, Sport } from '../../lib/plan/types';
import { plan } from '../../lib/store/state';
import { hours } from '../format';
import { IconCheck, SportMark } from '../icons';
import { href } from '../router';
import { MiniPlan } from './Velodrome';

/** A small lap for any training: rides show their steps, the others a sign for their sport. */
export function MiniSession({ s, width = 92, height = 54 }: { s: Pick<Session, 'sport' | 'name' | 'minutes' | 'easy' | 'effort' | 'zone' | 'text'>; width?: number; height?: number }) {
  const segments = useMemo(() => sessionShape(s, plan.value ? goalOf(plan.value.input) : undefined), [s]);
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

export function SessionRow({ s, today }: { s: Session; today: string }) {
  const status = statusOf(s, today);
  const r = resultOf(s);
  return (
    <a class="row plan-row" href={href(`/plan/${s.id}`)} data-status={status}>
      <MiniSession s={s} />
      <span class="row-text">
        <b>{s.name}</b>
        <span class="soft">
          {s.sport === 'race' ? 'The day it is all about' : r ? `${hours(r.minutes * 60)} done, load ${r.load}` : status === 'missed' ? 'Missed' : status === 'skipped' ? 'Left out' : `${hours(s.minutes * 60)}, load ${s.load}`}
        </span>
      </span>
      {status === 'done' && (
        <span class="tick" role="img" aria-label="Done">
          <IconCheck size={18} />
        </span>
      )}
    </a>
  );
}

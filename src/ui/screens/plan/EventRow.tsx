import { useMemo } from 'preact/hooks';
import { roadOfEvent, type Event } from '../../../lib/route/events';
import { paced, RACE } from '../../../lib/route/pace';
import { whoRides } from '../../../lib/store/state';
import { powerZone } from '../../../lib/metrics/zones';
import { MiniRoad } from '../../components/MiniRoad';
import { date } from '../../format';
import { IconCheck } from '../../icons';

/** The heights of a race's bike course, one lap of it. */
export function EventRoad({ event }: { event: Event }) {
  const route = roadOfEvent(event);
  const parts = useMemo(() => paced(route, 0, route.km, RACE, whoRides()).map((p) => ({ from: p.from, to: p.to, zone: powerZone(p.percent, 100) })), [route]);
  return <MiniRoad route={route} parts={parts} width={76} height={48} />;
}

export const eventNumbers = (event: Event) => {
  const { km, up } = roadOfEvent(event);
  return `${Math.round(km * event.laps)} km, ${Math.round((up * event.laps) / 10) * 10} m up`;
};

/** A race whose road Derny knows, to pick instead of a day. */
export function EventRow({ event, on, onPick }: { event: Event; on: boolean; onPick(on: boolean): void }) {
  return (
    <button class="row event" aria-pressed={on} onClick={() => onPick(!on)}>
      <EventRoad event={event} />
      <span class="row-text">
        <b>{event.name}</b>
        <span class="row-numbers">
          <span>
            {date(event.date)} {event.date.slice(0, 4)}
          </span>
          <span>{eventNumbers(event)}</span>
        </span>
      </span>
      {on && (
        <span class="tick">
          <IconCheck size={18} />
        </span>
      )}
    </button>
  );
}

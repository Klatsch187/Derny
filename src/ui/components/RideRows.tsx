import type { Ride } from '../../lib/ride/types';
import { day, minutes } from '../format';
import { href } from '../router';
import { MiniRide } from './Velodrome';

export function RideRows({ list }: { list: Ride[] }) {
  return (
    <ul class="rows">
      {list.map((r) => (
        <li key={r.id}>
          <a class="row" href={href(`/history/${r.id}`)}>
            <MiniRide ride={r} />
            <span class="row-text">
              <b>{r.name}</b>
              <span class="soft">
                {day(r.startedAt)}, {minutes(r.summary.seconds)}
              </span>
              <span class="soft">{r.demo ? 'Demo ride' : `${r.summary.power} W${r.summary.heart ? `, ${r.summary.heart} bpm` : ''}, load ${r.summary.load}`}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

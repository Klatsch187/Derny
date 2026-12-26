import type { Ride } from '../../lib/ride/types';
import { day, minutes } from '../format';
import { href } from '../router';
import { MiniRide } from './Velodrome';

export const RideRow = ({ ride: r }: { ride: Ride }) => (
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
);

export const RideRows = ({ list }: { list: Ride[] }) => (
  <ul class="rows">
    {list.map((r) => (
      <li key={r.id}>
        <RideRow ride={r} />
      </li>
    ))}
  </ul>
);

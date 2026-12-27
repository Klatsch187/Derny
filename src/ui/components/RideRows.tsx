import type { Ride } from '../../lib/ride/types';
import { date, hours } from '../format';
import { href } from '../router';
import { MiniRide } from './Velodrome';

export const RideRow = ({ ride: r }: { ride: Ride }) => (
  <a class="row" href={href(`/history/${r.id}`)}>
    <MiniRide ride={r} />
    <span class="row-text">
      <b>{r.name}</b>
      <span class="row-numbers">
        <span>{date(r.startedAt)}</span>
        <span>{hours(r.summary.seconds)}</span>
        {r.demo ? (
          <span>demo</span>
        ) : (
          <>
            <span>{r.summary.power} W</span>
            <span>load {r.summary.load}</span>
          </>
        )}
      </span>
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

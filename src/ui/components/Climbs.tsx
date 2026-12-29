import { climbsIn, type Climb, type Route } from '../../lib/route/road';
import { hm } from '../../lib/span';
import { one } from '../format';
import type { RoadPart } from './RoadView';

/** The watts and seconds that a workout has for a part of its road. */
function spent(parts: RoadPart[], from: number, to: number): { watts: number; seconds: number } {
  let seconds = 0;
  let work = 0;
  for (const p of parts) {
    const share = Math.max(0, Math.min(p.to, to) - Math.max(p.from, from)) / (p.to - p.from);
    seconds += p.seconds * share;
    work += p.seconds * share * p.watts;
  }
  return { seconds, watts: Math.round(work / Math.max(1, seconds)) };
}

/** The climbs with the watts for each and how long they take. Those of a second lap are the same ones. */
export function Climbs({ route, from, to, parts }: { route: Route; from: number; to: number; parts: RoadPart[] }) {
  const list = climbsIn(route, from, to).filter((c, i, all) => all.findIndex((x) => x.name === c.name) === i);
  if (!list.length) return null;
  return (
    <section>
      <h2>Climbs</h2>
      <table class="laps climbs">
        <thead>
          <tr>
            <th>To</th>
            <th>km</th>
            <th>m</th>
            <th>%</th>
            <th>W</th>
            <th>min</th>
          </tr>
        </thead>
        <tbody>
          {list.map((c) => {
            const { watts, seconds } = spent(parts, c.from, c.to);
            return (
              <tr key={c.name}>
                <td>{c.name}</td>
                <td>{one(c.to - c.from)}</td>
                <td>{Math.round(c.up)}</td>
                <td>{one(c.up / (c.to - c.from) / 10)}</td>
                <td>{watts}</td>
                <td>{Math.round(seconds / 60)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** For the day of the race: the watts for every climb, and when the rider gets to its top in every lap. */
export function RaceClimbs({ route, laps, parts }: { route: Route; laps: number; parts: RoadPart[] }) {
  const at = (km: number) => hm(spent(parts, 0, km).seconds / 60);
  const list: Pick<Climb, 'name' | 'from' | 'to'>[] = route.climbs;
  const lap = Array.from({ length: laps }, (_, i) => i * route.km);
  return (
    <table class="laps climbs">
      <thead>
        <tr>
          <th>Top of</th>
          <th>W</th>
          {lap.map((_, i) => (
            <th key={i}>Lap {i + 1}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {list.map((c) => (
          <tr key={c.name}>
            <td>{c.name}</td>
            <td>{spent(parts, c.from, c.to).watts}</td>
            {lap.map((km, i) => (
              <td key={i}>{at(km + c.to)}</td>
            ))}
          </tr>
        ))}
        <tr>
          <td>End of the lap</td>
          <td />
          {lap.map((km, i) => (
            <td key={i}>
              <b>{at(km + route.km)}</b>
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

import { useMemo, useState } from 'preact/hooks';
import { roadOf } from '../../lib/route/rides';
import { heightAt, slopeAt, type Route } from '../../lib/route/road';
import { segmentZone, targetWatts } from '../../lib/workout/plan';
import type { Course, Segment } from '../../lib/workout/types';
import { clock } from '../format';
import { RoadProfile } from './RoadProfile';

/** A part of a road with the watts it is ridden with. */
export interface RoadPart {
  from: number;
  to: number;
  zone: number;
  watts: number;
  /** Seconds from the start of the workout, and how long it takes. */
  start: number;
  seconds: number;
}

/** The parts of the road that a workout follows. Empty if it follows none. */
export function partsOf(course: Course | undefined, segments: Segment[], ftp: number): RoadPart[] {
  const road = roadOf(course, segments.length);
  if (!road) return [];
  return segments.flatMap((s, i) => {
    const leg = road.legs[i];
    return leg ? [{ from: leg[0], to: leg[1], zone: segmentZone(s, ftp), watts: Math.round(targetWatts(s.load, 0.5, ftp) ?? 0), start: s.start, seconds: s.duration }] : [];
  });
}

/** Who measured the heights of a road. */
const source = (r: Route) => (r.id === 'huez' ? 'IGN' : 'swisstopo');

/** The heights of the road that a workout follows. Pointing at them says what is there. */
export function RoadView({ route, parts }: { route: Route; parts: RoadPart[] }) {
  const [km, setKm] = useState<number | null>(null);
  const [from, to] = useMemo(() => {
    const [a, b] = [Math.min(...parts.map((p) => p.from)), Math.max(...parts.map((p) => p.to))];
    // Intervals on climbs are easier to place with some of the road around them.
    const gap = parts.some((p, i) => i > 0 && Math.abs(p.from - parts[i - 1]!.to) > 0.01) ? (b - a) * 0.06 : 0;
    return [route.loop ? a - gap : Math.max(0, a - gap), route.loop ? b + gap : Math.min(route.km, b + gap)];
  }, [route, parts]);
  const p = km === null ? null : parts.find((x) => km >= x.from && km <= x.to);
  const slope = km === null ? 0 : Math.round(slopeAt(route, km) * 100);
  return (
    <figure class="road">
      <RoadProfile route={route} from={from} to={to} parts={parts} at={km} onPoint={setKm} />
      <figcaption class="small soft">
        {km === null ? (
          `© ${source(route)}, OpenStreetMap`
        ) : (
          <>
            <b class="ink-chalk">Km {km.toFixed(1)}</b> {Math.round(heightAt(route, km))} m, {slope > 0 ? `up ${slope}%` : slope < 0 ? `down ${-slope}%` : 'flat'}
            {p && `, ${p.watts} W, at ${clock(p.start + (p.seconds * (km - p.from)) / (p.to - p.from))}`}
          </>
        )}
      </figcaption>
    </figure>
  );
}

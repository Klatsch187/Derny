import { useMemo, useState } from 'preact/hooks';
import { fit, mapOf, tilesFor, tileUrl, worldAt, worldOf, type Point } from '../../lib/route/map';
import { placesIn, pointAt, stretch, type Route } from '../../lib/route/road';
import { useSize } from '../hooks';
import { runsOf, type Run } from './runs';

interface Props {
  route: Route;
  /** What is ridden of it, in the colours of the power. */
  parts: Run[];
  /** The rider, or the place that somebody points at. */
  at?: number | null;
  /** Keep the rider in the middle and show what is around, with this many metres to a pixel. */
  follow?: number;
}

/** A road on the map. The map is a picture from the Internet; without it the villages have their names here. */
export function RoadMap({ route, parts, at = null, follow }: Props) {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  const [seen, setSeen] = useState(false);
  const lines = useMemo(() => runsOf(parts).map((p) => ({ zone: p.zone, points: stretch(route, p.from, p.to).map(worldOf) })), [route, parts]);
  const rider = at === null ? null : worldOf(pointAt(route, at));
  const home = lines[0]!.points[0]!;
  const whole = useMemo(() => (follow || !width || !height ? null : fit(lines.flatMap((l) => l.points), width, height, 26)), [lines, width, height, follow]);
  const world = whole?.world ?? worldAt(route.line[0]![0], follow ?? 12);
  const middle = whole?.middle ?? rider ?? home;
  // Everything is placed around the start, so that only one thing moves while the map follows the rider.
  const place = ([x, y]: Point) => [(x - home[0]) * world, (y - home[1]) * world] as const;
  const [mx, my] = place(middle);
  const shift = [width / 2 - mx, height / 2 - my] as const;
  const { size, tiles } = tilesFor(world, middle, width, height, devicePixelRatio >= 1.5 ? 1.25 : 1);
  const paths = useMemo(() => lines.map((l) => ({ zone: l.zone, d: `M${l.points.map((p) => place(p).map((v) => v.toFixed(1)).join(' ')).join('L')}` })), [lines, world]);
  const names = useMemo(() => {
    const all = placesIn(route, Math.min(...parts.map((p) => p.from)), Math.max(...parts.map((p) => p.to)));
    return all.filter(([, name], i) => all.findIndex((x) => x[1] === name) === i).map(([km, name]) => ({ name, at: place(worldOf(pointAt(route, km))) }));
  }, [route, parts, world]);
  const dot = rider && place(rider);
  return (
    <div class="map" ref={ref} data-seen={seen ? '' : undefined} data-follow={follow ? '' : undefined}>
      {width > 0 && height > 0 && (
        <>
          <div class="map-tiles" style={{ transform: `translate(${shift[0].toFixed(1)}px, ${shift[1].toFixed(1)}px)` }}>
            {tiles.map((t) => (
              <img
                key={`${t.z}/${t.x}/${t.y}`}
                src={tileUrl(route, t)}
                alt=""
                draggable={false}
                onLoad={() => setSeen(true)}
                // A hair wider than they are, or lines show between them.
                style={{ left: `${t.x * size - home[0] * world}px`, top: `${t.y * size - home[1] * world}px`, width: `${size + 0.6}px`, height: `${size + 0.6}px` }}
              />
            ))}
          </div>
          <svg width={width} height={height} role="img" aria-label={`Map of ${route.name}`}>
            <g transform={`translate(${shift[0].toFixed(1)} ${shift[1].toFixed(1)})`}>
              {paths.map((p, i) => (
                <path key={`u${i}`} class="map-edge" d={p.d} />
              ))}
              {paths.map((p, i) => (
                <path key={i} class="map-road" d={p.d} stroke={`var(--z${p.zone})`} />
              ))}
              {names.map((n) => (
                <text key={n.name} class="map-name" x={n.at[0]} y={n.at[1] - 9} text-anchor="middle">
                  {n.name}
                </text>
              ))}
              {dot && <circle class="map-dot" cx={dot[0]} cy={dot[1]} r={follow ? 6.5 : 7.5} />}
            </g>
          </svg>
          {follow && <small class="map-credit">© {mapOf(route)}</small>}
        </>
      )}
    </div>
  );
}

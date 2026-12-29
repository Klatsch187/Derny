import { useMemo } from 'preact/hooks';
import { climbsIn, heightAt, type Route } from '../../lib/route/road';
import { useSize } from '../hooks';
import { runsOf, type Run } from './runs';

interface Props {
  route: Route;
  from: number;
  to: number;
  /** What is ridden, in the colours of the power. The road in between stays grey. */
  parts: Run[];
  height: number;
  at?: number | null;
  onPoint?(km: number | null): void;
  /** The small one on the ride: without kilometres, and what lies behind the rider fades. */
  small?: boolean;
}

/** Metres that the picture shows at least, so that a lake looks as flat as it is. */
const LEAST = 90;
const FOOT = 24;

/** The heights of a road, coloured by the watts that it is ridden with. */
export function RoadProfile({ route, from, to, parts, height, at = null, onPoint, small = false }: Props) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  const plot = height - (small ? 0 : FOOT);
  const head = small ? 22 : 34;
  const x = (km: number) => ((km - from) / (to - from)) * width;
  const drawn = useMemo(() => {
    if (!width) return null;
    const n = Math.max(2, Math.round(width / 2));
    const heights = Array.from({ length: n + 1 }, (_, i) => heightAt(route, from + ((to - from) * i) / n));
    const low = Math.min(...heights);
    const range = Math.max(LEAST, Math.max(...heights) - low);
    const y = (h: number) => head + (1 - (h - low) / range) * (plot - head) * 0.86;
    const area = (a: number, b: number) => {
      const points = [a, ...heights.map((_, i) => from + ((to - from) * i) / n).filter((km) => km > a && km < b), b];
      return `M${x(a).toFixed(1)} ${plot}L${points.map((km) => `${x(km).toFixed(1)} ${y(heightAt(route, km)).toFixed(1)}`).join('L')}L${x(b).toFixed(1)} ${plot}Z`;
    };
    return { y, whole: area(from, to), parts: runsOf(parts.filter((p) => p.to > from && p.from < to)).map((p) => ({ zone: p.zone, d: area(Math.max(from, p.from), Math.min(to, p.to)) })) };
  }, [route, from, to, parts, width, height]);
  const labels = useMemo(() => {
    if (!drawn) return [];
    const taken: { x: number; y: number; half: number }[] = [];
    return climbsIn(route, from, to)
      .sort((a, b) => b.up - a.up)
      .flatMap((c) => {
        const half = c.name.length * 3.6 + 3;
        const y = drawn.y(heightAt(route, c.to)) - (small ? 7 : 9);
        /** By how much the road is higher than the name somewhere below it. */
        const hidden = (middle: number) => Math.max(0, ...Array.from({ length: 9 }, (_, i) => y - drawn.y(heightAt(route, from + ((middle + half * (i / 4 - 1)) / width) * (to - from))) + 4));
        // Above the top, or a bit beside it where another climb would be in the way.
        const spots = [0, -0.45, 0.45, -0.85, 0.85].map((d) => Math.min(width - half, Math.max(half, x(c.to) + d * half)));
        const free = spots.filter((middle) => !taken.some((t) => Math.abs(t.x - middle) < t.half + half && Math.abs(t.y - y) < 15));
        if (!free.length) return [];
        const best = free.reduce((a, b) => (hidden(b) < hidden(a) - 1 ? b : a));
        if (hidden(best) > 12) return [];
        taken.push({ x: best, y, half });
        return [{ name: c.name, x: best, y }];
      });
  }, [drawn]);
  const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => (s / (to - from)) * width >= 46) ?? 50;
  const ticks = small ? [] : Array.from({ length: Math.floor(to / step) - Math.ceil(from / step) + 1 }, (_, i) => (Math.ceil(from / step) + i) * step);
  const point = (e: PointerEvent) => {
    const box = (e.currentTarget as Element).getBoundingClientRect();
    onPoint?.(from + Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (to - from));
  };
  return (
    <div class="heights" ref={ref} style={{ height: `${height}px` }}>
      {drawn && (
        <svg width={width} height={height} role="img" aria-label={`Heights from km ${Math.round(from)} to km ${Math.round(to)}`} {...(onPoint ? { onPointerMove: point, onPointerDown: point, onPointerLeave: () => onPoint(null) } : {})}>
          <path class="heights-rest" d={drawn.whole} />
          {drawn.parts.map((p, i) => (
            <path key={i} d={p.d} fill={`var(--z${p.zone})`} />
          ))}
          {small && at !== null && <rect class="heights-done" x={0} y={0} width={Math.max(0, x(at))} height={plot} />}
          {labels.map((l) => (
            <text key={l.name + l.x} class="heights-name" x={l.x} y={l.y} text-anchor="middle">
              {l.name}
            </text>
          ))}
          {ticks.map((km) => (
            <text key={km} class="axis" x={Math.min(width - 2, x(km))} y={height - 6} text-anchor={x(km) < 12 ? 'start' : x(km) > width - 12 ? 'end' : 'middle'}>
              {km === ticks[0] ? `${km} km` : km}
            </text>
          ))}
          {at !== null && at >= from && at <= to && (
            <>
              <line class="heights-at" x1={x(at)} x2={x(at)} y1={drawn.y(heightAt(route, at))} y2={plot} />
              <circle class="map-dot" cx={x(at)} cy={drawn.y(heightAt(route, at))} r={6.5} />
            </>
          )}
        </svg>
      )}
    </div>
  );
}

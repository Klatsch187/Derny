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
  /** In pixels. Without it, the picture is as high as suits its width. */
  height?: number;
  /** The rider, or the place that somebody points at. */
  at?: number | null;
  onPoint?(km: number | null): void;
  /** During the ride: without kilometres, and what lies behind the rider is greyed out. */
  riding?: boolean;
}

/** Metres that the picture shows at least, so that a lake looks as flat as it is. */
const LEAST = 90;
const FOOT = 24;

/** The heights of a road, coloured by the watts that it is ridden with. */
export function RoadProfile({ route, from, to, parts, height: given, at = null, onPoint, riding = false }: Props) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  const head = riding ? 24 : 34;
  const foot = riding ? 0 : FOOT;
  const n = Math.max(2, Math.round(width / 2));
  const { heights, low, high } = useMemo(() => {
    const heights = Array.from({ length: n + 1 }, (_, i) => heightAt(route, from + ((to - from) * i) / n));
    return { heights, low: Math.min(...heights), high: Math.max(...heights) };
  }, [route, from, to, n]);
  const range = Math.max(LEAST, high - low);
  // On a phone on its side, half of the screen has to be enough.
  const full = given ?? Math.max(190, Math.min(300, width * 0.42, innerHeight * 0.5));
  /** Pixels to a metre of height. */
  const scale = ((full - foot - head) * 0.86) / range;
  // Around a lake nothing reaches the top, so the picture is lower.
  const height = given ?? Math.round(full - (range - (high - low)) * scale);
  const plot = height - foot;
  const x = (km: number) => ((km - from) / (to - from)) * width;
  const drawn = useMemo(() => {
    if (!width) return null;
    const y = (h: number) => plot - (full - foot - head) * 0.14 - (h - low) * scale;
    /** The ground between two places, `over` it by some pixels. */
    const area = (a: number, b: number, over = 0) => {
      const points = [a, ...heights.map((_, i) => from + ((to - from) * i) / n).filter((km) => km > a && km < b), b];
      return `M${x(a).toFixed(1)} ${plot}L${points.map((km) => `${x(km).toFixed(1)} ${(y(heightAt(route, km)) - over).toFixed(1)}`).join('L')}L${x(b).toFixed(1)} ${plot}Z`;
    };
    // On the ride grey is what lies behind, so nothing is drawn before the start and after the end.
    const [a, b] = riding ? [Math.max(from, Math.min(...parts.map((p) => p.from))), Math.min(to, Math.max(...parts.map((p) => p.to)))] : [from, to];
    return { y, area, start: a, whole: area(a, b), parts: runsOf(parts.filter((p) => p.to > from && p.from < to)).map((p) => ({ zone: p.zone, d: area(Math.max(from, p.from), Math.min(to, p.to)) })) };
  }, [route, from, to, parts, width, height]);
  const labels = useMemo(() => {
    if (!drawn) return [];
    const taken: { x: number; y: number; half: number }[] = [];
    return climbsIn(route, from, to)
      .sort((a, b) => b.up - a.up)
      .flatMap((c) => {
        const half = c.name.length * 3.6 + 3;
        // On the ride the road runs to the edges of the screen. The names keep away from them, and from the rider.
        const side = half + (riding ? 8 : 0);
        const y = drawn.y(heightAt(route, c.to)) - (riding ? 10 : 9);
        /** By how much the name has to go up, so that no road close by runs through it. */
        const lift = (middle: number) => Math.max(0, ...Array.from({ length: 25 }, (_, i) => y - drawn.y(heightAt(route, from + ((middle + half * (i / 12 - 1)) / width) * (to - from))) + 5));
        // Above the top, or a bit beside it where another climb would be in the way.
        const spots = [0, -0.45, 0.45, -0.85, 0.85].map((d) => {
          const middle = Math.min(width - side, Math.max(side, x(c.to) + d * half));
          const up = lift(middle);
          return { x: middle, y: y - up, up };
        });
        const free = spots.filter((p) => p.up < (plot - head) * 0.3 && !taken.some((t) => Math.abs(t.x - p.x) < t.half + half && Math.abs(t.y - p.y) < 15));
        if (!free.length) return [];
        const best = free.reduce((a, b) => (b.up < a.up - 1 ? b : a));
        taken.push({ x: best.x, y: best.y, half });
        return [{ name: c.name, x: best.x, y: best.y, top: c.to }];
      });
  }, [drawn]);
  const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => (s / (to - from)) * width >= 46) ?? 50;
  const ticks = riding ? [] : Array.from({ length: Math.floor(to / step) - Math.ceil(from / step) + 1 }, (_, i) => (Math.ceil(from / step) + i) * step);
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
          {riding && at !== null && at > drawn.start && <path class="heights-done" d={drawn.area(drawn.start, at, 1)} />}
          {labels.map((l) => (
            <text key={l.name + l.x} class="heights-name" data-done={riding && at !== null && l.top < at ? '' : undefined} x={l.x} y={l.y} text-anchor="middle">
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
              <circle class="heights-dot" cx={x(at)} cy={drawn.y(heightAt(route, at))} r={6.5} />
            </>
          )}
        </svg>
      )}
    </div>
  );
}

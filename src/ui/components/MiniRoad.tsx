import { useMemo } from 'preact/hooks';
import { heightAt, type Route } from '../../lib/route/road';
import { runsOf, type Run } from './runs';

/** The heights of a road for lists, as large as a small lap. */
export function MiniRoad({ route, parts, width = 104, height = 60 }: { route: Route; parts: Run[]; width?: number; height?: number }) {
  const drawn = useMemo(() => {
    const [from, to] = [parts[0]!.from, parts.at(-1)!.to];
    const n = width / 2;
    const all = Array.from({ length: n + 1 }, (_, i) => heightAt(route, from + ((to - from) * i) / n));
    const low = Math.min(...all);
    const range = Math.max(180, Math.max(...all) - low);
    const point = (km: number) => `${(((km - from) / (to - from)) * width).toFixed(1)} ${(4 + (1 - (heightAt(route, km) - low) / range) * (height - 13)).toFixed(1)}`;
    return runsOf(parts).map((r) => {
      const inside = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n).filter((km) => km > r.from && km < r.to);
      const x = (km: number) => (((km - from) / (to - from)) * width).toFixed(1);
      return { zone: r.zone, d: `M${x(r.from)} ${height}L${[r.from, ...inside, r.to].map(point).join('L')}L${x(r.to)} ${height}Z` };
    });
  }, [route, parts, width, height]);
  return (
    <svg class="mini mini-road" width={width} height={height} aria-hidden="true">
      {drawn.map((r, i) => (
        <path key={i} d={r.d} fill={`var(--z${r.zone})`} />
      ))}
    </svg>
  );
}

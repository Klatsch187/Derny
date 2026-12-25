import { useRef, useState } from 'preact/hooks';

/** Clean, round tick values covering a range. */
export function ticks(min: number, max: number, about: number): number[] {
  const span = max - min || 1;
  const raw = span / Math.max(1, about);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => span / s <= about + 0.5) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/** An SVG path through points, broken where a value is missing. */
export function polyline(points: ([number, number] | null)[]): string {
  let d = '';
  let pen = false;
  for (const p of points) {
    if (!p) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    pen = true;
  }
  return d;
}

/**
 * The hover position on a chart, as an index into its data. Follows mouse, touch and arrow keys.
 * `toIndex` turns an x coordinate into the nearest index.
 */
export function useCrosshair(count: number, toIndex: (x: number) => number) {
  const [at, setAt] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const move = (e: PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    setAt(Math.min(count - 1, Math.max(0, toIndex(e.clientX - box.left))));
  };
  const props = {
    ref,
    tabIndex: 0,
    onPointerMove: move,
    onPointerDown: move,
    onPointerLeave: () => setAt(null),
    onBlur: () => setAt(null),
    onKeyDown: (e: KeyboardEvent) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const step = e.shiftKey ? Math.max(1, Math.round(count / 20)) : 1;
      setAt((i) => Math.min(count - 1, Math.max(0, (i ?? (d > 0 ? -1 : count)) + d * step)));
    },
  };
  return [at === null ? null : Math.min(at, count - 1), props] as const;
}

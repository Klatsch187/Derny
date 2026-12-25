import { clock } from '../format';

/** Time per zone: one bar each, labelled, longest first in reading order of effort. */
export function ZoneBars({ seconds, label, range }: { seconds: number[]; label(zone: number): string; range?(zone: number): string }) {
  const total = seconds.reduce((a, b) => a + b, 0) || 1;
  const top = Math.max(...seconds, 1);
  return (
    <ol class="zonebars">
      {seconds.map((s, i) => (
        <li key={i}>
          <span class="zonebars-name">
            {label(i + 1)}
            {range && <small class="faint">{range(i + 1)}</small>}
          </span>
          <span class="zonebars-track">
            <i style={{ width: `${(s / top) * 100}%`, background: `var(--z${i + 1})` }} />
          </span>
          <span class="zonebars-value tnum">
            {clock(s)}
            <small class="faint">{Math.round((s / total) * 100)}%</small>
          </span>
        </li>
      ))}
    </ol>
  );
}

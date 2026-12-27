import { hours } from '../format';

/** Time per zone, one bar each. Zones without any are left out. */
export function ZoneBars({ seconds, label }: { seconds: number[]; label(zone: number): string }) {
  const top = Math.max(...seconds, 1);
  return (
    <ol class="zonebars">
      {seconds.map(
        (s, i) =>
          s >= 5 && (
            <li key={i}>
              <span>{label(i + 1)}</span>
              <span class="zonebars-track">
                <i style={{ width: `${(s / top) * 100}%`, background: `var(--z${i + 1})` }} />
              </span>
              <b>{s < 60 ? `${Math.round(s)} s` : hours(s)}</b>
            </li>
          ),
      )}
    </ol>
  );
}

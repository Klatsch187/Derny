import type { ComponentChildren } from 'preact';

type Fact = readonly [value: string | number | null | undefined | false, label: ComponentChildren];

/** Numbers with a word or two below each. Those without a value are left out. */
export function Facts({ list }: { list: Fact[] }) {
  const shown = list.filter(([v]) => v !== null && v !== undefined && v !== false && v !== '');
  if (!shown.length) return null;
  return (
    <dl class="facts">
      {shown.map(([value, label], i) => (
        <div key={i}>
          <dd class="num tnum">{value}</dd>
          <dt>{label}</dt>
        </div>
      ))}
    </dl>
  );
}

/** Second-order numbers: there when somebody wants them. */
export const Fold = ({ title, children }: { title: string; children: ComponentChildren }) => (
  <details class="fold">
    <summary>{title}</summary>
    {children}
  </details>
);

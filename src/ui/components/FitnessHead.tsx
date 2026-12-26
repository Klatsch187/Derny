import type { ComponentChildren } from 'preact';
import { href } from '../router';

const TABS = [
  { to: '/fitness', name: 'Fitness' },
  { to: '/fitness/races', name: 'Races' },
  { to: '/fitness/body', name: 'Body' },
] as const;

export function FitnessHead({ at, children }: { at: (typeof TABS)[number]['name']; children?: ComponentChildren }) {
  return (
    <div class="head">
      <h1>{at}</h1>
      <nav class="choice" aria-label="Fitness">
        {TABS.map((t) => (
          <a key={t.to} href={href(t.to)} aria-current={t.name === at ? 'page' : undefined}>
            {t.name}
          </a>
        ))}
      </nav>
      {children}
    </div>
  );
}

import type { ComponentChildren } from 'preact';

/** The pages that say how Derny works: a few lines each, with their sources. */

export const Src = ({ to, children }: { to: string; children: string }) => (
  <a href={to} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

export const Part = ({ title, children }: { title: string; children: ComponentChildren }) => (
  <section>
    <h2>{title}</h2>
    <ul class="lines">{children}</ul>
  </section>
);

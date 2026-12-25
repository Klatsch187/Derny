import { signal } from '@preact/signals';

const read = () => location.hash.replace(/^#/, '') || '/';

/** The current path, like `/workouts/abc/edit`. Kept in the hash so the app runs from any folder. */
export const path = signal(typeof location === 'undefined' ? '/' : read());

if (typeof addEventListener !== 'undefined') {
  addEventListener('hashchange', () => {
    path.value = read();
    scrollTo(0, 0);
  });
}

export const go = (to: string, replace = false) => {
  if (replace) location.replace(`#${to}`);
  else location.hash = to;
};
export const href = (to: string) => `#${to}`;

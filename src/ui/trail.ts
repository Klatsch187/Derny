import { effect } from '@preact/signals';
import { useLayoutEffect } from 'preact/hooks';
import { go, path } from './router';

/**
 * Steps that belong together, like the questions before a plan. Every step is a page of its own, so the back button
 * goes one step back. Once they are done, all of them leave the browser's history at once: from the finished plan,
 * back doesn't lead into old questions.
 */

const STEPS = /^\/plan\/setup\//;
let depth = 0;

if (typeof history !== 'undefined') effect(() => void (STEPS.test(path.value) || (depth = 0)));

/** Call on every page that is a step. */
export function useStep() {
  useLayoutEffect(() => {
    const known = (history.state as { depth?: number } | null)?.depth;
    if (known) depth = known;
    else history.replaceState({ depth: ++depth }, '');
  }, []);
}

/** One step back, or to a page if this is the first one. */
export function stepBack(to: string) {
  if (depth > 1) history.back();
  else go(to);
}

/** Leaves the steps for the page they started from. */
export function finishSteps(to: string) {
  const n = depth;
  if (n) history.go(-n);
  else go(to, true);
}

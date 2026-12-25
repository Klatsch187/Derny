import { seqText, stepText } from './format';
import type { Node, Step } from './types';

/** Turns a long list of steps from an imported file into `5x …` lines where it repeats itself. */
export function fold(steps: Step[]): Node[] {
  const keys = steps.map(stepText);
  const out: Node[] = [];
  let i = 0;
  while (i < steps.length) {
    let best = { len: 0, reps: 1, saved: 0 };
    for (let len = 1; len <= 8 && i + len * 2 <= steps.length; len++) {
      let reps = 1;
      while (i + (reps + 1) * len <= steps.length && keys.slice(i, i + len).every((k, j) => k === keys[i + reps * len + j])) reps++;
      const saved = (reps - 1) * len;
      if (reps > 1 && saved > best.saved) best = { len, reps, saved };
    }
    if (best.len) {
      out.push({ kind: 'repeat', count: best.reps, items: steps.slice(i, i + best.len) });
      i += best.len * best.reps;
    } else {
      out.push(steps[i]!);
      i++;
    }
  }
  return out;
}

/** One line per step or repeat. */
export const foldedText = (steps: Step[]) =>
  fold(steps)
    .map((n) => seqText([n]))
    .join('\n');

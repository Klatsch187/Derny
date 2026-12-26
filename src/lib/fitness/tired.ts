import { addDays } from '../metrics/form';
import { mean } from '../metrics/power';
import { readiness } from '../metrics/ready';
import type { BodyEntry } from '../store/types';
import type { Fitness } from './learn';

export interface Tired {
  /** The body asks for easy days. One sign alone doesn't say that. */
  tired: boolean;
  /** Whether it is about the last days, not only about this morning. */
  lasting: boolean;
  text: string;
}

/** Beats per minute above usual in the last rides, and points harder than expected, from which on they are a sign. */
const FASTER = 4;
const HARDER = 1.2;
/** Rides with a heart rate before that, so that there is something usual to compare with. */
const BEFORE = 3;

/**
 * Looks for signs of tiredness in the last week: the heart at a given power, how hard the rides felt, and the
 * morning numbers. Each of them is off now and then for no reason, so it takes two, as in the study by Nuuttila and
 * others (2022), in which training was cut by a quarter when two of three signs pointed that way.
 */
export function tiredness(f: Fitness, list: BodyEntry[], today: string, dayOf: (at: number) => string): Tired | null {
  const since = addDays(today, -7);
  const recent = f.lessons.filter((l) => l.id && dayOf(l.at) >= since && dayOf(l.at) <= today);
  const signs: string[] = [];
  const hearts = recent.flatMap((l) => (l.heart === undefined ? [] : [l.heart])).slice(-3);
  const usual = f.lessons.filter((l) => l.heart !== undefined).length - hearts.length >= BEFORE;
  if (usual && hearts.length >= 2 && mean(hearts) >= FASTER) signs.push('your heart beats faster than usual at the same watts');
  const felt = recent.flatMap((l) => (l.felt === undefined ? [] : [l.felt])).slice(-3);
  if (felt.length >= 2 && mean(felt) >= HARDER) signs.push('your last rides felt harder than they should have');
  const heavy = recent.at(-1)?.tired;
  if (heavy) signs.push('your heart was slow and your legs were heavy');
  const lasting = signs.length;
  const morning = readiness(list, today);
  if (morning?.tired) return { tired: true, lasting: lasting > 0, text: lasting ? `${morning.text} And ${signs[0]}.` : morning.text };
  if (morning?.low) signs.push('your HRV is below its usual range');
  if (!signs.length) return null;
  const text = signs.join(', and ');
  return { tired: signs.length >= 2 || !!heavy, lasting: lasting > 0, text: `${text[0]!.toUpperCase()}${text.slice(1)}.` };
}

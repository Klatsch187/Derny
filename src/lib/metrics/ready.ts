import type { BodyEntry } from '../store/types';
import { addDays } from './form';
import { mean } from './power';

/** The rider's own usual range: the middle two thirds of the last two months, without the newest value. */
export function usualRange(values: number[]): [number, number] | null {
  const past = values.slice(0, -1).slice(-60);
  if (past.length < 10) return null;
  const m = mean(past);
  const sd = Math.sqrt(mean(past.map((v) => (v - m) ** 2)));
  return [m - sd, m + sd];
}

export interface Readiness {
  /** The body asks for an easy day. */
  tired: boolean;
  /** HRV is below the usual range. */
  low?: boolean;
  text: string;
}

/** What this morning's numbers say about today, or null without fresh ones. */
export function readiness(list: BodyEntry[], today: string): Readiness | null {
  const last = (k: 'hrv' | 'restingHr') => {
    const all = list.filter((b) => b[k] !== undefined);
    const newest = all.at(-1);
    return newest ? { date: newest.date, value: newest[k]!, range: usualRange(all.map((b) => b[k]!)) } : null;
  };
  const hrv = last('hrv');
  const rest = last('restingHr');
  if (!hrv?.range || hrv.date < addDays(today, -1)) return null;
  const low = hrv.value < hrv.range[0];
  const high = hrv.value > hrv.range[1];
  const pulse = !!rest?.range && rest.date === hrv.date && rest.value > rest.range[1];
  if (low && pulse) return { tired: true, text: 'HRV is below and resting heart rate above your usual range. An easy day would fit well.' };
  if (low) return { tired: false, low, text: 'HRV is below your usual range. One low morning says little; keep an eye on tomorrow.' };
  if (pulse) return { tired: false, text: 'Resting heart rate is above your usual range, HRV is normal. See how the warm-up feels.' };
  return { tired: false, text: high ? 'HRV is above your usual range. Train as planned.' : 'HRV and resting heart rate are in your usual range. Good to train as planned.' };
}

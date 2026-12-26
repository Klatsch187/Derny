import { easyRide, longRide, recoveryRide } from './bike';
import { goalOf } from './goals';
import { easyRun, longRun, swim } from './land';
import { isLegs, legDay } from './strength';
import type { Content, PlanInput, Session, StyleId } from './types';

const five = (x: number) => Math.round(x / 5) * 5;

/** A gentler version of a training, for days when the body asks for one. */
export function eased(s: Session, input: PlanInput, style: StyleId, walk: number | null): Content | null {
  const goal = goalOf(input);
  const long = s.role.startsWith('long');
  const hard = s.effort >= 6;
  const minutes = five(s.minutes * (long ? 0.6 : hard ? 0.75 : 0.65));
  const part = (): Omit<Content, 'rung'> | null => {
    if (s.sport === 'bike') return long ? longRide(minutes, 'base', goal, style) : hard ? easyRide(Math.max(30, Math.min(60, minutes)), 0, style) : recoveryRide(Math.max(20, minutes));
    if (s.sport === 'run') return long ? longRun(input, Math.max(20, minutes), walk, 'base', goal) : easyRun(input, Math.max(20, Math.min(40, minutes)), walk, false);
    if (s.sport === 'swim') return swim(input, Math.max(25, minutes), 'technique', 1, goal);
    if (isLegs(s) && s.effort > 5) return legDay(s.minutes, { light: 'rest', peak: false, first: false });
    return null;
  };
  const p = part();
  if (!p || (p.minutes >= s.minutes && p.effort >= s.effort)) return null;
  return { ...p, why: long ? 'Shorter than planned and easy all the way. It still counts.' : 'Easy today, so that the next hard one goes well.' };
}

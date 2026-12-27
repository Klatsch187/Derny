import { addDays, weekStart } from '../metrics/form';
import { daysBetween } from './build';
import { demanding, kindOf, type Item } from './instead';
import type { Made } from './now';
import type { Session } from './types';

/**
 * The best ride for right now, for as long as the rider has. The rules, in this order:
 *
 * - Easy, if the body asks for it or if there is something hard today already.
 * - Easy late in the evening. Something hard that ends in the last hour before going to bed can cost sleep (Stutz and
 *   others, 2019).
 * - What the plan had this week and was left out, if it goes together with the days around, by the prices in instead.ts.
 * - Easy, if something hard was yesterday or comes tomorrow, or if the week has had enough hard days. The nervous
 *   system needs 24 to 48 hours after threshold work and 48 or more after harder work (Stanley and others, 2013).
 * - With a plan: easy, because the plan has its hard days already.
 * - Without a plan: a long ride if there is time for one and the last is a week ago, otherwise intervals. Those above
 *   threshold and those at threshold take turns, the first ones being short and sharp when there is little time.
 */

/** A training that was done or is planned. */
export interface Training extends Item {
  date: string;
  name: string;
  /** Rides only: seconds in each power zone. */
  zones?: number[];
}

export interface Moment {
  today: string;
  /** Minutes the rider has. */
  minutes: number;
  /** Something hard would end close to bedtime. */
  late: boolean;
  /** What was done in the last four weeks, the latest last. */
  done: Training[];
  /** What the plan still has, from today on. */
  ahead: Training[];
  /** What the body says, if it asks for rest. */
  tired: string | null;
  /** Fitness minus fatigue, or null while there is too little to go by. */
  form: number | null;
  /** The FTP is a guess, and no ride has said yet whether it is right. */
  unsure: boolean;
  /** How far the rider has got with each kind of intervals, and where to start with a new one. */
  levels: Record<string, number>;
  entry: number;
  plan: { light: boolean; hard: number } | null;
  /** Trainings of this week that were left out, and whether they go together with the days around today. */
  missed: { session: Session; good: boolean }[];
}

export interface Suggestion {
  /** A ride made for the moment, */
  made?: Made;
  /** or the ramp test, */
  test?: true;
  /** or a training of the plan that was left out. */
  session?: Session;
  because: string;
}

/** Hard days that seven days can take, unless the plan has more. */
const HARD_DAYS = 3;
/** Fitness minus fatigue below which only easy riding makes sense, and below which it should be less than all out. */
const WORN = -30;
const LOW = -20;
/** Days without any training after which the first ride isn't an all-out one, and without a long ride until it's time for one. */
const BREAK = 10;
const WEEK = 7;
/** Minutes a long ride takes at least. */
const LONG = 90;
/** Rides in four weeks from which on Derny knows a rider. */
const KNOWN = 4;
/** Minutes that are enough the day before something hard, after a break, and for a rider Derny doesn't know yet. */
const ENOUGH = 60;
/** How much longer than the longest one of the last four weeks a ride may be, in minutes. */
const MORE = 30;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayName = (key: string) => {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return DAYS[new Date(y, m - 1, d).getDay()]!;
};

interface Easy {
  because: string;
  /** Only to loosen the legs. */
  spin?: boolean;
  /** Hours of it are fine. */
  long?: boolean;
  /** It shouldn't get long. */
  short?: boolean;
  openers?: boolean;
  /** Nothing hard at all, not even what the plan is still waiting for. */
  firm?: boolean;
}

/** Why it should be easy now, or null if it can be hard. */
function easyBecause(m: Moment): Easy | null {
  const day = (n: number) => addDays(m.today, n);
  const was = (d: string) => m.done.findLast((x) => x.date === d && demanding(x));
  const comes = (d: string) => m.ahead.find((x) => x.date === d && demanding(x));
  const race = m.ahead.find((x) => x.kind === 'race' && x.date <= day(3));
  if (race) {
    const n = daysBetween(m.today, race.date);
    return { because: n === 0 ? 'Race day' : n === 1 ? 'Race tomorrow' : `Race in ${n} days`, openers: n > 0 && n < 3, spin: true, firm: true };
  }
  if (m.tired) return { because: m.tired, spin: true, firm: true };
  const now = was(m.today) ?? comes(m.today);
  if (now) return { because: `${now.name} today`, spin: true, firm: true };
  if (m.late) return { because: 'Late: easy is better for your sleep', short: true, firm: true };
  if (m.form !== null && m.form <= WORN) return { because: `Form −${Math.abs(Math.round(m.form))}`, firm: true };
  const before = was(day(-1));
  if (before) return { because: `${before.name} yesterday` };
  const next = comes(day(1));
  if (next && next.kind !== 'legs') return { because: `${next.name} tomorrow`, short: true };
  if (m.plan?.light) return { because: 'Light week' };
  // With a plan the week it was made for counts, otherwise the last seven days.
  const from = m.plan ? weekStart(m.today) : day(-6);
  const tough = [...m.done.filter((x) => x.date >= from), ...m.ahead.filter((x) => x.date < addDays(weekStart(m.today), 7))].filter((x) => demanding(x) && x.kind !== 'long');
  const hard = new Set(tough.map((x) => x.date)).size;
  if (hard >= Math.max(HARD_DAYS, m.plan?.hard ?? 0)) return { because: `${hard} hard days in a week`, long: true };
  return null;
}

/** What a ride was about, by its time in the zones. */
const about = (x: Training): 'above' | 'at' | null => {
  const z = x.zones;
  if (!z) return null;
  return (z[4] ?? 0) + (z[5] ?? 0) >= 240 ? 'above' : (z[3] ?? 0) >= 480 ? 'at' : null;
};

export function best(m: Moment): Suggestion {
  const rides = m.done.filter((x) => x.sport === 'bike');
  const longest = Math.max(0, ...rides.map((x) => x.minutes));
  // Somebody who has two hours but has never ridden longer than one starts with an hour and a half.
  const t = Math.min(m.minutes, Math.max(ENOUGH, longest + MORE));
  const easy = easyBecause(m);
  const ride = (kind: Made['kind'], because: string, minutes = t, level = m.levels[kind] ?? m.entry): Suggestion => ({ made: { kind, level, minutes }, because });
  const since = (test: (x: Training) => boolean) => {
    const last = m.done.findLast(test);
    return last ? daysBetween(last.date, m.today) : null;
  };
  const lastLong = since((x) => x.kind === 'long' && x.sport === 'bike');
  const noLong = (lastLong === null || lastLong >= WEEK) && !m.ahead.some((x) => x.kind === 'long' && x.sport === 'bike' && x.date < addDays(m.today, WEEK));
  const roll = (because: string, o: Pick<Easy, 'long' | 'short'> = {}) => (o.long && t >= LONG && noLong ? ride('long', because, t, 0) : ride('easy', because, o.short ? Math.min(t, ENOUGH) : t, Number(m.today.slice(-2)) % 3));

  if (easy?.openers) return ride('openers', easy.because, Math.min(t, 30), 0);
  if (easy?.spin) return ride('spin', easy.because, Math.min(t, 45), 0);

  const order = ['hard', 'long', 'test', 'easy'];
  const fits = ({ session: s, good }: Moment['missed'][number]) => {
    const kind = kindOf(s);
    if (kind === 'easy') return true;
    return !easy?.firm && good && m.minutes >= (kind === 'long' ? Math.max(45, s.minutes * 0.5) : kind === 'test' ? s.minutes : 20);
  };
  const missed = m.missed.filter(fits).map((x) => x.session).sort((a, b) => order.indexOf(kindOf(a)) - order.indexOf(kindOf(b)) || (a.date < b.date ? 1 : -1))[0];
  if (missed) return { session: missed, because: `Makes up for ${dayName(missed.date)}` };

  if (easy) return roll(easy.because, easy);
  if (m.unsure && t >= 25 && t <= 45) return { test: true, because: 'Your FTP is a guess' };
  if (m.plan) return roll('Extra to your plan', { long: true });

  const gap = since((x) => x.sport !== 'strength');
  const short = Math.min(t, ENOUGH);
  if (gap === null) return ride('tempo', 'A good first ride', short, 0);
  if (gap >= BREAK) return ride('tempo', `First one in ${gap} days`, short, 0);
  if (rides.length < KNOWN && m.entry === 0) return gap < 2 ? ride('easy', gap ? 'Rode yesterday' : 'Rode today', short, 0) : ride('tempo', 'Steady for the first rides', short, 0);
  if (t >= LONG && noLong) return ride('long', lastLong === null ? 'No long ride in 4 weeks' : `Last long ride ${lastLong} days ago`, t, 0);

  const hard = since((x) => demanding(x) && x.kind !== 'long');
  const because = hard === null ? 'No hard day in 4 weeks' : `Last hard day ${hard} days ago`;
  if (m.form !== null && m.form < LOW) return ride('sweetspot', `Form −${Math.abs(Math.round(m.form))}`);
  const last = m.done.findLast((x) => about(x) !== null);
  if (last && about(last) === 'above') return ride('threshold', because);
  const sharp = m.done.findLast((x) => about(x) === 'above');
  return ride(t < 45 || !sharp?.name.startsWith('30/15s') ? 'micro' : 'vo2', because);
}

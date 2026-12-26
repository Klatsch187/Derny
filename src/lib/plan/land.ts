import type { Goal } from './goals';
import type { Phase, PlanInput, Session } from './types';

/** Everything that doesn't happen on the trainer: swims, runs, strength and the day itself. */

export type Part = Pick<Session, 'name' | 'minutes' | 'load' | 'effort' | 'zone' | 'easy' | 'why' | 'steps'>;

/** Load per hour by how hard it felt, 1 to 10: the scale coaches use when there is no power meter. */
const PER_HOUR = [20, 30, 40, 50, 60, 70, 80, 100, 120, 140] as const;
export const loadFrom = (minutes: number, effort: number) => Math.round((minutes / 60) * PER_HOUR[Math.min(9, Math.max(0, Math.round(effort) - 1))]!);

const ZONE = [1, 1, 2, 2, 3, 3, 4, 5, 6, 6] as const;
export const zoneFrom = (effort: number) => ZONE[Math.min(9, Math.max(0, Math.round(effort) - 1))]!;

function part(name: string, minutes: number, effort: number, why: string, steps: string[], loadEffort = effort, hard = 0): Part {
  const m = Math.round(minutes);
  return { name, minutes: m, effort, why, steps, zone: zoneFrom(effort), load: loadFrom(m, loadEffort), easy: Math.round(m - hard) };
}

const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

/* ---------- running ---------- */

/** Pace in seconds per km that could be held for an hour, from a 10 km time (Riegel's formula). */
export function thresholdPace(run10k: number): number {
  const km = 10 * (3600 / run10k) ** (1 / 1.06);
  return 3600 / km;
}

type Effort = 'easy' | 'steady' | 'threshold' | 'fast';
const PACE: Record<Effort, [number, number]> = { easy: [1.38, 1.22], steady: [1.17, 1.1], threshold: [1.03, 1], fast: [0.96, 0.92] };
const FEEL: Record<Effort, string> = {
  easy: 'easy enough to talk in full sentences',
  steady: 'steady, you can still say a short sentence',
  threshold: 'hard but controlled, a few words at most',
  fast: 'very hard, no talking',
};

const how = (i: PlanInput, e: Effort) => {
  if (!i.run10k) return FEEL[e];
  const t = thresholdPace(i.run10k);
  return `${clock(t * PACE[e][0])} to ${clock(t * PACE[e][1])} per km, ${FEEL[e]}`;
};

/** New runners alternate running and walking, with a little more running every week. */
const WALKS = [[1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [8, 2], [10, 1]] as const;
export const WALK_MINUTES = 30;

/** Where someone who hasn't run much lately starts, or null for runners. */
export const firstWalk = (longRun: number): number | null => (longRun < 5 ? 0 : longRun < 15 ? 2 : longRun < 25 ? 4 : null);
export const nextWalk = (stage: number | null): number | null => (stage === null || stage + 1 >= WALKS.length ? null : stage + 1);

function runAndWalk(minutes: number, stage: number): Part {
  const [run, walk] = WALKS[stage]!;
  const n = Math.max(1, Math.floor((minutes - 8) / (run + walk)));
  const left = minutes - 5 - n * (run + walk);
  return part('Run and walk', minutes, 4, 'Walking in between lets your tendons and bones get used to it. They need longer than your lungs.', ['5 min brisk walk', `${n > 1 ? `${n} times ` : ''}${run} min easy run, ${walk} min walk`, `${left} min walk`], 3);
}

export function easyRun(i: PlanInput, minutes: number, walk: number | null, strides: boolean): Part {
  const m = Math.round(minutes);
  if (walk !== null) return runAndWalk(m, walk);
  const name = strides ? 'Easy run, strides' : 'Easy run';
  const steps = strides ? [`${m - 8} min ${how(i, 'easy')}`, '6 times 20 s fast and relaxed, 60 s walk or jog'] : [`${m} min ${how(i, 'easy')}`];
  return part(name, m, 3, strides ? 'Easy running plus a few seconds of good form at speed.' : 'Easy running makes your legs robust. Slower is fine.', steps, 4);
}

export function longRun(i: PlanInput, minutes: number, walk: number | null, phase: Phase, goal: Goal): Part {
  const m = Math.round(minutes);
  if (walk !== null) return runAndWalk(m, walk);
  const raceBlock = i.running === 'yes' && goal.event && phase === 'peak' && m >= 60 ? Math.round((m * 0.3) / 5) * 5 : 0;
  const steps = raceBlock ? [`${m - raceBlock - 10} min ${how(i, 'easy')}`, `${raceBlock} min at race effort: ${goal.race.percent < 75 ? 'only a little faster than easy' : how(i, 'steady')}`, '10 min easy'] : [`${m} min ${how(i, 'easy')}`];
  if (m >= 90) steps.push('Take something to drink and a gel or two along');
  return part('Long run', m, 4, 'The run that prepares you for the distance. It grows by a tenth at most, because big jumps are what injures runners.', steps, raceBlock ? 5 : 4, raceBlock);
}

/** [repetitions, minutes, minutes of easy jogging between them] */
const RUN_THRESHOLD = [[3, 5, 2], [4, 5, 2], [3, 8, 2], [4, 7, 2], [3, 10, 3], [2, 15, 3], [4, 10, 3]] as const;
const RUN_FAST = [[5, 2, 2], [6, 2, 2], [5, 3, 2], [6, 3, 2], [5, 4, 3], [6, 4, 3]] as const;
const RUN_RACE = [[2, 10, 2], [2, 15, 3], [3, 12, 2], [2, 20, 3], [3, 15, 3], [3, 20, 3]] as const;
/** For half an hour. */
const RUN_SMALL = { threshold: [2, 6, 2], fast: [4, 2, 2], race: [2, 7, 2] } as const;

export function hardRun(i: PlanInput, most: number, level: number, kind: 'threshold' | 'fast' | 'race'): Part {
  const list: readonly (readonly [number, number, number])[] = kind === 'fast' ? RUN_FAST : kind === 'race' ? RUN_RACE : RUN_THRESHOLD;
  const [warm, cool] = most < 40 ? [8, 4] : [12, 6];
  const fits = (x: readonly [number, number, number]) => x[0] * (x[1] + x[2]) <= most - warm - cool;
  const [n, w, r] = list.slice(0, level + 1).findLast(fits) ?? RUN_SMALL[kind];
  const m = warm + n * (w + r) + cool;
  const label = { threshold: 'Tempo run', fast: 'Fast intervals', race: 'Race pace run' }[kind];
  const effort = { threshold: 7, fast: 8, race: 6 }[kind];
  const why = { threshold: 'Raises the pace you can hold for an hour.', fast: 'Short, fast repetitions raise your ceiling.', race: 'Makes the pace of the day feel normal.' }[kind];
  return part(`${label} ${n} x ${w}`, m, effort, why, [`${warm} min easy, getting quicker`, `${n} times ${w} min ${how(i, kind === 'race' ? 'steady' : kind)}, ${r} min very easy`, `${cool} min easy`], effort - 2, n * w);
}

export const brickRun = (i: PlanInput, minutes: number): Part =>
  part('Run off the bike', minutes, 4, 'Straight after the ride, so that your legs learn to change over.', [`${minutes} min ${i.run10k ? how(i, 'easy') : 'easy, with short quick steps'}`, 'Start within ten minutes of getting off the bike']);

/* ---------- swimming ---------- */

/** Pace per 100 m that could be held for about 1500 m. */
export function swimPace(i: Pick<PlanInput, 'swim' | 'swim400'>): number {
  if (i.swim400) return (i.swim400 / 4) * 1.06;
  return i.swim < 200 ? 165 : i.swim < 800 ? 145 : i.swim < 1500 ? 130 : 118;
}

const round = (x: number, to: number) => Math.max(to, Math.round(x / to) * to);
/** Numbers of repetitions people can count in the water. */
const NICE = [3, 4, 5, 6, 8, 10, 12, 15, 16, 18, 20, 24, 30];
const nice = (n: number) => NICE.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));

export function swim(i: PlanInput, minutes: number, kind: 'technique' | 'intervals' | 'endurance', turn: number, goal: Goal): Part {
  const pace = swimPace(i);
  const m = Math.round(minutes);
  // About a sixth of the time goes into breaks.
  const total = round((m * 60 * 0.83 * 100) / pace, 100);
  const at = i.swim400 ? ` in ${clock(pace)} each` : ', hard but even';
  const beginner = i.swim < 200;
  if (beginner && kind !== 'technique' && turn < 6) kind = 'technique';
  if (kind === 'technique') {
    const drills = beginner ? 8 : 6;
    const rest = Math.max(100, total - 200 - drills * 50 - 100);
    const main = beginner ? `${nice(rest / 50)} x 50 m calm, 30 s rest` : turn % 2 && rest >= 600 ? `${nice(rest / 200)} x 200 m easy, 20 s rest` : `${nice(rest / 100)} x 100 m easy, 15 s rest`;
    return part(
      `Technique swim ${total}\u00a0m`,
      m,
      3,
      beginner ? 'In the water, technique beats fitness. A course or a coach helps more than any plan.' : 'Better technique is free speed.',
      ['200 m easy', `${drills} x 50 m drill, 20 s rest: ${['one arm', 'catch-up', 'side kick', 'fists closed'][turn % 4]}`, main, '100 m easy'],
      4,
    );
  }
  if (kind === 'intervals') {
    const rest = Math.max(400, total - 400);
    const size = [100, 200, 50, 300].filter((x) => rest / x >= 2.5)[turn % (rest >= 750 ? 4 : rest >= 500 ? 3 : 2)]!;
    const n = nice(rest / size);
    return part(`Swim ${n} x ${size}\u00a0m`, m, 7, 'Teaches you to hold your pace when it gets hard.', ['300 m easy with a few drills', `${n} x ${size} m${size === 100 ? at : i.swim400 ? `, ${clock((pace * size) / 100)} each` : ', hard but even'}, ${size >= 200 ? 25 : 15} s rest`, '100 m easy'], 6, (n * size * pace) / 6000);
  }
  const race = { sprint: 750, olympic: 1500, half: 1900, ironman: 3800 }[goal.id as 'sprint'] ?? 1500;
  const long = round(Math.min(race, total - 300, Math.max(i.swim, 200) * (1.1 + turn * 0.12)), 100);
  const left = Math.max(0, total - 300 - long);
  return part(`Endurance swim ${total}\u00a0m`, m, 5, 'Long and calm, to get used to the distance. In summer, do it in open water with others.', ['200 m easy', `${long} m without a break, calm and long strokes`, ...(left >= 200 ? [`${Math.round(left / 100)} x 100 m easy, 15 s rest`] : []), '100 m easy']);
}

/* ---------- strength ---------- */

export function strength(minutes: number, phase: Phase, turn: number): Part {
  // Nobody starts with heavy weights.
  const heavy = turn >= 4 && (phase === 'build' || phase === 'peak');
  const dose = heavy ? '3 x 5, heavy, 2 min rest' : '3 x 10, medium weight, 1 min rest';
  const a = [`Squat or leg press: ${dose}`, `Romanian deadlift: ${dose}`, `Calf raises, one leg: 3 x 12`, 'Side plank: 3 x 40 s each side'];
  const b = [`Split squat or step-up: ${dose}`, `Hip thrust or bridge: ${dose}`, `Calf raises, knees bent: 3 x 15`, 'Rowing or pull-down: 3 x 10', 'Plank: 3 x 45 s'];
  return part('Strength', minutes, 5, 'Two short sessions a week make you more economical and more robust.', ['5 min warm-up', ...(turn % 2 ? b : a), 'Stop if a joint hurts'], 3);
}

/* ---------- the day ---------- */

export function raceDay(i: PlanInput, goal: Goal): Part {
  const { swim: s, bike, run } = goal.race.parts;
  const p = goal.race.percent;
  const range = `${p - 4}% to ${p}% of FTP`;
  const steps: string[] = [];
  if (s) steps.push('Swim: start calmly, find feet to follow, breathe out under water');
  steps.push(`Ride: ${range}. ${bike > 100 ? 'The first half hour should feel too easy' : 'Settle in for five minutes, then hold it'}`);
  if (bike > 100) steps.push('Eat 60 to 90 g of carbohydrate an hour, as you practised, and drink to thirst');
  if (run) steps.push(p < 75 ? 'Run: easy to the halfway mark, walk through every aid station, then see what is left' : p < 87 ? 'Run: hold back for the first 5 km, then settle' : 'Run: controlled for the first kilometre, then everything');
  const minutes = s + bike + run;
  return { name: i.event || (goal.id === 'longride' ? `${i.km ?? 150} km ride` : goal.name), minutes, easy: 0, load: Math.round((bike / 60) * (p / 100) ** 2 * 100 + ((s + run) / 60) * (p < 75 ? 50 : p < 87 ? 65 : 85)), effort: p < 75 ? 8 : 9, zone: p <= 75 ? 2 : p <= 90 ? 3 : 4, why: 'All the work is done. Enjoy it.', steps };
}

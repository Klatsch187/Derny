import { describe, expect, it } from 'vitest';
import { facts, isHard, judge, option, recommend, suggestDate, USUAL } from '../../src/lib/plan/advise';
import { daysBetween, fill, firstDay, LEAST, nextRun, outline, weekday } from '../../src/lib/plan/build';
import { GOALS, goalOf, isTriathlon, STYLES } from '../../src/lib/plan/goals';
import { isLegs, strengthOf } from '../../src/lib/plan/strength';
import type { Muscles, PlanInput, Session, Strength, StyleId } from '../../src/lib/plan/types';
import { addDays, weekStart } from '../../src/lib/metrics/form';
import { expand, parseProgram } from '../../src/lib/workout/parse';

type Draft = Omit<Session, 'id'>;

const rider: PlanInput = { goal: 'ironman', date: '2027-07-04', days: [60, 90, 60, 90, 0, 300, 150], hours: 5, longRide: 90, longRun: 45, swim: 800, before: 'never', running: 'yes', strength: { legs: 1, other: 2, minutes: 60, sameDay: true }, ftpKnown: true };

/* ---------- many different riders ---------- */

/** Always the same "random" numbers. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WEEKS = [
  [60, 90, 60, 90, 0, 300, 150],
  [45, 60, 45, 60, 0, 90, 60],
  [0, 60, 0, 60, 0, 120, 60],
  [90, 120, 90, 120, 60, 360, 240],
  [60, 60, 60, 60, 60, 60, 60],
  [0, 45, 0, 45, 0, 0, 0],
  [30, 30, 30, 30, 30, 180, 180],
  [0, 0, 0, 0, 0, 240, 240],
  [120, 0, 120, 0, 120, 0, 240],
  [60, 75, 60, 75, 0, 180, 120],
  [0, 0, 75, 0, 0, 90, 0],
  [20, 50, 35, 65, 25, 110, 95],
];

interface Case {
  input: PlanInput;
  style: StyleId;
  today: string;
}

/** Every kind of strength training, and none for some. */
function lifting(roll: () => number): Strength {
  const one = <T,>(list: readonly T[]) => list[Math.floor(roll() * list.length)]!;
  const s: Strength = { legs: one([0, 0, 1, 1, 2, 2, 3]), other: one([0, 0, 1, 2, 3]), minutes: one([30, 60, 75]), sameDay: roll() < 0.6 };
  if (roll() < 0.2) s.fixed = Array.from({ length: 7 }, () => one<Muscles | null>([null, null, null, 'legs', 'other']));
  return s;
}

function someone(roll: () => number): Case {
  const one = <T,>(list: readonly T[]) => list[Math.floor(roll() * list.length)]!;
  const today = addDays('2026-12-26', Math.floor(roll() * 400));
  const goal = one(GOALS).id;
  const hours = one([0, 1, 2, 3, 4, 5, 6, 8, 10, 13]);
  const input: PlanInput = {
    goal,
    date: addDays(today, one([5, 9, 16, 23, 34, 50, 70, 84, 112, 140, 196, 250, 330]) + Math.floor(roll() * 7)),
    days: one(WEEKS),
    hours,
    longRide: one([0, 30, 60, 90, 120, 180, 240]),
    longRun: one([0, 0, 10, 20, 30, 45, 60, 90, 120]),
    swim: one([0, 50, 200, 500, 1000, 2000, 4000]),
    before: one(['never', 'once', 'often']),
    running: one(['yes', 'yes', 'yes', 'easy', 'no']),
    strength: lifting(roll),
    ftpKnown: roll() < 0.5,
  };
  if (goal === 'longride') input.km = one([60, 100, 150, 200, 300]);
  if (roll() < 0.5) (input.run10k = one([2400, 3000, 3600, 4200])), (input.swim400 = one([360, 480, 600]));
  return { input, style: one(STYLES).id, today };
}

const cases = (n: number, seed = 7): Case[] => {
  const roll = dice(seed);
  return Array.from({ length: n }, () => someone(roll));
};

const weekOf = (list: Draft[], start: string) => list.filter((s) => s.date >= start && s.date < addDays(start, 7));
/** Strength training comes on top, so its minutes don't count. */
const minutes = (list: Draft[]) => list.reduce((a, s) => a + (s.sport === 'strength' ? 0 : s.minutes), 0);
/** Strength training that keeps whole days for itself leaves few trainings, and a week of three can't be as even as one of six. */
const apart = (i: PlanInput) => {
  const s = strengthOf(i);
  return !s.sameDay && s.legs + s.other > 0;
};
const label = (c: Case) => `${c.input.goal} ${c.style} from ${c.today} to ${c.input.date}, ${JSON.stringify(c.input)}`;

const COUNT = Number(process.env.PLANS ?? 700);

/** Collects what is wrong, so that one run shows how often and where. */
function wrongs() {
  const list: string[] = [];
  return {
    unless: (ok: boolean, what: () => string) => void (ok || list.push(what())),
    none: () => {
      if (list.length) console.error(`${list.length} times, for example:\n${list.slice(0, Number(process.env.SHOW ?? 3)).join('\n')}`);
      expect(list.length).toBe(0);
    },
  };
}

describe('Plans for many different riders', () => {
  const all = cases(COUNT, Number(process.env.SEED ?? 7)).map((c) => {
    const o = outline(c.input, c.style, c.today);
    return { ...c, o, list: fill(c.input, c.style, o), goal: goalOf(c.input), name: label(c) };
  });

  it('stay inside the time there is and leave a day off', () => {
    const w = wrongs();
    for (const { input, o, list, goal, name } of all) {
      let last = '';
      for (const s of list) {
        w.unless(s.date >= last, () => `not sorted at ${s.date}: ${name}`);
        last = s.date;
        w.unless(s.date >= o.start && s.date <= addDays(weekStart(input.date), 6), () => `${s.date} outside the plan: ${name}`);
        w.unless(s.minutes >= 15, () => `${s.name} ${s.minutes} min: ${name}`);
      }
      for (const week of o.weeks) {
        const mine = weekOf(list, week.start);
        const used = new Set(mine.map((s) => s.date));
        // Whoever fixes a leg day for almost every day gets what they asked for.
        if (strengthOf(input).legs < 4) w.unless(new Set(mine.filter((s) => s.sport !== 'strength' || isLegs(s)).map((s) => s.date)).size <= 6, () => `no day off in ${week.start}: ${name}`);
        for (const d of used) {
          const today = mine.filter((s) => s.date === d);
          if (today.some((s) => s.sport === 'race')) w.unless(today.length === 1, () => `something else on the day: ${name}`);
          else w.unless(minutes(today) <= input.days[weekday(d)]!, () => `${d} ${today.map((s) => `${s.name} ${s.minutes}`).join(' + ')} in ${input.days[weekday(d)]}: ${name}`);
        }
      }
      const races = list.filter((s) => s.sport === 'race').map((s) => s.date);
      w.unless(races.join() === (goal.event ? input.date : ''), () => `event on ${races.join()}: ${name}`);
    }
    w.none();
  });

  it('have rides that can be ridden', () => {
    const w = wrongs();
    const seen = new Set<string>();
    for (const { list, name } of all) {
      for (const s of list) {
        w.unless(!/\b1 x|undefined|NaN/.test(s.name), () => `${s.name}: ${name}`);
        w.unless(s.why.length > 0 && s.why.length < 36, () => `more than a few words: ${s.why}`);
        w.unless(s.load > 0 === !s.role.startsWith('upper') && s.easy >= 0 && s.easy <= s.minutes, () => `${s.name}, load ${s.load}, ${s.easy} of ${s.minutes} easy: ${name}`);
        if (s.sport !== 'bike') {
          w.unless(!!s.steps?.length && !/undefined|NaN|(^| )-\d/.test(s.steps.join(' ')), () => `${s.name}: ${s.steps?.join(' / ')}: ${name}`);
          continue;
        }
        if (seen.has(s.text!)) continue;
        seen.add(s.text!);
        const program = parseProgram(s.text!); // throws if something is wrong
        const seconds = expand(program).reduce((a, x) => a + (x.duration ?? 0), 0);
        w.unless(!!s.test || Math.abs(seconds / 60 - s.minutes) <= 1, () => `${s.minutes} min, really ${seconds / 60}: ${s.text}`);
      }
    }
    w.none();
  });

  it('grow gently', () => {
    const w = wrongs();
    for (const { input, o, list, name } of all) {
      let before = Math.max(input.hours * 60, LEAST);
      for (const week of o.weeks) {
        if (week.start < o.start || week.kind !== 'load') continue;
        const now = minutes(weekOf(list, week.start));
        w.unless(now <= Math.max(before * 1.17, before + (apart(input) ? 75 : 60)), () => `week ${week.start}: ${before} to ${now} min: ${name}`);
        before = Math.max(before, now);
      }
    }
    w.none();
  });

  it('never make a run much longer than the longest of the last 30 days', () => {
    const w = wrongs();
    for (const { input, o, list, name } of all) {
      const runs = [{ date: addDays(o.start, -1), minutes: input.longRun < 25 ? 30 : input.longRun }, ...list.filter((s) => s.sport === 'run')];
      runs.forEach((r, i) => {
        if (!i) return;
        const longest = Math.max(20, ...runs.slice(0, i).filter((x) => daysBetween(x.date, r.date) <= 30).map((x) => x.minutes));
        w.unless(r.minutes <= Math.max(longest * 1.1 + 0.5, longest + 1), () => `${r.date}: ${r.minutes} after ${longest} min: ${name}`);
      });
    }
    w.none();
  });

  it('have light weeks and come down before the event', () => {
    const w = wrongs();
    for (const { o, list, goal, name } of all) {
      o.weeks.forEach((week, i) => {
        if (week.kind !== 'rest' || !i) return;
        const last = o.weeks.slice(0, i).findLast((x) => x.kind === 'load' && x.start >= o.start);
        if (!last) return;
        const big = minutes(weekOf(list, last.start));
        const share = minutes(weekOf(list, week.start)) / big;
        w.unless(share >= 0.4 && share <= (big >= 300 ? 0.75 : 0.95), () => `light week ${week.start} is ${share.toFixed(2)} of ${big} min: ${name}`);
      });
      if (!goal.event || o.weeks.length < 6) return;
      const biggest = Math.max(...o.weeks.map((x) => minutes(weekOf(list, x.start).filter((s) => s.sport !== 'race'))));
      const last = list.filter((s) => s.sport !== 'race' && daysBetween(s.date, list.at(-1)!.date) <= 6);
      w.unless(biggest < 240 || minutes(last) / biggest <= 0.62, () => `last six days ${minutes(last)} of ${biggest} min: ${name}`);
      w.unless(!last.some((s) => s.effort >= 7), () => `something hard in the last six days: ${name}`);
    }
    w.none();
  });

  it('are mostly easy and spread the hard days', () => {
    const w = wrongs();
    const shares: Record<StyleId, number[]> = { steady: [], polarized: [], compact: [] };
    for (const { input, style, o, list, name } of all) {
      const work = list.filter((s) => s.sport !== 'race' && s.sport !== 'strength');
      const easy = work.reduce((a, s) => a + s.easy, 0) / minutes(work);
      if (work.length >= 8) {
        w.unless(easy >= (work.length / o.weeks.length < 3 ? 0.5 : apart(input) ? 0.55 : 0.6), () => `only ${easy.toFixed(2)} easy: ${name}`);
        if (minutes(work) / o.weeks.length >= 270) shares[style].push(easy);
      }
      for (const week of o.weeks) {
        const hard = weekOf(list, week.start).filter((s) => s.role.includes('hard') && s.effort >= 6);
        w.unless(hard.length <= 3, () => `${hard.length} hard trainings in ${week.start}: ${name}`);
        // With enough days to choose from, two hard ones of the same sport don't follow each other.
        if (style === 'compact' || input.days.filter((m) => m >= 45).length < 6 || apart(input)) continue;
        for (const a of hard) for (const b of hard) w.unless(daysBetween(a.date, b.date) !== 1 || a.sport !== b.sport, () => `${a.date} ${a.name}, then ${b.name}: ${name}`);
      }
    }
    w.none();
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(shares.steady)).toBeGreaterThan(0.8);
    expect(mean(shares.polarized)).toBeGreaterThan(mean(shares.steady));
    expect(mean(shares.compact)).toBeLessThan(mean(shares.steady));
  });

  it('raise fitness at a safe pace', () => {
    const w = wrongs();
    for (const { input, o, list, name } of all) {
      if (o.weeks.length < 8) continue;
      const gym = strengthOf(input);
      let fitness = (Math.max(1.5, input.hours) * 48 + gym.legs * gym.minutes) / 7;
      const byDay = new Map<string, number>();
      for (const s of list) if (s.sport !== 'race') byDay.set(s.date, (byDay.get(s.date) ?? 0) + s.load);
      const line: number[] = [];
      for (let d = weekStart(o.start); d <= input.date; d = addDays(d, 1)) {
        fitness += ((byDay.get(d) ?? 0) - fitness) / 42;
        if (weekday(d) === 6) line.push(fitness);
      }
      line.forEach((x, i) => {
        if (i) w.unless(x - line[i - 1]! <= 7.5, () => `fitness ${line[i - 1]!.toFixed(0)} to ${x.toFixed(0)} in week ${i}: ${name}`);
        if (i >= 4) w.unless((x - line[i - 4]!) / 4 <= 5, () => `fitness ${line[i - 4]!.toFixed(0)} to ${x.toFixed(0)} in four weeks until ${i}: ${name}`);
      });
    }
    w.none();
  });

  it('keep hard sessions away from tired legs', () => {
    const w = wrongs();
    const close = { hard: 0, all: 0 };
    for (const { input, o, list, goal, name } of all) {
      const gym = strengthOf(input);
      const on = (day: string) => list.filter((s) => s.date === day);
      for (const s of list.filter((x) => x.sport === 'strength')) {
        const same = on(s.date).filter((x) => x !== s);
        w.unless(!same.some((x) => x.sport === 'strength'), () => `strength twice on ${s.date}: ${name}`);
        w.unless(gym.sameDay || !same.length, () => `${s.date} should be for strength alone: ${name}`);
        if (gym.fixed) w.unless(gym.fixed[weekday(s.date)] === (isLegs(s) ? 'legs' : 'other'), () => `${s.name} on the wrong day, ${s.date}: ${name}`);
        if (goal.event) w.unless(daysBetween(s.date, input.date) > (isLegs(s) ? 10 : 6), () => `${s.name} ${daysBetween(s.date, input.date)} days before the event: ${name}`);
        if (!isLegs(s)) continue;
        const next = on(addDays(s.date, 1));
        w.unless(!next.some((x) => x.sport === 'run' && isHard(x)), () => `a fast run after the leg day on ${s.date}: ${name}`);
        w.unless(![...next, ...on(addDays(s.date, 2))].some((x) => x.test), () => `a test after the leg day on ${s.date}: ${name}`);
        // What is hard comes first on a day, everything easy after the legs.
        const hard = same.some((x) => x.role.includes('hard') || x.role.startsWith('long'));
        w.unless(!same.length || on(s.date).indexOf(s) === (hard ? on(s.date).length - 1 : 0), () => `${on(s.date).map((x) => x.name).join(', ')}: ${name}`);
        if (gym.fixed || gym.legs > 2) continue;
        close.all++;
        if (next.some((x) => x.sport === 'bike' && isHard(x))) close.hard++;
      }
      for (const week of o.weeks) {
        const mine = weekOf(list, week.start);
        const legs = mine.filter(isLegs).length;
        w.unless(legs <= (week.kind === 'load' && !(goal.event && week.phase === 'peak') ? gym.legs : 1), () => `${legs} leg days in ${week.start}: ${name}`);
        if (gym.legs < 4) w.unless(legs + mine.filter(isHard).length <= 4 || gym.legs > 3, () => `more than four hard sessions in ${week.start}: ${name}`);
      }
    }
    w.none();
    // Up to two leg days always find a better place than right before a hard ride.
    expect(close.all).toBeGreaterThan(3000);
    expect(close.hard / close.all).toBeLessThan(0.005);
  });

  it('keep all strength training that was asked for', () => {
    const w = wrongs();
    let weeks = 0;
    for (const { input, o, list, goal, name } of all) {
      const gym = strengthOf(input);
      const tests = list.filter((s) => s.test).map((s) => s.date);
      for (const week of o.weeks) {
        if (week.kind !== 'load' || week.start < o.start || (goal.event && daysBetween(week.start, input.date) < 18)) continue;
        const mine = weekOf(list, week.start).filter((s) => s.sport === 'strength');
        weeks++;
        w.unless(mine.filter((s) => !isLegs(s)).length === gym.other, () => `${week.start} has ${mine.map((s) => s.name).join(', ')}: ${name}`);
        if ((goal.event && week.phase === 'peak') || tests.some((t) => t >= week.start && t <= addDays(week.start, 8))) continue;
        w.unless(mine.filter(isLegs).length === gym.legs, () => `${week.start} has ${mine.map((s) => s.name).join(', ')}: ${name}`);
      }
    }
    w.none();
    expect(weeks).toBeGreaterThan(2000);
  });

  it('use the time they are given', () => {
    const w = wrongs();
    for (const { input, o, list, name } of all) {
      const loads = o.weeks.filter((x) => x.kind === 'load' && x.start >= o.start);
      if (loads.length < 6) continue;
      const week = loads.at(-1)!;
      // Strength training may take every day there is.
      if (!week.minutes) continue;
      const got = minutes(weekOf(list, week.start));
      w.unless(got / week.minutes >= (apart(input) ? 0.65 : 0.75), () => `${week.start} has ${got} of ${week.minutes} min: ${name}`);
    }
    w.none();
  });
});

describe('How the weeks grow', () => {
  it('starts today, or next Monday from Friday on', () => {
    expect(firstDay('2026-12-28', '2027-07-04')).toBe('2026-12-28'); // Monday
    expect(firstDay('2026-12-31', '2027-07-04')).toBe('2026-12-31'); // Thursday
    expect(firstDay('2026-12-26', '2027-07-04')).toBe('2026-12-28'); // Saturday
    expect(firstDay('2026-12-26', '2026-12-30')).toBe('2026-12-26'); // no time to wait
  });

  it('lets runs grow by a tenth at most', () => {
    expect(nextRun(150, 45)).toBe(49);
    expect(nextRun(150, 60)).toBe(65);
    expect(nextRun(150, 100)).toBe(110);
    expect(nextRun(62, 60)).toBe(60);
    expect(nextRun(33, 30)).toBe(33);
  });

  it('counts the light weeks back from the event', () => {
    const o = outline(rider, 'steady', '2026-12-26');
    expect(o.weeks.length).toBe(27);
    expect(o.weeks.map((w) => ({ load: '#', rest: '.', taper: 't', event: 'E' })[w.kind]).join('')).toBe('####.###.###.###.###.###ttE');
    expect(o.weeks.at(-1)!.phase).toBe('taper');
    expect(o.most / 60).toBeGreaterThan(12);
    expect(o.ride).toBe(300);
    expect(o.run).toBe(150);
  });

  it('gives new runners walking breaks first', () => {
    const input = { ...rider, goal: 'sprint' as const, date: '2027-04-04', longRun: 0, days: [45, 45, 45, 45, 0, 90, 60] };
    const runs = fill(input, 'steady', outline(input, 'steady', '2026-12-26')).filter((s) => s.sport === 'run');
    expect(runs[0]!.steps).toEqual(['5 min walk', '7 x 1 min easy run, 2 min walk', '4 min walk']);
    const through = runs.findIndex((s) => !s.name.startsWith('Run and walk'));
    expect(through).toBeGreaterThan(10);
    expect(runs.slice(through).every((s) => !s.name.startsWith('Run and walk'))).toBe(true);
  });

  it('keeps runners without hard runs if they want it easy, and without any if they can’t', () => {
    const easy = option({ ...rider, running: 'easy' }, 'steady', '2026-12-26');
    expect(easy.sessions.some((s) => s.role === 'run-hard')).toBe(false);
    expect(easy.sessions.some((s) => s.sport === 'run')).toBe(true);
    const none = option({ ...rider, running: 'no' }, 'steady', '2026-12-26');
    expect(none.sessions.some((s) => s.sport === 'run')).toBe(false);
  });

  it('starts with a test if the FTP is a guess, and tests again on the way', () => {
    const tests = (ftpKnown: boolean) => fill({ ...rider, ftpKnown }, 'steady', outline({ ...rider, ftpKnown }, 'steady', '2026-12-26')).filter((s) => s.test).map((s) => s.date);
    expect(tests(false)[0]! < '2027-01-04').toBe(true);
    expect(tests(true)[0]! > '2027-01-10').toBe(true);
    expect(tests(true).length).toBeGreaterThanOrEqual(2);
  });
});

describe('Advice', () => {
  const today = '2026-12-26';
  const say = (change: Partial<PlanInput>) => {
    const input = { ...rider, ...change };
    return judge(input, recommend(input).style, today);
  };

  it('says when a goal fits', () => {
    expect(say({}).fit).toBe('good');
    expect(say({}).instead).toBeUndefined();
    expect(say({ goal: 'ftp', date: '2027-02-28', days: [0, 60, 0, 60, 0, 120, 60], hours: 3 }).fit).toBe('good');
  });

  it('says what is missing when it doesn’t', () => {
    const busy = say({ days: [45, 60, 45, 60, 0, 90, 60] });
    expect(busy.fit).toBe('short');
    expect(busy.reasons.join(' ')).toMatch(/^Needs 12 h a week, you have .*Needs a long ride of 4 h, you have/s);
    expect(busy.later).toBeUndefined(); // more weeks don't help
    expect(busy.instead).toBeDefined();
    const soon = say({ date: '2027-03-21' });
    expect(soon.fit).toBe('short');
    expect(soon.reasons[0]).toMatch(/^Needs 12 h a week, .* is safe by then/);
    expect(soon.later!.date > '2027-03-21').toBe(true);
    expect(say({ running: 'no' }).headline).toBe('Not without running');
  });

  it('keeps its promises', () => {
    for (const c of cases(150, 21)) {
      const { style } = recommend(c.input);
      const v = judge(c.input, style, c.today);
      if (v.later) expect(judge({ ...c.input, date: v.later.date }, style, c.today).fit, label(c)).toBe(v.later.fit);
      if (v.instead) expect(judge({ ...c.input, goal: v.instead }, style, c.today).fit, label(c)).toBe('good');
      expect(v.reasons.join(' '), label(c)).not.toMatch(/undefined|NaN/);
    }
  });

  it('recommends by time and experience', () => {
    expect(recommend(rider).style).toBe('steady');
    expect(recommend({ ...rider, days: [45, 60, 45, 60, 0, 90, 60] }).style).toBe('compact');
    expect(recommend({ ...rider, before: 'often', hours: 11 }).style).toBe('polarized');
    expect(recommend({ ...rider, goal: 'fitness', days: [0, 45, 0, 45, 0, 0, 0] }).style).toBe('steady');
  });

  it('describes a plan by what is in it', () => {
    const { outline: o, sessions, facts: f } = option(rider, 'steady', today);
    expect(f).toEqual(facts(o, sessions));
    expect(f.to).toBe(Math.max(...o.weeks.map((w) => minutes(weekOf(sessions, w.start).filter((s) => s.sport !== 'race')))));
    expect(f.from).toBeLessThan(f.to);
    expect(f.easy).toBeGreaterThan(0.75);
  });

  it('suggests a Sunday far enough away, on every day of the week', () => {
    for (let i = 0; i < 7; i++) {
      const now = addDays(today, i);
      for (const g of GOALS) {
        const date = suggestDate(g, now);
        expect(weekday(date)).toBe(6);
        expect(daysBetween(now, date)).toBeGreaterThan(isTriathlon(g) ? 80 : 48);
        // A plan without an event has exactly as many weeks as it says.
        if (!g.event) expect(outline({ ...rider, goal: g.id, date }, 'steady', now).weeks.length).toBe(USUAL[g.id]);
      }
    }
  });
});

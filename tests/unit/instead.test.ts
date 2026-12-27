import { describe, expect, it } from 'vitest';
import { option } from '../../src/lib/plan/advise';
import { weekday } from '../../src/lib/plan/build';
import { fitted } from '../../src/lib/plan/fit';
import { goodToday, instead, kindOf, weekWith, type Around, type Item } from '../../src/lib/plan/instead';
import { isLegs, strengthOf } from '../../src/lib/plan/strength';
import type { Plan, PlanInput, Session, StyleId } from '../../src/lib/plan/types';
import { addDays, weekStart } from '../../src/lib/metrics/form';
import { expand, parseProgram } from '../../src/lib/workout/parse';
import { cases, label, wrongs } from './cases';

const planFor = (input: PlanInput, style: StyleId, today: string): Plan => {
  const o = option(input, style, today);
  return { id: 'p', input, style, weeks: o.outline.weeks, sessions: o.sessions.map((s, i) => ({ ...s, id: `s${i}` })), createdAt: 0, updatedAt: 0, from: o.outline.start };
};

/** Everything before today was done as planned. */
const on = (p: Plan, today: string, rest: Partial<Around> = {}): Around => {
  let n = 0;
  return {
    today,
    open: (s) => s.date >= today && !s.skipped,
    done: (day): Item[] => (day < today ? p.sessions.filter((s) => s.date === day).map((s) => ({ sport: s.sport, kind: kindOf(s), minutes: s.minutes })) : []),
    id: () => `new${n++}`,
    ...rest,
  };
};

const rider: PlanInput = { goal: 'ftp', date: '2027-03-21', days: [0, 60, 60, 60, 45, 120, 90], hours: 4, longRide: 90, longRun: 0, swim: 0, before: 'once', running: 'no', strength: { legs: 0, other: 0, minutes: 60, sameDay: true }, ftpKnown: true };
const plan = planFor(rider, 'steady', '2026-12-28');
const MONDAY = '2027-01-04';
const week = plan.sessions.filter((s) => s.date >= MONDAY && s.date < addDays(MONDAY, 7));
const say = (s: Session) => `${s.date.slice(5)} ${s.name} ${s.minutes}`;

describe('A ride in another length', () => {
  it('keeps the watts of its intervals and loses repetitions', () => {
    const s = week.find((x) => kindOf(x) === 'hard')!;
    expect(say(s)).toBe('01-05 Sweet spot 3 x 10 57');
    expect(fitted(s, 30, plan)).toMatchObject({ name: 'Sweet spot 2 x 7', minutes: 30 });
    expect(fitted(s, 30, plan)!.text).toContain('2x 7m 90%');
    expect(fitted(s, 45, plan)).toMatchObject({ name: 'Sweet spot 2 x 8' });
    // With more time there is easy riding after them.
    expect(fitted(s, 80, plan)).toMatchObject({ name: s.name, minutes: 80, rung: s.rung });
    expect(fitted(s, 15, plan)).toBeNull();
  });

  it('works for everything in all kinds of plans, and never takes longer than it may', () => {
    const w = wrongs();
    for (const c of cases(60, 21)) {
      const p = planFor(c.input, c.style, c.today);
      for (const s of p.sessions.filter((_, i) => i % 3 === 0)) {
        for (const m of [20, 30, 45, 60, 90, 120]) {
          const f = fitted(s, m, p);
          const name = () => `${s.name} ${s.minutes} in ${m}: ${f?.name} ${f?.minutes}, ${label(c)}`;
          if (!f) {
            w.unless(s.sport === 'race' || s.sport === 'strength' || !!s.test || (s.sport === 'swim' && m < 25), name);
            continue;
          }
          if (m <= s.minutes) w.unless(f.minutes <= m + 3, name);
          else w.unless(f.minutes <= Math.max(s.minutes * 1.5, s.minutes + 30) + 5, name);
          if (f.text) w.unless(Math.abs(expand(parseProgram(f.text)).at(-1)!.end / 60 - f.minutes) < 1, name);
        }
      }
    }
    w.none();
  });
});

describe('A training that falls out', () => {
  it('gets another day, makes others longer, or gets shorter', () => {
    expect(week.map(say)).toEqual(['01-05 Sweet spot 3 x 10 57', '01-07 Tempo 2 x 15 55', '01-09 Long ride 95', '01-10 Endurance, fast legs 50']);
    const hard = week.find((s) => kindOf(s) === 'hard')!;
    const list = instead(plan, hard, on(plan, hard.date));
    expect(list.length).toBeGreaterThan(1);
    expect(list.at(-1)).toMatchObject({ kind: 'short', changes: [{ after: { name: 'Sweet spot 2 x 7', date: hard.date, full: { name: hard.name } } }] });
    for (const o of list.slice(0, -1)) expect(o.changes.find((c) => c.before?.id === hard.id)!.after?.date).not.toBe(hard.date);
    // Wednesday has time, but the next hard ride is on Thursday. So there it can only be a short one that isn't hard.
    const wednesday = list.flatMap((o) => o.changes.flatMap((c) => (c.after?.date === '2027-01-06' ? [kindOf(c.after)] : [])));
    expect(wednesday).toContain('easy');
    expect(wednesday).not.toContain('hard');
  });

  it('puts the long ride in the place of an easy one', () => {
    const long = week.find((s) => kindOf(s) === 'long')!;
    const [first] = instead(plan, long, on(plan, long.date));
    expect(first!.kind).toBe('week');
    expect(first!.changes.map((c) => (c.after ? say(c.after) : `out ${c.before!.name}`))).toEqual([`01-10 Long ride ${long.minutes}`, `out ${week.at(-1)!.name}`]);
    const out = first!.sessions.find((s) => s.id === week.at(-1)!.id)!;
    expect(out).toMatchObject({ skipped: true, instead: true });
  });

  it('says so when nothing is better than leaving it out', () => {
    const last = week.at(-1)!;
    expect(kindOf(last)).toBe('easy');
    expect(instead(plan, last, on(plan, last.date)).filter((o) => o.kind !== 'short')).toEqual([]);
  });

  it('knows what the week has with and without it', () => {
    const s = week[0]!;
    const a = on(plan, s.date);
    const all = weekWith(plan, s, a);
    const less = weekWith(plan, s, a, true);
    expect(all.minutes).toBe(week.reduce((n, x) => n + x.minutes, 0));
    expect(all.minutes - less.minutes).toBe(s.minutes);
    expect(all.load - less.load).toBe(s.load);
  });

  it('can be made up for only when the days around allow it', () => {
    const hard = week.filter((s) => kindOf(s) === 'hard');
    const [one, two] = hard as [Session, Session];
    const without = (...list: Session[]): Plan => ({ ...plan, sessions: plan.sessions.map((s) => (list.some((x) => x.id === s.id) ? { ...s, skipped: true } : s)) });
    const done = (p: Plan, today: string) => on(p, today, { done: (day) => (day < today ? p.sessions.filter((s) => s.date === day && !s.skipped).map((s) => ({ sport: s.sport, kind: kindOf(s), minutes: s.minutes })) : []) });
    const p = without(one);
    expect(goodToday(p, one, done(p, addDays(two.date, -1)))).toBe(false); // the day before the other hard one
    expect(goodToday(p, one, done(p, addDays(two.date, 1)))).toBe(false); // and the day after it
    // On Sunday there is another ride. Without that one, it's a good day.
    expect(goodToday(p, one, done(p, '2027-01-10'))).toBe(false);
    const q = without(one, week.at(-1)!);
    expect(goodToday(q, one, done(q, '2027-01-10'))).toBe(true);
  });

  /** Every way out for many riders, on the day itself and some days ahead. */
  const all = cases(Number(process.env.PLANS ?? 700) / 5, Number(process.env.SEED ?? 5)).flatMap((c) => {
    const p = planFor(c.input, c.style, c.today);
    const some = p.sessions.filter((s, i) => s.sport !== 'race' && i % 7 === 0);
    return some.flatMap((s) =>
      [s.date, addDays(s.date, -2)].map((today) => {
        const a = on(p, today);
        return { c, p, s, today, a, list: instead(p, s, a) };
      }),
    );
  });

  it('finds something for most hard and long ones, and fewer for easy ones', () => {
    const share = (kinds: string[]) => {
      const mine = all.filter((x) => kinds.includes(kindOf(x.s)) && x.today === x.s.date);
      return mine.filter((x) => x.list.length).length / mine.length;
    };
    expect(share(['hard', 'long'])).toBeGreaterThan(0.65);
    expect(all.some((x) => x.list.some((o) => o.changes.some((c) => !c.before)))).toBe(true);
    expect(all.some((x) => !x.list.length)).toBe(true);
  });

  it('never breaks the week it is meant to save', () => {
    const w = wrongs();
    for (const { c, p, s, today, a, list } of all) {
      const start = weekStart(s.date);
      const name = (what: string) => () => `${what}: ${s.date} ${s.name} ${s.minutes} on ${today}, ${label(c)}`;
      w.unless(new Set(list.map((o) => o.kind)).size === list.length, name('twice the same'));
      const shorts = list.findIndex((o) => o.kind === 'short');
      w.unless(shorts < 0 || shorts === list.length - 1, name('the short one is not the last'));
      const planned = weekWith(p, s, a);
      for (const o of list) {
        const mine = o.changes.find((x) => x.before?.id === s.id);
        w.unless(!!mine, name('it is still there'));
        w.unless(o.kind === 'short' ? mine!.after!.date === s.date && mine!.after!.minutes < s.minutes : mine!.after?.date !== s.date, name(`${o.kind} on the same day`));
        w.unless(o.changes.length <= 6 && (o.kind !== 'move' || o.changes.length === 1) && (o.kind !== 'week' || [2, 3].includes(o.changes.length)), name(`${o.changes.length} changes in ${o.kind}`));
        w.unless(new Set(o.sessions.map((x) => x.id)).size === o.sessions.length, name('an id twice'));
        w.unless(o.sessions.every((x, i) => !i || o.sessions[i - 1]!.date <= x.date), name('not sorted'));
        w.unless(o.load <= planned.load * 1.05 + 5, name(`more load than planned: ${o.load} of ${planned.load}`));
        // Everything else is as it was, above all what is over.
        const touched = new Set(o.changes.map((x) => x.before?.id));
        for (const x of p.sessions) if (!touched.has(x.id) || x.date < today) w.unless(o.sessions.includes(x), name(`${x.name} on ${x.date} is gone`));
        // On the day of a hard ride and the day after it there is no other one, unless the plan already had them as close.
        const rides = (list: Session[]) => list.filter((x) => kindOf(x) === 'hard' && x.sport === 'bike' && !x.skipped && x.date >= start && x.date <= addDays(start, 9)).map((x) => x.date);
        const rows = (days: string[]) => days.reduce((n, d, i) => n + days.filter((e, k) => k > i && (e === d || e === addDays(d, 1))).length, 0);
        w.unless(rows(rides(o.sessions)) <= rows(rides(p.sessions)), name(`${o.kind} puts hard rides next to each other`));
        for (const { before, after } of o.changes) {
          if (!after) continue;
          w.unless(after.date >= today && after.date <= addDays(start, 9), name(`${after.date} is another week`));
          w.unless(!before || before.date >= start, name(`${before?.name} of the week before`));
          if (before && isLegs(before) && strengthOf(c.input).fixed && before.id !== s.id) w.unless(before.date === after.date, name('a fixed leg day moved'));
          if (before && after.minutes !== before.minutes) w.unless(!!after.full, name('forgets what it was'));
          const there = o.sessions.filter((x) => x.date === after.date && !x.skipped);
          const sum = there.filter((x) => x.sport !== 'strength').reduce((n, x) => n + x.minutes, 0);
          if (o.kind !== 'short' && after.sport !== 'strength') w.unless(sum <= c.input.days[weekday(after.date)]! + 5, name(`${sum} min on ${after.date}`));
          if (!strengthOf(c.input).sameDay && o.kind !== 'short' && (!before || before.date !== after.date)) w.unless(!(there.some((x) => x.sport === 'strength') && there.some((x) => x.sport !== 'strength')), name('strength keeps its days'));
          w.unless(!there.some((x) => x.sport === 'race'), name('something else on the day of the race'));
        }
      }
    }
    w.none();
  });

  it('leaves out today when it is late', () => {
    const s = week.find((x) => kindOf(x) === 'hard')!;
    const early = addDays(s.date, -1);
    for (const o of instead(plan, s, on(plan, early, { late: true }))) for (const c of o.changes) expect(c.after?.date).not.toBe(early);
  });
});

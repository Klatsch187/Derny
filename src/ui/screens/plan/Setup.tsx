import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { addDays, weekStart } from '../../../lib/metrics/form';
import { firstMonday, judge, lastDay, option, recommend, spell, USUAL, withArticle, type Option } from '../../../lib/plan/advise';
import { daysBetween } from '../../../lib/plan/build';
import { GOALS, goalOf, isTriathlon, styleOf, STYLES, type Goal } from '../../../lib/plan/goals';
import { adjustPlan, recentTraining, startPlan } from '../../../lib/plan/live';
import { todayKey } from '../../../lib/today';
import { goalShape, seasonWeeks, seasonZone } from '../../../lib/plan/shape';
import type { PlanInput, Session, StyleId } from '../../../lib/plan/types';
import { plan, profile } from '../../../lib/store/state';
import { NumberField } from '../../components/NumbersSheet';
import { MiniSeason, SeasonLap } from '../../components/Season';
import { MiniSession } from '../../components/SessionRow';
import { Stepper } from '../../components/Stepper';
import { MiniPlan } from '../../components/Velodrome';
import { WeekTime } from '../../components/WeekTime';
import { count, day, hours, longDay } from '../../format';
import { useSize } from '../../hooks';
import { IconLeft } from '../../icons';
import { go, href } from '../../router';
import { toast } from '../../toast';
import { finishSteps, stepBack, useStep } from '../../trail';
import { bandPath, lapPath, makeTrack } from '../../track';
import { beginPlan, chooseStyle, dropPlanDraft, edit, planDraft } from './draft';

const STEPS = ['goal', 'date', 'time', 'now', 'plan'] as const;
export type StepId = (typeof STEPS)[number];
export const isStep = (s: string | undefined): s is StepId => STEPS.includes(s as StepId);

/** Making a plan: a goal, a day, the time there is, where the rider stands, and then a choice of plans. */
export function Setup({ step }: { step: StepId }) {
  useStep();
  const d = planDraft.value;
  if (step === 'goal' || !d) return <GoalStep />;
  const goal = goalOf(d.input);
  const p = { input: d.input, goal };
  // Answers from long ago may have been overtaken by the calendar.
  const passed = d.input.date <= addDays(todayKey(), 2);
  return step === 'date' || passed ? <DateStep {...p} /> : step === 'time' ? <TimeStep {...p} /> : step === 'now' ? <NowStep {...p} /> : <PlanStep {...p} />;
}

interface StepProps {
  input: PlanInput;
  goal: Goal;
}

/* ---------- the frame ---------- */

/** One lap, five parts: how far the rider has got. */
function Progress({ n }: { n: number }) {
  const w = 74;
  const h = 34;
  const { bed, parts } = useMemo(() => {
    const t = makeTrack(w, h, 8);
    return { bed: `${lapPath(t, 7)}${lapPath(t, 0)}`, parts: STEPS.map((_, i) => bandPath(t, i / 5 + 0.012, (i + 1) / 5 - 0.012, () => 7)) };
  }, []);
  return (
    <svg width={w} height={h} role="img" aria-label={`Step ${n} of 5`}>
      <path d={bed} fill="var(--bank)" fill-rule="evenodd" />
      {parts.slice(0, n).map((d, i) => (
        <path key={i} d={d} fill={i === n - 1 ? 'var(--chalk)' : 'var(--chalk-3)'} />
      ))}
    </svg>
  );
}

function Frame({ step, title, lead, ready = true, children }: { step: StepId; title: string; lead?: ComponentChildren; ready?: boolean; children: ComponentChildren }) {
  const i = STEPS.indexOf(step);
  const adjust = planDraft.value?.adjust;
  return (
    <div class="setup">
      <div class="setup-head">
        <button class="icon-btn" onClick={() => stepBack(i > 1 ? `/plan/setup/${STEPS[i - 1]}` : '/plan')} aria-label="Back">
          <IconLeft />
        </button>
        <Progress n={i + 1} />
        {adjust && (
          <button
            class="link small"
            onClick={() => {
              dropPlanDraft();
              finishSteps('/plan');
            }}
          >
            Keep the plan as it is
          </button>
        )}
      </div>
      <div class="setup-title">
        <h1>{title}</h1>
        {lead && <p class="soft">{lead}</p>}
      </div>
      {children}
      {step !== 'plan' && (
        <div class="actions">
          <button class="btn btn-main" disabled={!ready} onClick={() => go(`/plan/setup/${STEPS[i + 1]}`)}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- 1: the goal ---------- */

export function GoalStep() {
  const choose = (g: Goal) => {
    beginPlan(g.id);
    go('/plan/setup/date');
  };
  return (
    <div class="setup setup-goals">
      <div class="setup-title">
        <h1>What are you training for?</h1>
        <p class="soft">Pick a goal. Derny asks when it is, how much time you have and where you are now, then recommends a plan and puts every session on a day.</p>
      </div>
      {(['Triathlon', 'Cycling'] as const).map((group) => (
        <section key={group}>
          <h2>{group}</h2>
          <ul class="rows">
            {GOALS.filter((g) => g.group === group).map((g) => (
              <li key={g.id}>
                <button class="row" onClick={() => choose(g)}>
                  <GoalLap goal={g} />
                  <span class="row-text">
                    <b>{g.name}</b>
                    <span class="soft">{g.about}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p class="small faint">
        <a href={href('/plan/about')}>How Derny plans</a>
      </p>
    </div>
  );
}

function GoalLap({ goal }: { goal: Goal }) {
  const segments = useMemo(() => goalShape(goal), [goal]);
  const p = goal.race.percent;
  return <MiniPlan segments={segments} ftp={200} zone={p > 90 ? 4 : p > 75 ? 3 : 2} />;
}

/* ---------- 2: the day ---------- */

const LENGTHS = [6, 8, 12, 16, 24];

function DateStep({ input, goal }: StepProps) {
  const today = todayKey();
  const min = addDays(today, 3);
  const max = addDays(today, 730);
  const weeks = Math.round(daysBetween(today, input.date) / 7);
  const valid = input.date >= min && input.date <= max;
  const usual = USUAL[goal.id];
  if (!goal.event) {
    return (
      <Frame step="date" title="How long should it go on?" lead={goal.id === 'ftp' ? 'Eight weeks are enough to feel a difference. The last ride is a test.' : 'You can always make a new plan afterwards.'}>
        <div class="choice choice-wide" role="group" aria-label="Weeks">
          {LENGTHS.map((n) => (
            <button key={n} aria-pressed={lastDay(n, today) === input.date} onClick={() => edit({ date: lastDay(n, today) })}>
              {n} weeks
            </button>
          ))}
        </div>
        <p class="soft">
          From {day(firstMonday(today))} to {day(input.date)}.
        </p>
      </Frame>
    );
  }
  return (
    <Frame step="date" title="When is it?" ready={valid}>
      <div class="grid-fields">
        <label class="field">
          <span>Day of the event</span>
          <input class="input" type="date" value={input.date} min={min} max={max} onInput={(e) => e.currentTarget.value && edit({ date: e.currentTarget.value })} />
        </label>
        {goal.id === 'longride' && <NumberField label="Distance" unit="km" value={input.km} min={30} max={500} onChange={(km) => km && edit({ km })} />}
        <label class="field">
          <span>Its name, if you like</span>
          <input class="input" value={input.event ?? ''} maxLength={40} onInput={(e) => edit({ event: e.currentTarget.value.trim() ? e.currentTarget.value : undefined })} />
        </label>
      </div>
      <p>
        {!valid
          ? input.date < min
            ? 'Pick a day that is at least three days away.'
            : 'Pick a day within the next two years.'
          : weeks < 2
            ? 'That is very soon. The plan can only bring you to the start rested.'
            : weeks >= usual
              ? `${weeks} weeks from now. Plenty of time to build up.`
              : weeks >= usual * 0.5
                ? `${weeks} weeks from now. Enough if you already train.`
                : `${weeks} weeks from now. That is short, and Derny will tell you what is still possible.`}
      </p>
    </Frame>
  );
}

/* ---------- 3: the time ---------- */

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function TimeStep({ input, goal }: StepProps) {
  const total = input.days.reduce((a, b) => a + b, 0) / 60;
  const { tight, good, most } = goal.hours;
  const it = lower(withArticle(goal.id));
  const long = goal.needs.bike[1];
  return (
    <Frame step="time" title="How much time do you have?" lead="Think of a normal week, not your best one. A plan you can keep beats a perfect one." ready={total >= 0.75}>
      <WeekTime days={input.days} onChange={(days) => edit({ days })} />
      <p>
        <b>{total ? `${spell(total * 60)} a week.` : 'No time yet.'}</b>{' '}
        {total < 0.75
          ? 'Pull up at least one day.'
          : total > most
            ? `More than ${it} needs, so the plan won’t use all of it.`
            : total >= good
              ? `Enough for ${it}.`
              : total >= tight
                ? `Possible for ${it}, but ${good} hours or more would be better.`
                : `Little for ${it}, which usually takes ${good} hours or more. Derny will show you what is possible.`}
        {total >= tight && long > 0 && Math.max(...input.days) < long && ` The long ride would need a day with ${spell(long)}.`}
      </p>
    </Frame>
  );
}

/* ---------- 4: where the rider is ---------- */

const SWIMS = [0, 50, 100, 200, 400, 600, 800, 1000, 1500, 2000, 3000, 4000];

function NowStep({ input, goal }: StepProps) {
  const tri = isTriathlon(goal);
  const known = recentTraining();
  const { ftp } = profile.value;
  const step = (k: 'longRide' | 'longRun', by: number, top: number) => (d: 1 | -1) => edit({ [k]: Math.min(top, Math.max(0, (Math.round(input[k] / by) + d) * by)) });
  const swimAt = SWIMS.findLastIndex((m) => m <= input.swim);
  return (
    <Frame
      step="now"
      title="Where are you now?"
      lead={known ? 'Filled in from your last four weeks in Derny. Add what you train without it.' : 'Think of the last four weeks. The plan starts there and grows from week to week.'}
    >
      <div class="tunes">
        <Stepper label="Training per week" value={input.hours ? `${input.hours} h` : 'none'} onStep={(d) => edit({ hours: Math.min(25, Math.max(0, (Math.round(input.hours * 2) + d) / 2)) })} />
        <Stepper label="Longest ride" value={input.longRide ? spell(input.longRide) : 'none'} onStep={step('longRide', 15, 480)} />
        {tri && input.running !== 'no' && <Stepper label="Longest run" value={input.longRun ? spell(input.longRun) : 'none'} onStep={step('longRun', 5, 240)} />}
        {tri && <Stepper label="Swim without a break" value={input.swim ? `${input.swim} m` : 'none'} onStep={(d) => edit({ swim: SWIMS[Math.min(SWIMS.length - 1, Math.max(0, swimAt + d))]! })} />}
      </div>
      {tri && (
        <Pick
          label="Can you run?"
          value={input.running}
          options={[
            ['yes', 'Yes'],
            ['easy', 'Only easy'],
            ['no', 'Not now'],
          ]}
          onPick={(running) => edit({ running })}
          hint={
            input.running === 'yes'
              ? 'If running hurts, pick “Not now” until someone has looked at it.'
              : input.running === 'easy'
                ? 'No fast runs, and the long run grows more slowly.'
                : 'The plan leaves running out and keeps you fit on the bike and in the water. When you can run again, adjust it: it then starts with walking breaks.'
          }
        />
      )}
      {goal.event && (
        <Pick
          label={goal.id === 'longride' ? 'Have you ridden that far before?' : 'Have you done this distance before?'}
          value={input.before}
          options={[
            ['never', 'Never'],
            ['once', 'Once'],
            ['often', 'More often'],
          ]}
          onPick={(before) => edit({ before })}
        />
      )}
      <Pick
        label={`Your FTP in Derny is ${ftp} W`}
        value={input.ftpKnown ? 'yes' : 'no'}
        options={[
          ['yes', 'I tested it lately'],
          ['no', 'It’s a guess'],
        ]}
        onPick={(v) => edit({ ftpKnown: v === 'yes' })}
        hint={input.ftpKnown ? undefined : 'Then the plan starts with a ramp test, so that every ride after it fits you.'}
      />
      <button class="switch" role="switch" aria-checked={input.strength} onClick={() => edit({ strength: !input.strength })}>
        <span>
          <b>Strength training</b>
          <small class="small soft">One or two short sessions a week, at home or in the gym</small>
        </span>
        <i />
      </button>
      {tri && (
        <details class="more">
          <summary>Add your times for exact paces</summary>
          <div class="grid-fields">
            {input.running === 'yes' && <TimeField label="10 km on foot" value={input.run10k} min={1500} max={6000} example="52:30" onChange={(run10k) => edit({ run10k })} />}
            <TimeField label="400 m in the water" value={input.swim400} min={220} max={1200} example="8:40" onChange={(swim400) => edit({ swim400 })} />
          </div>
        </details>
      )}
      <p class="small soft">
        If you have a heart, kidney or metabolic condition, or get chest pain, dizziness or unusual shortness of breath when you train, see a doctor before you start.
      </p>
    </Frame>
  );
}

function Pick<T extends string>({ label, value, options, onPick, hint }: { label: string; value: T; options: [T, string][]; onPick(v: T): void; hint?: string }) {
  return (
    <div class="pick">
      <h3>{label}</h3>
      <div class="choice" role="group" aria-label={label}>
        {options.map(([k, l]) => (
          <button key={k} aria-pressed={value === k} onClick={() => onPick(k)}>
            {l}
          </button>
        ))}
      </div>
      {hint && <p class="small soft">{hint}</p>}
    </div>
  );
}

/** "52:30" → 3150 */
export function readTime(text: string): number | null {
  const m = text.trim().match(/^(\d{1,3})(?:[:.,'′](\d{1,2}))?$/);
  if (!m) return null;
  const s = Number(m[2] ?? 0);
  return s < 60 ? Number(m[1]) * 60 + s : null;
}

function TimeField({ label, value, min, max, example, onChange }: { label: string; value: number | undefined; min: number; max: number; example: string; onChange(v: number | undefined): void }) {
  const show = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const [text, setText] = useState(value ? show(value) : '');
  const v = readTime(text);
  const bad = text.trim() !== '' && (v === null || v < min || v > max);
  return (
    <label class="field">
      <span>{label}</span>
      <span class="with-unit">
        <input
          class="input"
          inputMode="numeric"
          value={text}
          placeholder={example}
          aria-invalid={bad}
          onInput={(e) => {
            setText(e.currentTarget.value);
            const n = readTime(e.currentTarget.value);
            onChange(n !== null && n >= min && n <= max ? n : undefined);
          }}
        />
        <i>min</i>
      </span>
      {bad && (
        <small class="small">
          Like {example}, between {show(min)} and {show(max)}.
        </small>
      )}
    </label>
  );
}

/* ---------- 5: the plans ---------- */

const inHours = (m: number) => String(Math.round(m / 30) / 2);
const span = (a: number, b: number) => (inHours(a) === inHours(b) ? `${inHours(b)} h a week` : `${inHours(Math.min(a, b))} to ${inHours(b)} h a week`);

function PlanStep({ input, goal }: StepProps) {
  const today = todayKey();
  const d = planDraft.value!;
  const best = useMemo(() => recommend(input), [input]);
  const style = d.style ?? best.style;
  const order = useMemo(() => [best.style, ...STYLES.map((s) => s.id).filter((s) => s !== best.style)], [best]);
  const [options, setOptions] = useState<Partial<Record<StyleId, Option>>>({});
  // One plan after the other, so that the page is there right away.
  useEffect(() => {
    let live = true;
    const next = (i: number, found: Partial<Record<StyleId, Option>>) => {
      const s = [style, ...order.filter((x) => x !== style)][i];
      if (!live || !s) return;
      const all = { ...found, [s]: option(input, s, today) };
      setOptions(all);
      setTimeout(() => next(i + 1, all), 0);
    };
    next(0, {});
    return () => void (live = false);
  }, [input, today]);
  const verdict = useMemo(() => judge(input, best.style, today), [input, best, today]);
  const shown = options[style];
  const adjust = d.adjust;
  const start = async () => {
    if (!shown) return;
    await (adjust ? adjustPlan(input, shown) : startPlan(input, shown));
    dropPlanDraft();
    finishSteps('/plan');
    toast(adjust ? 'Plan adjusted' : 'Your plan is ready');
  };
  const top = Math.max(60, ...Object.values(options).map((o) => o.facts.to)) * 1.02;
  const weeks = shown?.outline.weeks;
  const full = weeks?.find((w) => w.start >= shown!.outline.start && w.kind === 'load') ?? weeks?.[0];
  const biggest = weeks && shown ? weeks.reduce((a, b) => (sum(shown, b.start) > sum(shown, a.start) ? b : a)) : undefined;
  return (
    <Frame step="plan" title={adjust ? 'The rest of your plan' : 'Your plan'} lead={goal.event ? `${input.event ?? goal.name} on ${longDay(input.date)}` : goal.name}>
      <Lap option={shown} name={styleOf(style).name}>
        <button class="btn btn-ink next-go" disabled={!shown} onClick={() => void start()}>
          {adjust ? 'Use this plan' : 'Start this plan'}
        </button>
      </Lap>

      <div class="setup-verdict">
        <h2>{verdict.headline}</h2>
        {verdict.reasons.map((r) => (
          <p key={r}>{r}</p>
        ))}
        {(verdict.later || verdict.instead) && (
          <>
            {verdict.later && (
              <p>
                From {day(verdict.later.date)} on it would {verdict.later.fit === 'good' ? 'fit' : 'be tight, but possible'}.
              </p>
            )}
            <div class="actions">
              {verdict.instead && !adjust && (
                <button class="btn btn-small" onClick={() => edit({ goal: verdict.instead!, event: undefined })}>
                  Plan {lower(withArticle(verdict.instead))} instead
                </button>
              )}
              <a class="btn btn-small btn-line" href={href(`/plan/setup/${verdict.later ? 'date' : 'time'}`)}>
                {verdict.later ? 'Change the date' : 'Change the time'}
              </a>
            </div>
          </>
        )}
      </div>

      <section class="setup-options">
        <h2>Three ways to get there</h2>
        <ul role="radiogroup" aria-label="Plans">
          {order.map((id) => {
            const o = options[id];
            const s = styleOf(id);
            return (
              <li key={id} role="none">
                <button class="option" role="radio" aria-checked={style === id} onClick={() => chooseStyle(id)}>
                  {o ? <OptionLap option={o} top={top} /> : <span class="option-wait" />}
                  <span class="option-head">
                    <b>{s.name}</b>
                    {id === best.style && <span class="soft">Recommended for you</span>}
                  </span>
                  <span class="option-text">
                    <span class="soft">{s.about}</span>
                    {o && (
                      <span class="tnum">
                        {span(o.facts.from, o.facts.to)}, {o.facts.sessions} sessions{o.facts.hard ? `, ${o.facts.hard} of them hard` : ''}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p class="soft">{best.because}</p>
      </section>

      {shown && full && (
        <div class="setup-weeks">
          <WeekPreview title={full.start === weekStart(today) ? 'This week' : 'The first full week'} option={shown} start={full.start} />
          {biggest && biggest.start !== full.start && <WeekPreview title="The biggest week" option={shown} start={biggest.start} />}
        </div>
      )}
      <p class="small soft">
        {adjust ? 'What you have done stays in the plan. Everything from here on is new.' : plan.value ? 'Starting it ends the plan you follow now.' : 'You can move, ease or leave out every session later, and change the whole plan at any time.'}
      </p>
      <div class="actions">
        <button class="btn btn-main" disabled={!shown} onClick={() => void start()}>
          {adjust ? 'Use this plan' : 'Start this plan'}
        </button>
      </div>
    </Frame>
  );
}

const inWeek = (o: Option, start: string) => o.sessions.filter((s) => s.date >= start && s.date < addDays(start, 7));
const sum = (o: Option, start: string) => inWeek(o, start).reduce((a, s) => a + (s.sport === 'race' ? 0 : s.minutes), 0);

function Lap({ option: o, name, children }: { option: Option | undefined; name: string; children: ComponentChildren }) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  const weeks = useMemo(() => (o ? seasonWeeks(o.outline.weeks, o.sessions) : []), [o]);
  const height = Math.min(400, Math.max(280, width * (width < 520 ? 0.78 : 0.5)));
  return (
    <div class="detail-lap" ref={ref} style={{ height: `${height}px` }}>
      {width > 0 && (
        <SeasonLap weeks={weeks} width={width} height={height} band={Math.min(56, Math.max(34, width * 0.084))} margin={4} zone={weeks.length ? seasonZone(weeks) : null}>
          <div class="next-card next-card-plain">
            <div class="next-body">
              <p class="next-name">{name}</p>
              <p class="next-meta">
                <span>{o ? count(o.outline.weeks.length, 'week') : ' '}</span>
                {o && <span>{span(o.facts.from, o.facts.to)}</span>}
              </p>
              {children}
            </div>
          </div>
        </SeasonLap>
      )}
    </div>
  );
}

function OptionLap({ option: o, top }: { option: Option; top: number }) {
  const weeks = useMemo(() => seasonWeeks(o.outline.weeks, o.sessions), [o]);
  return <MiniSeason weeks={weeks} zone={seasonZone(weeks)} top={top} />;
}

function WeekPreview({ title, option: o, start }: { title: string; option: Option; start: string }) {
  const list = inWeek(o, start);
  return (
    <section>
      <h2>{title}</h2>
      <p class="soft">
        From {day(start)}, {hours(sum(o, start) * 60)} in {count(list.filter((s) => s.sport !== 'race').length, 'session')}
      </p>
      <ul class="preview">
        {list.map((s, i) => (
          <li key={i}>
            <span class="soft">{day(s.date).split(' ')[0]}</span>
            <MiniSession s={s as Session} width={74} height={44} />
            <span class="row-text">
              <b>{s.name}</b>
              {s.sport !== 'race' && <span class="soft">{spell(s.minutes)}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

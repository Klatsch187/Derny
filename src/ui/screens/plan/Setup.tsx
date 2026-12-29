import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { addDays, weekStart } from '../../../lib/metrics/form';
import { firstMonday, judge, lastDay, option, recommend, USUAL, type Option, type Verdict } from '../../../lib/plan/advise';
import { daysBetween } from '../../../lib/plan/build';
import { GOALS, goalOf, isTriathlon, styleOf, STYLES, type Goal } from '../../../lib/plan/goals';
import { adjustPlan, recentTraining, startPlan } from '../../../lib/plan/live';
import { nextEvent } from '../../../lib/route/events';
import { todayKey } from '../../../lib/today';
import { goalShape, seasonWeeks, seasonZone } from '../../../lib/plan/shape';
import { openDays } from '../../../lib/plan/strength';
import type { PlanInput, Session, StyleId } from '../../../lib/plan/types';
import { hm, spell } from '../../../lib/span';
import { plan, profile } from '../../../lib/store/state';
import { Facts } from '../../components/Facts';
import { NumberField } from '../../components/NumbersSheet';
import { TimeField } from '../../components/TimeField';
import { MiniSeason, SeasonLap } from '../../components/Season';
import { MiniSession } from '../../components/SessionRow';
import { Stepper } from '../../components/Stepper';
import { MiniPlan } from '../../components/Velodrome';
import { WeekTime } from '../../components/WeekTime';
import { count, day, year } from '../../format';
import { useSize } from '../../hooks';
import { IconLeft } from '../../icons';
import { go, href } from '../../router';
import { toast } from '../../toast';
import { finishSteps, stepBack, useStep } from '../../trail';
import { bandPath, lapPath, makeTrack } from '../../track';
import { beginPlan, chooseStyle, dropPlanDraft, edit, pickEvent, planDraft } from './draft';
import { EventRow } from './EventRow';
import { Pick } from './Pick';
import { StrengthPart } from './StrengthPart';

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
            Cancel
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
        <a href={href('/plan/about')}>How it works</a>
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
  const event = nextEvent(goal.id, today);
  if (!goal.event) {
    return (
      <Frame step="date" title="How long?">
        <div class="choice choice-wide" role="group" aria-label="Weeks">
          {LENGTHS.map((n) => (
            <button key={n} aria-pressed={lastDay(n, today) === input.date} onClick={() => edit({ date: lastDay(n, today) })}>
              {n} weeks
            </button>
          ))}
        </div>
        <p class="soft">
          {day(firstMonday(today))} to {day(input.date)}
        </p>
      </Frame>
    );
  }
  return (
    <Frame step="date" title="When is it?" ready={valid}>
      {event && <EventRow event={event} on={input.course?.route === event.route} onPick={(on) => pickEvent(on ? event : null)} />}
      <div class="grid-fields">
        <label class="field">
          <span>Day</span>
          <input class="input" type="date" value={input.date} min={min} max={max} onInput={(e) => e.currentTarget.value && edit({ date: e.currentTarget.value })} />
        </label>
        {goal.id === 'longride' && <NumberField label="Distance" unit="km" value={input.km} min={30} max={500} onChange={(km) => km && edit({ km })} />}
        <label class="field">
          <span>Name</span>
          <input class="input" value={input.event ?? ''} maxLength={40} placeholder="Optional" onInput={(e) => edit({ event: e.currentTarget.value.trim() ? e.currentTarget.value : undefined })} />
        </label>
      </div>
      <p>
        {!valid
          ? input.date < min
            ? 'At least 3 days from now'
            : 'Within 2 years'
          : weeks < 2
            ? 'Very soon: time to arrive rested'
            : `${weeks} weeks: ${weeks >= usual ? 'plenty' : weeks >= usual * 0.5 ? 'enough if you already train' : 'short'}`}
      </p>
    </Frame>
  );
}

/* ---------- 3: the time ---------- */

function TimeStep({ input, goal }: StepProps) {
  const total = openDays(input).reduce((a, b) => a + b, 0) / 60;
  const { tight, good } = goal.hours;
  const long = goal.needs.bike[1];
  return (
    <Frame step="time" title="Time in a normal week" ready={total >= 0.75}>
      <WeekTime days={input.days} onChange={(days) => edit({ days })} />
      <Facts
        list={[
          [hm(total * 60), 'h a week'],
          [tight, 'h at least'],
          [good, 'h is good'],
          [long > 0 && spell(long), 'long ride'],
        ]}
      />
      {total < 0.75 && <p>{input.days.some((m) => m >= 45) ? 'Strength has all the days' : 'Pull up a day'}</p>}
      <StrengthPart input={input} tri={isTriathlon(goal)} />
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
      title="Your last 4 weeks"
      {...(known ? { lead: 'From Derny. Add what is missing.' } : {})}
    >
      <div class="tunes">
        <Stepper label="Per week" value={input.hours ? `${input.hours} h` : 'none'} onStep={(d) => edit({ hours: Math.min(25, Math.max(0, (Math.round(input.hours * 2) + d) / 2)) })} />
        <Stepper label="Longest ride" value={input.longRide ? spell(input.longRide) : 'none'} onStep={step('longRide', 15, 480)} />
        {tri && input.running !== 'no' && <Stepper label="Longest run" value={input.longRun ? spell(input.longRun) : 'none'} onStep={step('longRun', 5, 240)} />}
        {tri && <Stepper label="Swim non-stop" value={input.swim ? `${input.swim} m` : 'none'} onStep={(d) => edit({ swim: SWIMS[Math.min(SWIMS.length - 1, Math.max(0, swimAt + d))]! })} />}
      </div>
      {tri && (
        <Pick
          label="Can you run?"
          value={input.running}
          options={[
            ['yes', 'Yes'],
            ['easy', 'Easy only'],
            ['no', 'Not now'],
          ]}
          onPick={(running) => edit({ running })}
          hint={input.running === 'yes' ? 'Running hurts? Pick “Not now”.' : input.running === 'easy' ? 'No fast runs' : 'Bike and swim only. Adjust the plan when you can run again.'}
        />
      )}
      {goal.event && (
        <Pick
          label="Done this distance before?"
          value={input.before}
          options={[
            ['never', 'Never'],
            ['once', 'Once'],
            ['often', 'Often'],
          ]}
          onPick={(before) => edit({ before })}
        />
      )}
      <Pick
        label={`FTP ${ftp} W`}
        value={input.ftpKnown ? 'yes' : 'no'}
        options={[
          ['yes', 'Tested'],
          ['no', 'A guess'],
        ]}
        onPick={(v) => edit({ ftpKnown: v === 'yes' })}
        hint={input.ftpKnown ? undefined : 'The plan starts with a ramp test'}
      />
      {tri && (
        <details class="more">
          <summary>Times for exact paces</summary>
          <div class="grid-fields">
            {input.running === 'yes' && <TimeField label="10 km run" value={input.run10k} min={1500} max={6000} example="52:30" onChange={(run10k) => edit({ run10k })} />}
            <TimeField label="400 m swim" value={input.swim400} min={220} max={1200} example="8:40" onChange={(swim400) => edit({ swim400 })} />
          </div>
        </details>
      )}
      <p class="small soft">
        With a heart, kidney or metabolic condition, or chest pain, dizziness or unusual shortness of breath when you train: see a doctor first.
      </p>
    </Frame>
  );
}

/* ---------- 5: the plans ---------- */

const inHours = (m: number) => String(Math.round(m / 30) / 2);
const span = (a: number, b: number) => `${inHours(a) === inHours(b) ? '' : `${inHours(Math.min(a, b))}–`}${inHours(b)} h a week`;

function PlanStep({ input, goal }: StepProps) {
  const today = todayKey();
  const d = planDraft.value!;
  const best = useMemo(() => recommend(input), [input]);
  const style = d.style ?? best.style;
  const order = useMemo(() => [best.style, ...STYLES.map((s) => s.id).filter((s) => s !== best.style)], [best]);
  const [options, setOptions] = useState<Partial<Record<StyleId, Option>>>({});
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  // First the verdict, then one plan after the other, so that the page is there right away.
  useEffect(() => {
    let live = true;
    const next = (i: number, found: Partial<Record<StyleId, Option>>) => {
      const s = [style, ...order.filter((x) => x !== style)][i];
      if (!live || !s) return;
      const all = { ...found, [s]: option(input, s, today) };
      setOptions(all);
      setTimeout(() => next(i + 1, all), 0);
    };
    setVerdict(judge(input, best.style, today));
    setTimeout(() => next(0, {}), 0);
    return () => void (live = false);
  }, [input, today]);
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
    <Frame step="plan" title={adjust ? 'The rest of your plan' : 'Your plan'} lead={goal.event ? `${input.event ?? goal.name}, ${day(input.date)}${year(input.date)}` : goal.name}>
      <Lap option={shown} name={styleOf(style).name}>
        <button class="btn btn-ink next-go" disabled={!shown} onClick={() => void start()}>
          {adjust ? 'Use it' : 'Start'}
        </button>
      </Lap>

      {verdict && <VerdictPart v={verdict} adjust={adjust} />}

      <section class="setup-options">
        <h2>3 ways</h2>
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
                    {id === best.style && <span class="soft">Recommended</span>}
                  </span>
                  <span class="option-text">
                    <span class="soft">{s.about}</span>
                    {id === best.style && <span class="soft">{best.because}</span>}
                    {o && (
                      <span class="tnum">
                        {span(o.facts.from, o.facts.to)}, {o.facts.sessions} sessions, {o.facts.hard} hard
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {shown && full && (
        <div class="setup-weeks">
          <WeekPreview title={full.start === weekStart(today) ? 'This week' : 'First week'} option={shown} start={full.start} />
          {biggest && biggest.start !== full.start && <WeekPreview title="Biggest week" option={shown} start={biggest.start} />}
        </div>
      )}
      {!adjust && plan.value && <p class="small soft">Ends your current plan</p>}
      <div class="actions">
        <button class="btn btn-main" disabled={!shown} onClick={() => void start()}>
          {adjust ? 'Use it' : 'Start'}
        </button>
      </div>
    </Frame>
  );
}

function VerdictPart({ v, adjust }: { v: Verdict; adjust: boolean }) {
  return (
    <div class="setup-verdict">
      <h2>{v.headline}</h2>
      {v.reasons.map((r) => (
        <p key={r}>{r}</p>
      ))}
      {v.later && (
        <p>
          {v.later.fit === 'good' ? 'Fits' : 'Possible'} from {day(v.later.date) + year(v.later.date)}.
        </p>
      )}
      {(v.later || v.instead) && (
        <div class="actions">
          {v.instead && !adjust && (
            <button class="btn btn-small" onClick={() => edit({ goal: v.instead!, event: undefined, course: undefined })}>
              {GOALS.find((g) => g.id === v.instead)!.name} instead
            </button>
          )}
          <a class="btn btn-small btn-line" href={href(`/plan/setup/${v.later ? 'date' : 'time'}`)}>
            {v.later ? 'Change date' : 'Change time'}
          </a>
        </div>
      )}
    </div>
  );
}

const inWeek = (o: Option, start: string) => o.sessions.filter((s) => s.date >= start && s.date < addDays(start, 7));
const sum = (o: Option, start: string) => inWeek(o, start).reduce((a, s) => a + (s.sport === 'race' || s.sport === 'strength' ? 0 : s.minutes), 0);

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
  const gym = list.filter((s) => s.sport === 'strength').length;
  return (
    <section>
      <h2>{title}</h2>
      <p class="row-numbers">
        <span>{day(start)}</span>
        <span>{hm(sum(o, start))} h</span>
        <span>{count(list.filter((s) => s.sport !== 'race').length - gym, 'session')}</span>
        {gym > 0 && <span>{gym} strength</span>}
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

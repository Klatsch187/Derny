import { useMemo, useState } from 'preact/hooks';
import { STRAVA_CONNECTION } from '../../../lib/features';
import { fitness } from '../../../lib/fitness/now';
import { tiredness } from '../../../lib/fitness/tired';
import { addDays, dayKey, weekStart } from '../../../lib/metrics/form';
import { daysBetween } from '../../../lib/plan/build';
import { calendarFile } from '../../../lib/plan/calendar';
import { goalOf } from '../../../lib/plan/goals';
import { behind, easeSession, easier, endPlan, extraLegs, findSession, quiet, restoreSession, resultOf, sessionsIn, sessionsOn, statusOf } from '../../../lib/plan/live';
import { nextEvent, type Event } from '../../../lib/route/events';
import { todayKey } from '../../../lib/today';
import { seasonWeeks } from '../../../lib/plan/shape';
import { hm } from '../../../lib/span';
import type { Phase, Plan } from '../../../lib/plan/types';
import { activities, body, plan, putPlan, realRides } from '../../../lib/store/state';
import { saveFile } from '../../../lib/files/save';
import { FromStrava } from '../../components/FromStrava';
import { SeasonLap } from '../../components/Season';
import { SessionRow } from '../../components/SessionRow';
import { Sheet } from '../../components/Sheet';
import { count, date, day, weekday } from '../../format';
import { useKeys, useSize } from '../../hooks';
import { IconLeft, IconRight } from '../../icons';
import { go, href } from '../../router';
import { toast } from '../../toast';
import { beginAdjust, pickEvent } from './draft';
import { eventNumbers, EventRoad } from './EventRow';
import { GoalStep } from './Setup';
import { LogSheet } from './Sheets';

export const planName = (p: Plan) => p.input.event || (p.input.goal === 'longride' ? `${p.input.km ?? 150} km ride` : goalOf(p.input).name);

/** Everything trained in a week, planned or not, in minutes. Strength training is counted on its own. */
export function trainedIn(week: string): number {
  const end = addDays(week, 7);
  const inside = (d: string) => d >= week && d < end;
  return Math.round(realRides.value.filter((r) => inside(dayKey(new Date(r.startedAt)))).reduce((a, r) => a + r.summary.seconds / 60, 0) + activities.value.filter((a) => inside(a.date) && a.sport !== 'race' && a.sport !== 'strength').reduce((a, x) => a + x.minutes, 0));
}

const PHASE: Record<Phase, string> = { base: 'Base', build: 'Build', peak: 'Peak', taper: 'Taper' };

export function PlanHome() {
  const p = plan.value;
  return p ? <Running key={`${p.id}${p.from}`} p={p} /> : <GoalStep />;
}

function Running({ p }: { p: Plan }) {
  const today = todayKey();
  const goal = goalOf(p.input);
  const now = weekStart(today);
  const weeks = useMemo(() => seasonWeeks(p.weeks, p.sessions), [p]);
  const n = weeks.length;
  const current = p.weeks.findIndex((w) => w.start === now);
  const [picked, setPicked] = useState(current < 0 ? (now < p.weeks[0]!.start ? 0 : n - 1) : current);
  const [sheet, setSheet] = useState<'log' | 'end' | null>(null);
  const [ref, { width }] = useSize<HTMLDivElement>();
  const move = (d: number) => setPicked((i) => Math.min(n - 1, Math.max(0, i + d)));
  useKeys((e) => {
    if (e.key === 'ArrowLeft') move(-1);
    if (e.key === 'ArrowRight') move(1);
  });

  const total = n * 7;
  const gone = daysBetween(p.weeks[0]!.start, today);
  const at = Math.min(1, Math.max(0, (gone + 0.5) / total));
  const done = p.weeks.filter((w) => w.start <= now).map((w) => trainedIn(w.start));
  const over = today > (goal.event ? p.input.date : addDays(p.weeks.at(-1)!.start, 6));
  // On its side, a phone still shows the whole lap.
  const height = Math.min(460, Math.max(300, width * (width < 520 ? 0.84 : 0.62)), Math.max(280, innerHeight - 100));
  const week = p.weeks[picked]!;
  return (
    <div class="plan">
      <div class="plan-lap" ref={ref} style={{ height: `${height}px` }}>
        {width > 0 && (
          <SeasonLap weeks={weeks} width={width} height={height} band={Math.min(60, Math.max(36, width * 0.088))} margin={4} at={gone < 0 ? 0 : at} done={done} picked={picked} onPick={setPicked} zone={weeks[picked]!.zone}>
            <div class="next-card next-card-plain">
              <div class="next-body">
                <h1 class="next-name">{planName(p)}</h1>
                <p class="next-meta">
                  <span>{over ? date(p.input.date) : togo(today, p.input.date, goal.event)}</span>
                </p>
              </div>
            </div>
          </SeasonLap>
        )}
      </div>

      <div class="plan-side">
        <Notices p={p} over={over} today={today} />
        {STRAVA_CONNECTION && <FromStrava />}
        <section>
          <div class="plan-week-head">
            <button class="icon-btn" onClick={() => move(-1)} disabled={picked === 0} aria-label="Week before">
              <IconLeft />
            </button>
            <div>
              <h2>{weekTitle(week.start, now)}</h2>
              <p class="row-numbers">
                <span>
                  {PHASE[week.phase]} {picked + 1}/{n}
                </span>
                {week.rest && <span>light</span>}
                <Volume p={p} week={week.start} today={today} />
              </p>
            </div>
            <button class="icon-btn" onClick={() => move(1)} disabled={picked === n - 1} aria-label="Week after">
              <IconRight />
            </button>
          </div>
          <Days p={p} week={week.start} today={today} />
        </section>
      </div>

      <div class="plan-foot">
        <div class="actions">
          <button class="btn" onClick={() => setSheet('log')}>
            Log
          </button>
          <button
            class="btn btn-line"
            onClick={() => {
              beginAdjust();
              go('/plan/setup/time');
            }}
          >
            Adjust
          </button>
          <button class="btn btn-line" onClick={() => saveFile('derny-plan.ics', calendarFile(p, today), 'text/calendar')}>
            Calendar
          </button>
          <button class="btn btn-line" onClick={() => setSheet('end')}>
            End
          </button>
        </div>
        <p class="small soft">
          <a href={href('/plan/about')}>How it works</a>
        </p>
      </div>
      {sheet === 'log' && <LogSheet onClose={() => setSheet(null)} />}
      {sheet === 'end' && <EndSheet p={p} onClose={() => setSheet(null)} />}
    </div>
  );
}

const togo = (today: string, end: string, event: boolean) => {
  const d = daysBetween(today, end);
  if (d === 0) return event ? 'Today' : 'Last day';
  if (d === 1) return event ? 'Tomorrow' : 'One day left';
  const text = d < 15 ? `${d} days` : count(Math.floor(d / 7), 'week');
  return `${text} ${event ? 'to go' : 'left'}`;
};

const weekTitle = (start: string, now: string) => (start === now ? 'This week' : start === addDays(now, 7) ? 'Next week' : start === addDays(now, -7) ? 'Last week' : `${date(start)}–${date(addDays(start, 6))}`);

/** Hours done and planned in a week. Strength training is counted on its own, by its ticks. */
function Volume({ p, week, today }: { p: Plan; week: string; today: string }) {
  const minutes = sessionsIn(p, week)
    .filter((s) => s.sport !== 'race' && s.sport !== 'strength')
    .reduce((a, s) => a + s.minutes, 0);
  const did = week <= today ? trainedIn(week) : 0;
  if (!minutes && !did) return null;
  return <span>{did ? `${hm(did)} of ${hm(minutes)} h` : `${hm(minutes)} h`}</span>;
}

/** The days with something to do, and today in any case. */
function Days({ p, week, today }: { p: Plan; week: string; today: string }) {
  return (
    <ol class="days">
      {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((d) => {
        const list = sessionsOn(p, d);
        if (!list.length && d !== today) return null;
        const [name, number] = day(d).split(' ');
        return (
          <li key={d} data-today={d === today ? '' : undefined} data-past={d < today ? '' : undefined}>
            <span class="days-date">
              <b>{name}</b>
              {number}
            </span>
            <div>{list.length ? list.map((s) => <SessionRow key={s.id} s={s} today={today} />) : <p class="days-off">Rest</p>}</div>
          </li>
        );
      })}
    </ol>
  );
}

function Notices({ p, over, today }: { p: Plan; over: boolean; today: string }) {
  if (over) return <Over p={p} />;
  const late = behind(p, today);
  if (late) {
    return (
      <div class="notice">
        <p>
          <b>
            {late.missed} of {late.of} sessions missed
          </b>
        </p>
        <div class="actions">
          <button
            class="btn btn-main btn-small"
            onClick={() => {
              beginAdjust();
              go('/plan/setup/now');
            }}
          >
            Plan the rest anew
          </button>
          <button class="link small" onClick={() => void quiet(10)}>
            Not now
          </button>
        </div>
      </div>
    );
  }
  const event = !p.input.course && !p.elsewhere && !(p.quietUntil && today < p.quietUntil) ? nextEvent(p.input.goal, today) : undefined;
  if (event) return <KnownRace p={p} event={event} />;
  return <TiredToday p={p} today={today} />;
}

/** The plan leads to a race of a kind of which Derny knows one with its road. Is it that one? */
function KnownRace({ p, event }: { p: Plan; event: Event }) {
  return (
    <div class="notice notice-race">
      <EventRoad event={event} />
      <p>
        <b>Is it {event.name}?</b>
        <br />
        {date(event.date)} {event.date.slice(0, 4)}, {eventNumbers(event)}
      </p>
      <div class="actions">
        <button
          class="btn btn-main btn-small"
          onClick={() => {
            beginAdjust();
            pickEvent(event);
            go('/plan/setup/plan');
          }}
        >
          Train for its course
        </button>
        <button class="link small" onClick={() => void putPlan({ ...p, elsewhere: true, updatedAt: Date.now() })}>
          No
        </button>
      </div>
    </div>
  );
}

/** When the body asks for rest, or after a leg day the plan didn't know of, the next hard session can become an easy one. */
export function TiredToday({ p, today }: { p: Plan; today: string }) {
  const state = tiredness(fitness.value, body.value, today, (t) => dayKey(new Date(t)));
  const open = (day: string) => sessionsOn(p, day).filter((x) => statusOf(x, today) === 'open' && easier(x));
  const demanding = (day: string) => open(day).find((x) => x.effort >= 6 || x.role.startsWith('long'));
  // What the last days say holds for tomorrow and the day after too, a bad morning only for today.
  const days = state?.tired ? (state.lasting ? [0, 1, 2] : [0]).map((n) => addDays(today, n)) : [];
  const tired = days.map(demanding).find(Boolean);
  const s = tired ?? (extraLegs(p, today) ? open(today).find((x) => x.effort >= 6 && x.sport !== 'swim') : undefined);
  if (!s) return null;
  const when = s.date === today ? 'Today' : s.date === addDays(today, 1) ? 'Tomorrow' : weekday(s.date);
  return (
    <div class="notice">
      <p>
        <b>{tired ? state!.text : 'Leg training yesterday'}</b>
        <br />
        {when}: {s.name}
      </p>
      <button
        class="btn btn-main btn-small"
        onClick={() => {
          void easeSession(s.id).then(() => toast(`${when} is now ${findSession(s.id)!.name}, ${findSession(s.id)!.minutes} min`, { label: 'Undo', run: () => void restoreSession(s.id) }));
        }}
      >
        Make it easy
      </button>
    </div>
  );
}

function Over({ p }: { p: Plan }) {
  const list = p.sessions.filter((s) => s.sport !== 'race' && s.sport !== 'strength');
  const did = list.filter((s) => resultOf(s)).length;
  const total = p.weeks.reduce((a, w) => a + trainedIn(w.start), 0);
  const race = p.sessions.find((s) => s.sport === 'race');
  return (
    <div class="notice">
      <p>
        <b>Plan done</b>
        <br />
        {did}/{list.length} sessions, {hm(total)} h
        {race && !resultOf(race) && (
          <>
            {' '}
            <a href={href(`/plan/${race.id}`)}>How did it go?</a>
          </>
        )}
      </p>
      <button class="btn btn-main btn-small" onClick={() => void endPlan().then(() => go('/plan'))}>
        Next goal
      </button>
    </div>
  );
}

function EndSheet({ p, onClose }: { p: Plan; onClose(): void }) {
  return (
    <Sheet title="End this plan?" onClose={onClose}>
      <p class="soft">Your history stays.</p>
      <div class="actions">
        <button
          class="btn btn-main"
          onClick={() => {
            onClose();
            void endPlan().then(() => toast('Plan ended', { label: 'Undo', run: () => void putPlan({ ...p, updatedAt: Date.now() }) }));
          }}
        >
          End plan
        </button>
        <button class="btn" onClick={onClose}>
          Keep it
        </button>
      </div>
    </Sheet>
  );
}

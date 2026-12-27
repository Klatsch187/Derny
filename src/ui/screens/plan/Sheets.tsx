import { useMemo, useState } from 'preact/hooks';
import { addDays, weekStart } from '../../../lib/metrics/form';
import type { Change, Instead } from '../../../lib/plan/instead';
import { findSession, insteadOf, logActivity, moveSession, sessionsOn, skipSession, statusOf, take, weekOf } from '../../../lib/plan/live';
import { hm, spell } from '../../../lib/span';
import { todayKey } from '../../../lib/today';
import { musclesOf, STRENGTH_NAME } from '../../../lib/plan/strength';
import type { Activity, Muscles, Session, Sport } from '../../../lib/plan/types';
import { plan } from '../../../lib/store/state';
import { EffortPicker } from '../../components/Effort';
import { NumberField } from '../../components/NumbersSheet';
import { SPORT_NAME } from '../../components/SessionRow';
import { Name } from '../../components/Name';
import { Sheet } from '../../components/Sheet';
import { count, day, weekday } from '../../format';
import { toast } from '../../toast';

const SPORTS: Sport[] = ['bike', 'run', 'swim', 'strength'];

/** Writes down what was done without the trainer: for a session of the plan, or anything else. */
export function LogSheet({
  session,
  activity: a,
  from,
  onClose,
  onSaved,
  onDelete,
}: {
  session?: Session;
  activity?: Activity;
  /** Something recorded elsewhere, to start from. */
  from?: { sport: Sport; date: string; minutes: number };
  onClose(): void;
  onSaved?(): void;
  onDelete?(): void;
}) {
  const today = todayKey();
  const [other, setOther] = useState(false);
  const s = other ? undefined : session;
  const [sport, setSport] = useState<Sport>(a?.sport ?? s?.sport ?? from?.sport ?? 'run');
  const [when, setWhen] = useState(a?.date ?? from?.date ?? (s && s.date < today ? s.date : today));
  const [name, setName] = useState(a?.name ?? '');
  const [minutes, setMinutes] = useState<number | undefined>(a?.minutes ?? from?.minutes ?? s?.minutes);
  const [effort, setEffort] = useState(a?.effort ?? s?.effort ?? 0);
  const [muscles, setMuscles] = useState<Muscles>((a && musclesOf(a)) ?? 'legs');
  const usual = sport === 'bike' ? 'Ride outside' : sport === 'strength' ? STRENGTH_NAME[muscles] : SPORT_NAME[sport];
  const title = a ? a.name : s ? s.name : 'Log a session';
  const save = () => {
    if (!minutes || !effort) return;
    const label = s ? s.name : name.trim() || usual;
    onSaved?.();
    void logActivity({ ...(a ? { id: a.id } : {}), date: when, sport, name: label, minutes, effort, ...(sport === 'strength' ? { muscles: (s && musclesOf(s)) ?? muscles } : {}), ...((s ?? a?.sessionId) ? { sessionId: s?.id ?? a!.sessionId! } : {}) }).then(() => toast(s ? `${label} is done` : `Logged for ${day(when)}`));
    onClose();
  };
  return (
    <Sheet title={title} onClose={onClose}>
      {!s && !a?.sessionId && (
        <>
          <div class="choice choice-wide" role="group" aria-label="Sport">
            {SPORTS.map((x) => (
              <button key={x} aria-pressed={sport === x} onClick={() => setSport(x)}>
                {SPORT_NAME[x]}
              </button>
            ))}
          </div>
          {sport === 'strength' && (
            <div class="field">
              <div class="choice choice-wide" role="group" aria-label="Muscles">
                {(['legs', 'other'] as const).map((m) => (
                  <button key={m} aria-pressed={muscles === m} onClick={() => setMuscles(m)}>
                    {m === 'legs' ? 'Legs' : 'Upper body'}
                  </button>
                ))}
              </div>
              <small class="small soft">{muscles === 'legs' ? 'Full body counts as legs' : 'No load'}</small>
            </div>
          )}
          <label class="field">
            <span>Name</span>
            <input class="input" value={name} maxLength={60} placeholder={usual} onInput={(e) => setName(e.currentTarget.value)} />
          </label>
        </>
      )}
      <div class="pair">
        <NumberField label="Time" unit="min" value={minutes} min={5} max={1200} onChange={setMinutes} />
        <label class="field">
          <span>Day</span>
          <input class="input" type="date" value={when} max={today} onInput={(e) => e.currentTarget.value && setWhen(e.currentTarget.value)} />
        </label>
      </div>
      <div class="field">
        <span>Effort</span>
        <EffortPicker value={effort || undefined} onPick={setEffort} />
      </div>
      <button class="btn btn-main" disabled={!minutes || !effort} onClick={save}>
        Save
      </button>
      {from && s && (
        <button class="link small" onClick={() => setOther(true)}>
          Something else
        </button>
      )}
      {onDelete && (
        <button class="btn" onClick={onDelete}>
          Delete
        </button>
      )}
    </Sheet>
  );
}

/** Two weeks to choose from, with what is already there. */
export function MoveSheet({ session: s, onClose }: { session: Session; onClose(): void }) {
  const p = plan.value!;
  const today = todayKey();
  const first = [weekStart(s.date < today ? today : s.date), today].sort().at(-1)!;
  const last = [addDays(weekStart(first), 13), addDays(p.weeks.at(-1)!.start, 6)].sort()[0]!;
  const days: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  const to = (d: string) => {
    const before = s.date;
    onClose();
    void moveSession(s.id, d).then(() => toast(`Moved to ${day(d)}`, { label: 'Undo', run: () => void moveSession(s.id, before) }));
  };
  return (
    <Sheet title={`Move ${s.name}`} onClose={onClose}>
      <ul class="movedays">
        {days.map((d) => {
          const others = sessionsOn(p, d).filter((x) => x.id !== s.id);
          const here = d === findSession(s.id)?.date;
          return (
            <li key={d}>
              <button disabled={here} onClick={() => to(d)}>
                <b>{d === today ? 'Today' : day(d)}</b>
                <span class="soft">{here ? 'now' : others.length ? others.map((x) => x.name).join(', ') : 'free'}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

/** Another day, other changes in the same week, or less of it: what there is instead of a training that falls out. */
export function SkipSheet({ session: s, onClose }: { session: Session; onClose(): void }) {
  const today = todayKey();
  const missed = statusOf(s, today) === 'missed';
  const { options, planned, without } = useMemo(() => ({ options: insteadOf(s), ...weekOf(s) }), [s.id]);
  const name = (d: string) => (d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : d < addDays(today, 7) ? weekday(d) : day(d));
  const title = (o: Instead) => (o.kind === 'move' ? name(o.changes[0]!.after!.date) : o.kind === 'week' ? 'Change the week' : o.kind === 'spread' ? 'Spread it' : `Only ${spell(o.changes[0]!.after!.minutes)}`);
  const said = (o: Instead) => (o.kind === 'move' ? `Moved to ${day(o.changes[0]!.after!.date)}` : o.kind === 'short' ? `Cut to ${spell(o.changes[0]!.after!.minutes)}` : count(o.changes.length, 'change') + ' made');
  const choose = (o: Instead) => {
    onClose();
    void take(o).then((undo) => toast(said(o), { label: 'Undo', run: () => void undo() }));
  };
  const skip = () => {
    onClose();
    if (!missed) void skipSession(s.id, true).then(() => toast('Skipped', { label: 'Undo', run: () => void skipSession(s.id, false) }));
  };
  const week = (o: { minutes: number; load: number }) => (
    <span class="row-numbers">
      <span>
        {hm(o.minutes)} of {hm(planned.minutes)} h
      </span>
      <span>
        load {o.load} of {planned.load}
      </span>
    </span>
  );
  return (
    <Sheet title={missed ? `Make up for ${s.name}` : `Instead of ${s.name}`} onClose={onClose}>
      {options.length > 0 && (
        <ul class="ways">
          {options.map((o) => (
            <li key={o.kind}>
              <button class="way" onClick={() => choose(o)}>
                <b>{title(o)}</b>
                {/* The same training on another day needs no more words than the day. */}
                {(o.changes.length > 1 || o.changes[0]!.after!.minutes !== s.minutes) && (
                  <span class="way-days">
                    {[...o.changes].sort(byDay).map((c) => (
                      <Changed key={(c.after ?? c.before!).id} c={c} />
                    ))}
                  </span>
                )}
                {s.sport !== 'strength' && week(o)}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button class="way way-skip" onClick={skip}>
        <b>{missed ? 'Leave it' : 'Just skip it'}</b>
        {s.sport !== 'strength' && week(without)}
        {!options.length && <span class="soft">Nothing else fits this week. One workout less hardly matters.</span>}
      </button>
    </Sheet>
  );
}

const byDay = (x: Change, y: Change) => ((x.after ?? x.before!).date < (y.after ?? y.before!).date ? -1 : 1);

/** One line of a changed week: the day, the training, and what is different about it. */
function Changed({ c: { before, after } }: { c: Change }) {
  const s = after ?? before!;
  const was = before && after && [before.date !== after.date && shortDay(before.date), before.minutes !== after.minutes && spell(before.minutes)].filter(Boolean).join(' ');
  return (
    <span class="way-day" data-out={after ? undefined : ''}>
      <b>{shortDay(s.date)}</b>
      <span>
        <span>
          <Name>{s.name}</Name>
        </span>
        <span class="soft">{after ? `${before ? '' : 'new, '}${spell(after.minutes)}${was ? `, was ${was}` : ''}` : 'out'}</span>
      </span>
    </span>
  );
}
const shortDay = (d: string) => day(d).split(' ')[0]!;

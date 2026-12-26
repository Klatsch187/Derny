import { useState } from 'preact/hooks';
import { addDays, weekStart } from '../../../lib/metrics/form';
import { findSession, logActivity, moveSession, sessionsOn } from '../../../lib/plan/live';
import { todayKey } from '../../../lib/today';
import type { Activity, Session, Sport } from '../../../lib/plan/types';
import { plan } from '../../../lib/store/state';
import { EffortPicker } from '../../components/Effort';
import { NumberField } from '../../components/NumbersSheet';
import { SPORT_NAME } from '../../components/SessionRow';
import { Sheet } from '../../components/Sheet';
import { day } from '../../format';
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
  const title = a ? a.name : s ? s.name : 'Log a session';
  const save = () => {
    if (!minutes || !effort) return;
    const label = s ? s.name : name.trim() || (sport === 'bike' ? 'Ride outside' : SPORT_NAME[sport]);
    onSaved?.();
    void logActivity({ ...(a ? { id: a.id } : {}), date: when, sport, name: label, minutes, effort, ...((s ?? a?.sessionId) ? { sessionId: s?.id ?? a!.sessionId! } : {}) }).then(() => toast(s ? `${label} is done` : `Logged for ${day(when)}`));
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
          <label class="field">
            <span>Name, if you like</span>
            <input class="input" value={name} maxLength={60} placeholder={sport === 'bike' ? 'Ride outside' : SPORT_NAME[sport]} onInput={(e) => setName(e.currentTarget.value)} />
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
        <span>How hard was it?</span>
        <EffortPicker value={effort || undefined} onPick={setEffort} />
      </div>
      <button class="btn btn-main" disabled={!minutes || !effort} onClick={save}>
        {s && !a ? 'Mark as done' : 'Save'}
      </button>
      {from && s && (
        <button class="link small" onClick={() => setOther(true)}>
          It was something else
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
                <span class="soft">{here ? 'It is here now' : others.length ? others.map((x) => x.name).join(' and ') : 'Free'}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

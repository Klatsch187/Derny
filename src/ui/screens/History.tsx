import { useMemo, useState } from 'preact/hooks';
import { STRAVA_CONNECTION } from '../../lib/features';
import { addDays, dayKey, weekStart } from '../../lib/metrics/form';
import { zoneFrom } from '../../lib/plan/land';
import type { Activity } from '../../lib/plan/types';
import { activities, deleteActivity, profile, putActivity, realRides, rides } from '../../lib/store/state';
import type { Ride } from '../../lib/ride/types';
import { lastWeeks, PowerCurve, WeekChart, type Week } from '../charts/Trends';
import { FromStrava } from '../components/FromStrava';
import { RideRow } from '../components/RideRows';
import { MiniSession } from '../components/SessionRow';
import { date, day, hours } from '../format';
import { href } from '../router';
import { toast } from '../toast';
import { LogSheet } from './plan/Sheets';

const keyOf = (r: Ride) => dayKey(new Date(r.startedAt));

function weekTitle(start: string): string {
  const now = weekStart(dayKey(new Date()));
  if (start === now) return 'This week';
  if (start === addDays(now, -7)) return 'Last week';
  return `${date(start)} to ${date(addDays(start, 6))}`;
}

type Item = { at: string; ride: Ride; activity?: undefined } | { at: string; activity: Activity; ride?: undefined };

export function History() {
  const list = rides.value;
  const others = activities.value;
  const [editing, setEditing] = useState<Activity | null>(null);
  const groups = useMemo(() => {
    const items: Item[] = [...list.map((ride) => ({ at: `${keyOf(ride)} ${String(ride.startedAt).padStart(16, '0')}`, ride })), ...others.map((activity) => ({ at: `${activity.date} `, activity }))];
    items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    const m = new Map<string, Item[]>();
    for (const x of items) {
      const k = weekStart(x.at.slice(0, 10));
      m.set(k, [...(m.get(k) ?? []), x]);
    }
    return [...m];
  }, [list, others]);
  const real = realRides.value;
  const { weeks, best, recent } = useMemo(() => summarizeAll(real, others), [real, others]);

  if (!list.length && !others.length) {
    return (
      <div class="stack">
        <h1>History</h1>
        <p>
          Your rides will line up here, each drawn as a lap you can open. <a href={href('/')}>Pick your first workout</a>
        </p>
        {STRAVA_CONNECTION && <FromStrava />}
      </div>
    );
  }
  return (
    <div class="stack">
      <h1>History</h1>
      {STRAVA_CONNECTION && <FromStrava />}
      {(real.length > 0 || others.length > 0) && (
        <div class="charts">
          <WeekChart weeks={weeks} note={note(others)} />
          {Object.keys(best).length > 1 && <PowerCurve recent={recent} best={best} weight={profile.value.weight} />}
        </div>
      )}
      {groups.map(([start, items]) => {
        const counted = items.flatMap((x) => (x.activity ? [{ seconds: x.activity.sport === 'strength' ? 0 : x.activity.minutes * 60, load: x.activity.load }] : x.ride.demo ? [] : [x.ride.summary]));
        const seconds = counted.reduce((a, r) => a + r.seconds, 0);
        const load = counted.reduce((a, r) => a + r.load, 0);
        return (
          <section key={start}>
            <div class="week-head">
              <h2>{weekTitle(start)}</h2>
              <p class="soft">{[seconds > 0 && hours(seconds), load > 0 && `load ${load}`].filter(Boolean).join(', ')}</p>
            </div>
            <ul class="rows">
              {items.map((x) => (
                <li key={x.activity?.id ?? x.ride!.id}>{x.activity ? <ActivityRow a={x.activity} onEdit={() => setEditing(x.activity)} /> : <RideRow ride={x.ride} />}</li>
              ))}
            </ul>
          </section>
        );
      })}
      {editing && <LogSheet activity={editing} onClose={() => setEditing(null)} onDelete={() => (setEditing(null), void deleteActivity(editing.id).then(() => toast('Deleted', { label: 'Undo', run: () => void putActivity({ ...editing, updatedAt: Date.now() }) })))} />}
    </div>
  );
}

function ActivityRow({ a, onEdit }: { a: Activity; onEdit(): void }) {
  const shape = useMemo(() => ({ ...(a.muscles ? { muscles: a.muscles } : {}), sport: a.sport, name: a.name, minutes: a.minutes, effort: a.effort, zone: zoneFrom(a.effort), easy: a.effort >= 7 ? a.minutes / 2 : a.minutes }), [a]);
  return (
    <button class="row" onClick={onEdit}>
      <MiniSession s={shape} width={104} height={60} />
      <span class="row-text">
        <b>{a.name}</b>
        <span class="soft">
          {day(a.date)}, {a.minutes} min
        </span>
        <span class="soft">
          Effort {a.effort}
          {a.load > 0 && `, load ${a.load}`}
        </span>
      </span>
    </button>
  );
}

/** What the hours leave out or can only guess. */
function note(others: Activity[]): string | undefined {
  const text = [others.some((a) => a.sport !== 'strength') && 'Swims, runs and rides outside count in the zone of how hard they felt.', others.some((a) => a.sport === 'strength') && 'Strength training is not part of the hours, but leg days are part of the load.'];
  return text.filter(Boolean).join(' ') || undefined;
}

function summarizeAll(list: Ride[], others: Activity[]) {
  const today = dayKey(new Date());
  const weeks: Week[] = lastWeeks(weekStart(today), 12).map((start) => ({ start, zones: [0, 0, 0, 0, 0, 0], load: 0, rides: 0 }));
  const index = new Map(weeks.map((w) => [w.start, w]));
  const best: Record<number, number> = {};
  const recent: Record<number, number> = {};
  const since = addDays(today, -42);
  for (const r of list) {
    const w = index.get(weekStart(keyOf(r)));
    if (w) {
      r.summary.powerZones.forEach((s, i) => (w.zones[i]! += s));
      w.load += r.summary.load;
      w.rides++;
    }
    for (const [d, p] of Object.entries(r.summary.peaks)) {
      best[+d] = Math.max(best[+d] ?? 0, p);
      if (keyOf(r) >= since) recent[+d] = Math.max(recent[+d] ?? 0, p);
    }
  }
  for (const a of others) {
    const w = index.get(weekStart(a.date));
    if (!w) continue;
    if (a.sport === 'strength') {
      w.load += a.load;
      continue;
    }
    // Nobody goes all out from start to finish: half of a hard session is warming up, resting and cooling down.
    const hard = a.effort >= 7 ? 0.5 : 1;
    w.zones[zoneFrom(a.effort) - 1]! += a.minutes * 60 * hard;
    w.zones[1]! += a.minutes * 60 * (1 - hard);
    w.load += a.load;
    w.rides++;
  }
  // Start with the first week that has a ride, but keep enough weeks to see a rhythm.
  const first = weeks.findIndex((w) => w.rides);
  return { weeks: weeks.slice(Math.min(Math.max(0, first), 6)), best, recent };
}

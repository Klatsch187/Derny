import { useMemo } from 'preact/hooks';
import { addDays, dayKey, weekStart } from '../../lib/metrics/form';
import { profile, realRides, rides } from '../../lib/store/state';
import type { Ride } from '../../lib/ride/types';
import { lastWeeks, PowerCurve, WeekChart, type Week } from '../charts/Trends';
import { RideRows } from '../components/RideRows';
import { date, hours } from '../format';
import { href } from '../router';

const keyOf = (r: Ride) => dayKey(new Date(r.startedAt));

function weekTitle(start: string): string {
  const now = weekStart(dayKey(new Date()));
  if (start === now) return 'This week';
  if (start === addDays(now, -7)) return 'Last week';
  return `${date(start)} to ${date(addDays(start, 6))}`;
}

export function History() {
  const list = rides.value;
  const groups = useMemo(() => {
    const m = new Map<string, Ride[]>();
    for (const r of list) {
      const k = weekStart(keyOf(r));
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m];
  }, [list]);
  const real = realRides.value;
  const { weeks, best, recent } = useMemo(() => summarizeAll(real), [real]);

  if (!list.length) {
    return (
      <div class="stack">
        <h1>History</h1>
        <p>
          Your rides will line up here, each drawn as a lap you can open. <a href={href('/')}>Pick your first workout</a>
        </p>
      </div>
    );
  }
  return (
    <div class="stack">
      <h1>History</h1>
      {real.length > 0 && (
        <div class="charts">
          <WeekChart weeks={weeks} />
          {Object.keys(best).length > 1 && <PowerCurve recent={recent} best={best} weight={profile.value.weight} />}
        </div>
      )}
      {groups.map(([start, rs]) => {
        const counted = rs.filter((r) => !r.demo);
        const seconds = counted.reduce((a, r) => a + r.summary.seconds, 0);
        return (
          <section key={start}>
            <div class="week-head">
              <h2>{weekTitle(start)}</h2>
              {counted.length > 0 && (
                <p class="soft">
                  {hours(seconds)}, load {counted.reduce((a, r) => a + r.summary.load, 0)}
                </p>
              )}
            </div>
            <RideRows list={rs} />
          </section>
        );
      })}
    </div>
  );
}

function summarizeAll(list: Ride[]) {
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
  // Start with the first week that has a ride, but keep enough weeks to see a rhythm.
  const first = weeks.findIndex((w) => w.rides);
  return { weeks: weeks.slice(Math.min(Math.max(0, first), 6)), best, recent };
}

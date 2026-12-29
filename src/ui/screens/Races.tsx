import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { gainAfter, improved, levers, missing, neededFor, predict, RACES, SPREAD, type Legs, type Position, type Race, type RaceId, type Racer } from '../../lib/fitness/race';
import { doubtNow, eventFor, planned, raceOf, racer, saveRace } from '../../lib/fitness/rider';
import { EVENTS } from '../../lib/route/events';
import { daysBetween } from '../../lib/plan/build';
import { profile } from '../../lib/store/state';
import { todayKey } from '../../lib/today';
import type { Segment } from '../../lib/workout/types';
import { Facts } from '../components/Facts';
import { FitnessHead } from '../components/FitnessHead';
import { NumberField, NumbersSheet } from '../components/NumbersSheet';
import { showTime, TimeField } from '../components/TimeField';
import { Velodrome } from '../components/Velodrome';
import { hm } from '../../lib/span';
import { date, one } from '../format';
import { useSize } from '../hooks';
import { href } from '../router';
import { inTime } from './Fitness';

const POSITIONS: { id: Position; name: string }[] = [
  { id: 'road', name: 'Road bike' },
  { id: 'bars', name: 'Aero bars' },
  { id: 'tt', name: 'Tri bike' },
];

/** 20280 → "5:38" */
const time = (s: number) => hm(s / 60);
const about = (s: number) => {
  const m = s / 60;
  return Math.max(1, m < 12 ? Math.round(m) : Math.round(m / 5) * 5);
};

/** The race as a lap: its parts as long as they take, the hills of the ride as blocks of their own. */
function shape(race: Race, legs: Legs, r: Racer): Segment[] {
  const out: Segment[] = [];
  const block = (seconds: number, percent: number) => {
    const start = out.at(-1)?.end ?? 0;
    const duration = Math.max(1, Math.round(seconds));
    const load = { unit: 'ftp', from: percent, to: percent } as const;
    out.push({ index: out.length, start, end: start + duration, duration, load, line: 0, step: { kind: 'step', duration, load } });
  };
  const p = (legs.watts / r.ftp) * 100;
  const gap = legs.total * 0.012;
  if (legs.swim) block(legs.swim, p), block(gap, 20);
  const hills = race.up ? 0 : Math.min(7, Math.round(race.climb / 260));
  if (hills < 2) block(legs.ride, p);
  else {
    const part = legs.ride / hills;
    for (let i = 0; i < hills; i++) block(part * 0.34, p * 0.98), block(part * 0.44, p * 1.07), block(part * 0.22, Math.max(45, p * 0.62));
  }
  if (legs.run) block(gap, 20), block(legs.run, p);
  return out;
}

export function Races() {
  const setup = profile.value.race;
  const [id, setId] = useState<RaceId>(setup?.id ?? planned.value?.id ?? 'olympic');
  const [asking, setAsking] = useState(false);
  const [ref, { width }] = useSize<HTMLDivElement>();
  const race = raceOf(id);
  const r = racer.value;
  const doubt = doubtNow();
  const legs = useMemo(() => predict(race, r, doubt), [race.id, race.km, race.climb, r, doubt]);
  const gaps = missing(race, r);
  const segments = useMemo(() => shape(race, legs, r), [legs]);
  const height = Math.min(430, Math.max(290, width * (width < 520 ? 0.78 : 0.54)));
  const zone = race.id === 'climb' || race.id === 'tt' ? 4 : legs.watts / r.ftp > 0.9 ? 4 : legs.watts / r.ftp > 0.75 ? 3 : 2;
  const pick = (next: RaceId) => {
    setId(next);
    void saveRace({ id: next });
  };
  // On a phone the races are one row that scrolls, so the chosen one may be out of sight.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [box, on] = [row.current, row.current?.querySelector<HTMLElement>('[aria-pressed=true]')];
    if (box && on) box.scrollLeft = on.offsetLeft - box.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [id]);
  return (
    <div class="stack">
      <FitnessHead at="Races" />
      <div class="pills" role="group" aria-label="Race" ref={row}>
        {RACES.map((x) => (
          <button key={x.id} aria-pressed={x.id === id} onClick={() => pick(x.id)}>
            {x.name}
          </button>
        ))}
      </div>
      <div class="detail">
        <div class="detail-lap" ref={ref} style={{ height: `${height}px` }}>
          {width > 0 && (
            <Velodrome segments={segments} ftp={r.ftp} width={width} height={height} band={Math.min(44, Math.max(28, width * 0.062))} margin={4} zone={zone} flood>
              <div class="next-card next-card-plain">
                <div class="next-body">
                  <p class="next-for">{gaps.length ? 'Ride, today' : 'Today'}</p>
                  <p class="hold num">
                    {time(gaps.length ? legs.ride : legs.total)}
                    <small>h</small>
                  </p>
                  <p class="next-meta">
                    <span>{gaps.length ? `${Math.round(legs.watts)} W` : `±${about(legs.doubt)} min`}</span>
                  </p>
                </div>
              </div>
            </Velodrome>
          )}
        </div>
        <div class="detail-side">
          {!profile.value.set && (
            <div class="notice">
              <p>
                For <b>{r.ftp} W</b> and <b>{one(r.kg)} kg</b>
              </p>
              <button class="btn btn-small btn-line" onClick={() => setAsking(true)}>
                My numbers
              </button>
            </div>
          )}
          {gaps.length > 0 && <Ask gaps={gaps} />}
          <Splits race={race} legs={legs} r={r} known={!gaps.length} />
        </div>
        <div class="stack">
          {!gaps.length && <Target key={`t${id}`} race={race} r={r} now={legs} />}
          <Levers race={race} r={r} />
        </div>
        <Setup key={id} race={race} r={r} asked={gaps} />
      </div>
      <p class="small soft">
        Without wind and heat. <a href={href('/fitness/about')}>How it works</a>
      </p>
      {asking && <NumbersSheet onClose={() => setAsking(false)} />}
    </div>
  );
}

/** The times without which a triathlon can't be predicted. */
function Ask({ gaps }: { gaps: ('run' | 'swim')[] }) {
  const { race } = profile.value;
  return (
    <div class="notice">
      <div class="pair" style={{ width: '100%' }}>
        {gaps.includes('swim') && <TimeField label="400 m swim" value={race?.swim400} min={220} max={1200} example="8:40" onChange={(swim400) => swim400 && void saveRace({ swim400 })} />}
        {gaps.includes('run') && <TimeField label="10 km run" value={race?.run10k} min={1500} max={6000} example="52:30" onChange={(run10k) => run10k && void saveRace({ run10k })} />}
      </div>
    </div>
  );
}

const USUAL = 12; // weeks

/** The race part by part, and what training could make of it until the day. */
function Splits({ race, legs, r, known }: { race: Race; legs: Legs; r: Racer; known: boolean }) {
  const rows: [string, number, string][] = [];
  if (legs.swim) rows.push([`Swim ${race.swim >= 1000 ? `${one(race.swim / 1000)} km` : `${race.swim} m`}`, legs.swim, `${showTime((legs.swim / race.swim) * 100)} /100 m`]);
  rows.push([race.up ? `Climb ${race.climb} m` : `Ride ${race.km} km`, legs.ride, `${Math.round(legs.watts)} W, ${one((race.km / legs.ride) * 3600)} km/h`]);
  if (legs.run) rows.push([`Run ${race.run > 40 ? '42.2' : race.run > 20 ? '21.1' : race.run} km`, legs.run, `${showTime(legs.run / race.run)} /km`]);
  if (legs.swim && legs.run) rows.push(['Changing', race.change, '']);
  const goal = planned.value;
  const today = todayKey();
  const mine = goal?.id === race.id && goal.date > today ? goal : null;
  const weeks = mine ? daysBetween(today, mine.date) / 7 : USUAL;
  const gain = gainAfter(weeks, r.ftp / r.kg);
  const [slow, fast] = SPREAD;
  const then = (k: number) => {
    const p = predict(race, improved(r, gain * k));
    return time(known ? p.total : p.ride);
  };
  const watts = (k: number) => Math.round(r.ftp * (1 + gain * k));
  return (
    <table class="laps splits">
      <tbody>
        {rows.map(([name, s, how]) => (
          <tr key={name}>
            <td>{name}</td>
            <td>
              <b>{time(s)}</b>
            </td>
            <td>{how}</td>
          </tr>
        ))}
        {weeks >= 2 && (
          <tr class="splits-then">
            <td>{mine ? date(mine.date) : `In ${USUAL} weeks`}</td>
            <td>
              <b>
                {then(fast)}–{then(slow)}
              </b>
            </td>
            <td>
              FTP {watts(slow)}–{watts(fast)} W
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** Course, bike and the times that the prediction is made of. */
function Setup({ race, r, asked }: { race: Race; r: Racer; asked: ('run' | 'swim')[] }) {
  const { race: setup } = profile.value;
  const known = EVENTS.filter((e) => e.goal === race.id);
  const road = eventFor(race.id);
  const course = (patch: { km?: number; climb?: number }) => void saveRace({ courses: { ...setup?.courses, [race.id]: { ...setup?.courses?.[race.id], ...patch } } });
  return (
    <section>
      <h2>Course and bike</h2>
      <div class="rows-gap">
        <div class="choice choice-wide" role="group" aria-label="Bike">
          {POSITIONS.map((p) => (
            <button key={p.id} aria-pressed={r.position === p.id} onClick={() => void saveRace({ position: p.id })}>
              {p.name}
            </button>
          ))}
        </div>
        {known.length > 0 && (
          <div class="choice choice-wide" role="group" aria-label="Course">
            {known.map((e) => (
              <button key={e.route} aria-pressed={road === e} onClick={() => void saveRace({ roads: { ...setup?.roads, [race.id]: e.route } })}>
                {e.short}
              </button>
            ))}
            <button aria-pressed={!road} onClick={() => void saveRace({ roads: { ...setup?.roads, [race.id]: null } })}>
              Another
            </button>
          </div>
        )}
        <div class="numbers-fields">
          {!race.swim && <NumberField label="Distance" unit="km" value={race.km} min={2} max={400} step={0.1} onChange={(km) => km && course({ km })} />}
          {!road && <NumberField label="Climbing" unit="m" value={race.climb} min={0} max={9000} onChange={(climb) => climb !== undefined && course({ climb })} />}
          {race.swim > 0 && !asked.includes('swim') && <TimeField label="400 m swim" value={r.swim400} min={220} max={1200} example="8:40" onChange={(swim400) => swim400 && void saveRace({ swim400 })} />}
          {race.run > 0 && !asked.includes('run') && <TimeField label="10 km run" value={r.run10k} min={1500} max={6000} example="52:30" onChange={(run10k) => run10k && void saveRace({ run10k })} />}
        </div>
      </div>
    </section>
  );
}

/** A finishing time to aim for, and what is missing. */
function Target({ race, r, now }: { race: Race; r: Racer; now: Legs }) {
  const { race: setup } = profile.value;
  const goal = setup?.goals?.[race.id];
  const step = now.total > 7200 ? 900 : 300;
  const idea = Math.floor((now.total * 0.95) / step) * step;
  return (
    <section>
      <div class="goal">
        <TimeField label="Goal time" hours value={goal} min={now.total * 0.4} max={now.total * 2} example={time(idea)} onChange={(v) => void saveRace({ goals: { ...setup?.goals, [race.id]: v } })} />
        <Gap race={race} r={r} now={now} goal={goal} />
      </div>
    </section>
  );
}

function Gap({ race, r, now, goal }: { race: Race; r: Racer; now: Legs; goal: number | undefined }) {
  if (!goal) return null;
  const by = now.total - goal;
  if (by <= 30) return <Facts list={[[`${by > -60 ? 0 : about(-by)}`, by > -60 ? 'min to go' : 'min to spare']]} />;
  const gain = neededFor(race, r, goal);
  if (gain === null) return <p>Out of reach on this course</p>;
  const then = improved(r, gain);
  const day = planned.value?.id === race.id ? planned.value : null;
  const weeks = day ? daysBetween(todayKey(), day.date) / 7 : 0;
  const usual = gainAfter(weeks, r.ftp / r.kg);
  const chance = gain <= usual * SPREAD[0] ? 'safe' : gain <= usual ? 'realistic' : gain <= usual * SPREAD[1] ? 'ambitious' : 'too much';
  return (
    <Facts
      list={[
        [`−${about(by)}`, 'min'],
        [Math.round(then.ftp), `W FTP, +${Math.round(then.ftp) - r.ftp}`],
        [race.run > 0 && then.run10k && showTime(then.run10k), '10 km run'],
        [race.swim > 0 && then.swim400 && showTime(then.swim400), '400 m swim'],
        inTime(gain, r.ftp / r.kg),
        [day && weeks >= 2 && date(day.date), chance],
      ]}
    />
  );
}

const LEVER = {
  ftp: 'FTP +10 W',
  bars: 'Aero bars',
  tt: 'Tri bike',
  run: '10 km run −1 min',
  swim: '400 m swim −20 s',
} as const;

/** What saves how much time. */
function Levers({ race, r }: { race: Race; r: Racer }) {
  const list = useMemo(() => levers(race, r), [race.id, race.km, race.climb, r]);
  const most = Math.max(1, ...list.map((l) => l.saves));
  return (
    <section>
      <h2>Saves time</h2>
      <ul class="levers">
        {list.map((l) => (
          <li key={l.what}>
            <span>{LEVER[l.what]}</span>
            <b class="num">−{l.saves < 90 ? `${Math.round(l.saves / 5) * 5} s` : l.saves < 600 ? `${one(l.saves / 60)} min` : `${Math.round(l.saves / 60)} min`}</b>
            <i style={{ width: `${(l.saves / most) * 100}%` }} />
          </li>
        ))}
      </ul>
    </section>
  );
}

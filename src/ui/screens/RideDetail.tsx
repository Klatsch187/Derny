import { useEffect, useMemo, useState } from 'preact/hooks';
import { STRAVA_CONNECTION } from '../../lib/features';
import { encodeCsv } from '../../lib/files/csv';
import { encodeFit } from '../../lib/files/fit';
import { saveFile, slug } from '../../lib/files/save';
import { dayKey } from '../../lib/metrics/form';
import { PEAK_DURATIONS } from '../../lib/metrics/power';
import { HEART_ZONES, POWER_ZONES } from '../../lib/metrics/zones';
import { rateRide } from '../../lib/plan/live';
import type { Streams } from '../../lib/ride/engine';
import { ftpFromTest } from '../../lib/ride/summary';
import type { Ride, RideData } from '../../lib/ride/types';
import { deleteRide, findRide, findWorkout, plan, PLANNED, profile, putRide, realRides, rideData, saveProfile, updateRide } from '../../lib/store/state';
import type { Segment } from '../../lib/workout/types';
import { RideChart } from '../charts/RideChart';
import { spanLabel } from '../charts/Trends';
import { EffortPicker } from '../components/Effort';
import { Name } from '../components/Name';
import { SendToStrava, StravaState } from '../components/SendToStrava';
import { Taught } from '../components/Taught';
import { Velodrome } from '../components/Velodrome';
import { ZoneBars } from '../components/ZoneBars';
import { clock, longDay, one, time } from '../format';
import { useSize } from '../hooks';
import { go, href } from '../router';
import { toast } from '../toast';
import { startWorkout } from './Home';
import { rangeText } from './WorkoutDetail';

/** The laps of a ride in the shape the velodrome draws. */
function lapSegments(ride: Ride, s: Streams): Segment[] {
  return ride.laps.map((l, index) => {
    const from = s.target[Math.min(l.end - 1, l.start + 1)] ?? l.power ?? 0;
    const to = s.target[Math.max(l.start, l.end - 2)] ?? l.power ?? 0;
    const load = { unit: 'watt', from, to } as const;
    const duration = l.end - l.start;
    return { index, start: l.start, end: l.end, duration, load, line: 0, step: { kind: 'step', duration, load } };
  });
}

function trailOf(s: Streams, ftp: number, points = 420) {
  const n = s.power.length;
  const k = Math.min(points, n);
  return Array.from({ length: k }, (_, i) => {
    const a = Math.floor((i * n) / k);
    const b = Math.max(a + 1, Math.floor(((i + 1) * n) / k));
    let sum = 0;
    for (let j = a; j < b; j++) sum += s.power[j] ?? 0;
    return { u: (i + 0.5) / k, percent: (sum / (b - a) / ftp) * 100 };
  });
}

export function RideDetail({ id }: { id: string }) {
  const ride = findRide(id);
  const [data, setData] = useState<RideData | null | undefined>();
  const [ref, { width }] = useSize<HTMLDivElement>();
  useEffect(() => {
    void rideData(id).then((d) => setData(d ?? null));
  }, [id]);

  const streams = data?.streams;
  const segments = useMemo(() => (ride && streams ? lapSegments(ride, streams) : []), [ride?.id, streams]);
  const trail = useMemo(() => (ride && streams ? trailOf(streams, ride.ftp) : []), [ride?.id, streams]);

  if (!ride) {
    return (
      <div class="stack">
        <h1>This ride is gone</h1>
        <p>
          <a href={href('/history')}>Back to your history</a>
        </p>
      </div>
    );
  }
  const s = ride.summary;
  const height = Math.min(430, Math.max(280, width * (width < 520 ? 0.78 : 0.52)));
  const workout = ride.workoutId ? findWorkout(ride.workoutId) : null;
  const file = `${dayKey(new Date(ride.startedAt))}-${slug(ride.name)}`;

  const remove = async () => {
    const keep = data ?? null;
    await deleteRide(ride.id);
    go('/history', true);
    toast('Ride deleted', { label: 'Undo', run: () => void putRide({ ...ride, updatedAt: Date.now() }, keep) });
  };

  return (
    <div class="detail">
      <div class="detail-lap" ref={ref} style={{ height: `${height}px` }}>
        {width > 0 && streams && (
          <Velodrome segments={segments} ftp={ride.ftp} width={width} height={height} band={Math.min(44, Math.max(28, width * 0.062))} margin={4} zone={s.zone} trail={trail}>
            <div class="next-card next-card-plain">
              <div class="next-body">
                <h1 class="next-name">
                  <Name>{ride.name}</Name>
                </h1>
                <p class="next-meta">
                  <span>
                    {longDay(ride.startedAt)}, {time(ride.startedAt)}
                  </span>
                </p>
              </div>
            </div>
          </Velodrome>
        )}
      </div>

      <div class="detail-side">
        {ride.demo && <p class="notice">This is a demo ride. It isn't counted in your fitness, and it stays on this device.</p>}
        <Taught ride={ride} />
        <dl class="facts">
          <Fact value={clock(s.seconds)} label="ridden" />
          <Fact value={s.load} label="load" />
          <Fact value={s.power} label="W average" />
          <Fact value={s.np} label="W normalized" />
          {s.heart && <Fact value={s.heart} label="bpm average" />}
          {s.maxHeart && <Fact value={s.maxHeart} label="bpm highest" />}
          <Fact value={s.kcal} label="kcal" />
          <Fact value={one(s.distance / 1000)} label="km on the flat" />
        </dl>
        <Reading ride={ride} />
        {STRAVA_CONNECTION && <StravaState id={ride.id} />}
        {!ride.demo && ride.workoutId?.startsWith(PLANNED) && plan.value && (
          <p class="soft">
            Part of your plan. <a href={href('/plan')}>See your week</a>
          </p>
        )}
      </div>

      {ride.test && !ride.demo && <TestResult ride={ride} />}

      <section class="detail-wide">
        <h2 class="sr">Charts</h2>
        {data === null ? <p class="soft">The second-by-second data of this ride is not on this device.</p> : streams && <RideChart streams={streams} laps={ride.laps} summary={s} ftp={ride.ftp} />}
      </section>

      <section>
        <h2>Power zones</h2>
        <ZoneBars seconds={s.powerZones} label={(z) => POWER_ZONES[z - 1]!.name} range={(z) => rangeText(z, ride.ftp)} />
      </section>
      {s.heartZones ? (
        <section>
          <h2>Heart rate zones</h2>
          <ZoneBars
            seconds={s.heartZones}
            label={(z) => HEART_ZONES[z - 1]!.name}
            range={(z) => {
              const low = z === 1 ? 0 : Math.round((HEART_ZONES[z - 2]!.upTo / 100) * ride.maxHr) + 1;
              return z === 5 ? `over ${low - 1} bpm` : z === 1 ? `up to ${Math.round(0.6 * ride.maxHr)} bpm` : `${low} to ${Math.round((HEART_ZONES[z - 1]!.upTo / 100) * ride.maxHr)} bpm`;
            }}
          />
        </section>
      ) : (
        <section>
          <h2>Heart rate zones</h2>
          <p class="soft">No heart rate on this ride. Connect a strap or a COROS watch before you start and it will show up here.</p>
        </section>
      )}

      <section class="detail-wide">
        <h2>Steps</h2>
        <Laps ride={ride} />
      </section>

      <section>
        <h2>Best efforts</h2>
        <Peaks ride={ride} />
      </section>
      <section>
        <h2>How it felt</h2>
        <Feel ride={ride} />
      </section>

      <div class="actions detail-wide">
        {data && (
          <>
            {!ride.demo && <SendToStrava ride={ride} data={data} file={file} />}
            <button class="btn btn-line" onClick={() => saveFile(`${file}.fit`, encodeFit(ride, data), 'application/vnd.ant.fit')}>
              Save .fit for Garmin and others
            </button>
            <button class="btn btn-line" onClick={() => saveFile(`${file}.csv`, encodeCsv(data), 'text/csv')}>
              Save .csv
            </button>
          </>
        )}
        {workout && (
          <button class="btn btn-line" onClick={() => startWorkout(workout)}>
            Ride it again
          </button>
        )}
        <button class="btn btn-line" onClick={() => void remove()}>
          Delete ride
        </button>
      </div>
    </div>
  );
}

const Fact = ({ value, label }: { value: string | number; label: string }) => (
  <div>
    <dd class="num">{value}</dd>
    <dt>{label}</dt>
  </div>
);

/** What the numbers say, in sentences. Only what this ride can support. */
function Reading({ ride }: { ride: Ride }) {
  const s = ride.summary;
  const lines: string[] = [];
  if (s.onTarget !== null) lines.push(`The power was on target ${Math.round(s.onTarget * 100)}% of the time${s.cadenceHeld != null ? `, your cadence in its range ${Math.round(s.cadenceHeld * 100)}%` : ''}.`);
  if (s.drift !== null) {
    const d = Math.abs(s.drift);
    lines.push(
      s.drift > 5
        ? `Your heart worked ${one(d)}% harder for the same power in the second half. That is a sign of tiring, heat or too little to drink.`
        : `Power and heart rate stayed within ${one(d)}% of each other from start to finish, which is steady.`,
    );
  }
  if (s.recovery !== null) lines.push(`After an effort your heart rate dropped by up to ${s.recovery} beats within a minute.`);
  if (!lines.length) return null;
  return <p>{lines.join(' ')}</p>;
}

function TestResult({ ride }: { ride: Ride }) {
  const r = ftpFromTest(ride.test!, ride.summary);
  const now = profile.value.ftp;
  return (
    <div class="notice detail-wide">
      {r ? (
        <>
          <p>
            <b>This test puts your FTP at {r.ftp} W</b>, {r.basis}. {r.ftp === now ? 'That is what Derny already uses.' : `Derny uses ${now} W now.`}
          </p>
          {r.ftp !== now && (
            <button class="btn btn-main btn-small" onClick={() => void saveProfile({ ftp: r.ftp, set: true }, { by: 'test', ride: ride.id, from: now }).then(() => toast(`FTP is now ${r.ftp} W`))}>
              Use {r.ftp} W
            </button>
          )}
        </>
      ) : (
        <p>The test was too short to say anything about your FTP. Ride it until you can't hold the power any more.</p>
      )}
    </div>
  );
}

function Laps({ ride }: { ride: Ride }) {
  const heart = ride.laps.some((l) => l.heart);
  return (
    <div class="numbers-scroll">
      <table class="laps">
        <thead>
          <tr>
            <th>Step</th>
            <th>Time</th>
            <th>Target</th>
            <th>Watts</th>
            {heart && <th>bpm</th>}
            <th>rpm</th>
          </tr>
        </thead>
        <tbody>
          {ride.laps.map((l, i) => (
            <tr key={i}>
              <td>
                <i style={{ background: `var(--z${l.zone})` }} />
                {l.name}
              </td>
              <td>{clock(l.end - l.start)}</td>
              <td>{l.target ?? '–'}</td>
              <td>{l.power ?? '–'}</td>
              {heart && <td>{l.heart ?? '–'}</td>}
              <td>{l.cadence ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Peaks({ ride }: { ride: Ride }) {
  const best = useMemo(() => {
    const out: Record<number, number> = {};
    for (const r of realRides.value) if (r.id !== ride.id) for (const [d, w] of Object.entries(r.summary.peaks)) out[+d] = Math.max(out[+d] ?? 0, w);
    return out;
  }, [ride.id, realRides.value]);
  const spans = PEAK_DURATIONS.filter((d) => ride.summary.peaks[d]);
  if (!spans.length) return <p class="soft">This ride was too short for best efforts.</p>;
  return (
    <table class="laps peaks">
      <tbody>
        {spans.map((d) => {
          const w = ride.summary.peaks[d]!;
          const record = !ride.demo && best[d] !== undefined && w > best[d]!;
          return (
            <tr key={d}>
              <td>{spanLabel(d)}</td>
              <td>
                <b>{w} W</b>
              </td>
              <td>{one(w / ride.weight)} W/kg</td>
              <td>{record ? 'your best' : ''}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Feel({ ride }: { ride: Ride }) {
  const [note, setNote] = useState(ride.note ?? '');
  return (
    <div class="feel">
      <EffortPicker value={ride.effort} onPick={(n) => void rateRide(ride.id, ride.effort === n ? undefined : n)} />
      <label class="field">
        <span>Notes</span>
        <textarea class="input" rows={3} value={note} placeholder="Legs, sleep, what to change next time" onInput={(e) => setNote(e.currentTarget.value)} onBlur={() => note !== (ride.note ?? '') && void updateRide(ride.id, { note: note.trim() || undefined }).then(() => toast('Note saved'))} />
      </label>
    </div>
  );
}

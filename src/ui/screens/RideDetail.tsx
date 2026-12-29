import { useEffect, useMemo, useState } from 'preact/hooks';
import { STRAVA_CONNECTION } from '../../lib/features';
import { encodeCsv } from '../../lib/files/csv';
import { encodeFit } from '../../lib/files/fit';
import { saveFile, slug } from '../../lib/files/save';
import { changeBy, lessonOf } from '../../lib/fitness/now';
import { dayKey } from '../../lib/metrics/form';
import { hm } from '../../lib/span';
import { PEAK_DURATIONS } from '../../lib/metrics/power';
import { HEART_ZONES, POWER_ZONES, powerZone } from '../../lib/metrics/zones';
import { climbingOf, routeOf } from '../../lib/route/road';
import { rateRide } from '../../lib/plan/live';
import type { Streams } from '../../lib/ride/engine';
import { ftpFromTest, trusted } from '../../lib/ride/summary';
import type { Ride, RideData } from '../../lib/ride/types';
import { deleteRide, findRide, findWorkout, profile, putRide, realRides, rideData, saveProfile, updateRide } from '../../lib/store/state';
import type { Segment } from '../../lib/workout/types';
import { RideChart } from '../charts/RideChart';
import { spanLabel } from '../charts/Trends';
import { EffortPicker } from '../components/Effort';
import { Facts, Fold } from '../components/Facts';
import { Name } from '../components/Name';
import { RoadView } from '../components/RoadView';
import { runsOf } from '../components/runs';
import { SendToStrava, StravaState } from '../components/SendToStrava';
import { asksFor, Keep, Taught } from '../components/Taught';
import { Velodrome } from '../components/Velodrome';
import { ZoneBars } from '../components/ZoneBars';
import { clock, day, one, time } from '../format';
import { useSize } from '../hooks';
import { go, href } from '../router';
import { toast } from '../toast';
import { startWorkout } from './Home';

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

  const streams = useMemo(() => data && ride && trusted(data.streams, ride.pauses).streams, [ride?.id, data]);
  const segments = useMemo(() => (ride && streams ? lapSegments(ride, streams) : []), [ride?.id, streams]);
  const trail = useMemo(() => (ride && streams ? trailOf(streams, ride.ftp) : []), [ride?.id, streams]);
  /** What was ridden of the road, with the watts that it took. */
  const ridden = useMemo(
    () =>
      (ride?.laps ?? []).flatMap((l) =>
        l.road && l.road[1] - l.road[0] > 0.01 ? [{ from: l.road[0], to: l.road[1], zone: powerZone(l.power ?? 0, ride!.ftp), watts: l.power ?? 0, start: l.start, seconds: l.end - l.start }] : [],
      ),
    [ride],
  );
  const road = ridden.length ? routeOf(ride!.course?.route ?? '') : null;

  if (!ride) {
    return (
      <div class="stack">
        <h1>This ride is gone</h1>
        <p>
          <a href={href('/history')}>History</a>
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
                    {day(ride.startedAt)}, {time(ride.startedAt)}
                  </span>
                </p>
              </div>
            </div>
          </Velodrome>
        )}
      </div>

      <div class="detail-side">
        {ride.demo && <p class="notice">Demo ride, not counted</p>}
        {ride.test && !ride.demo && <TestResult ride={ride} />}
        <Taught ride={ride} />
        <Facts
          list={[
            s.seconds < 3600 ? [clock(s.seconds), 'min'] : [hm(s.seconds / 60), 'h'],
            [s.load, 'load'],
            [s.power, 'W'],
            [s.np, 'W normalized'],
            [s.heart, 'bpm'],
            [s.maxHeart, 'bpm max'],
            [s.cadence, 'rpm'],
            [s.kcal, 'kcal'],
            [share(s.onTarget), 'on target'],
            [share(s.cadenceHeld), 'rpm in range'],
            [s.drift !== null && `${one(s.drift).replace('-', '−')}%`, 'heart drift'],
            [s.recovery !== null && `−${s.recovery}`, 'bpm in 1 min'],
          ]}
        />
        {STRAVA_CONNECTION && <StravaState id={ride.id} />}
      </div>

      <section class="detail-wide">
        <h2 class="sr">Charts</h2>
        {data === null ? <p class="soft">Charts are only on the device you rode with.</p> : streams && <RideChart streams={streams} laps={ride.laps} summary={s} ftp={ride.ftp} />}
      </section>

      {road && (
        <section class="detail-wide">
          <h2>Road</h2>
          <div class="road-facts">
            <Facts
              list={[
                [one(ridden.reduce((a, p) => a + p.to - p.from, 0)), 'km'],
                [climbingOf(road, ...runsOf(ridden.map((p) => ({ ...p, zone: 0 })))), 'm up'],
                [!ride.course!.timed && one((ridden.reduce((a, p) => a + p.to - p.from, 0) / ridden.reduce((a, p) => a + p.seconds, 0)) * 3600), 'km/h'],
              ]}
            />
          </div>
          <RoadView route={road} parts={ridden} />
        </section>
      )}

      <section>
        <h2>Power zones</h2>
        <ZoneBars seconds={s.powerZones} label={(z) => POWER_ZONES[z - 1]!.name} />
      </section>
      {s.heartZones && (
        <section>
          <h2>Heart rate zones</h2>
          <ZoneBars seconds={s.heartZones} label={(z) => HEART_ZONES[z - 1]!.name} />
        </section>
      )}

      <section>
        <h2>Effort</h2>
        <Feel ride={ride} />
      </section>
      <section>
        <Fold title="Steps">
          <Laps ride={ride} />
        </Fold>
        {Object.keys(s.peaks).length > 0 && (
          <Fold title="Best efforts">
            <Peaks ride={ride} />
          </Fold>
        )}
      </section>

      <div class="actions detail-wide">
        {workout && (
          <button class="btn" onClick={() => startWorkout(workout)}>
            Ride again
          </button>
        )}
        {data && (
          <>
            {!ride.demo && <SendToStrava ride={ride} data={data} file={file} />}
            <button class="btn btn-line" onClick={() => saveFile(`${file}.fit`, encodeFit(ride, data), 'application/vnd.ant.fit')}>
              .fit
            </button>
            <button class="btn btn-line" onClick={() => saveFile(`${file}.csv`, encodeCsv(data), 'text/csv')}>
              .csv
            </button>
          </>
        )}
        <button class="btn btn-line" onClick={() => void remove()}>
          Delete
        </button>
      </div>
    </div>
  );
}

const share = (x: number | null | undefined) => (x === null || x === undefined ? null : `${Math.round(x * 100)}%`);

/** What a test has shown, and what has become of the FTP. */
function TestResult({ ride }: { ride: Ride }) {
  const r = ftpFromTest(ride.test!, ride.summary);
  const { ftp: now, learn } = profile.value;
  const change = changeBy(ride.id);
  const counts = lessonOf(ride.id)?.because.test !== undefined;
  if (!r) return <p class="notice">Too short to set your FTP</p>;
  return (
    <div class="notice">
      <p>
        <b>{change?.from ? `FTP ${change.ftp} W, was ${change.from}` : `FTP ${r.ftp} W`}</b>
        <br />
        <span class="soft">
          {change && change.ftp !== r.ftp ? `Test: ${r.ftp} W, ${r.basis}. Your other rides count too.` : r.basis}
          {!counts && '. Only counts if it was all you had'}
        </span>
      </p>
      <Keep ride={ride} />
      {r.ftp !== now && (learn === false || !counts) && (
        <button class="btn btn-main btn-small" onClick={() => void saveProfile({ ftp: r.ftp, set: true }, { by: 'test', ride: ride.id, from: now }).then(() => toast(`FTP is now ${r.ftp} W`))}>
          Use {r.ftp} W
        </button>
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
            <th>W</th>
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
              <td>{record ? 'record' : ''}</td>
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
      {!asksFor(ride) && <EffortPicker value={ride.effort} onPick={(n) => void rateRide(ride.id, ride.effort === n ? undefined : n)} />}
      <textarea
        class="input"
        rows={2}
        value={note}
        aria-label="Notes"
        placeholder="Notes"
        onInput={(e) => setNote(e.currentTarget.value)}
        onBlur={() => note !== (ride.note ?? '') && void updateRide(ride.id, { note: note.trim() || undefined }).then(() => toast('Note saved'))}
      />
    </div>
  );
}

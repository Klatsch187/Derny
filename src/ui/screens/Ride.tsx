import { useSignal } from '@preact/signals';
import { render } from 'preact';
import { useEffect, useMemo } from 'preact/hooks';
import { host } from '../../lib/host';
import { heartZone, powerZone } from '../../lib/metrics/zones';
import { BIAS, GRADE } from '../../lib/ride/engine';
import { closeSession, type RideSession } from '../../lib/ride/session';
import { demo, heartRate, strap, trainer, trainerReady } from '../../lib/store/devices';
import { prefs, profile } from '../../lib/store/state';
import { planStats, segmentName, segmentZone, targetWatts } from '../../lib/workout/plan';
import type { Range, Segment } from '../../lib/workout/types';
import type { Pace } from '../../lib/ride/cadence';
import { Devices, startDemo } from '../components/Devices';
import { Name } from '../components/Name';
import { Sheet } from '../components/Sheet';
import { paint, Velodrome, type Tone } from '../components/Velodrome';
import { clock, minutes } from '../format';
import { useKeys, useSize } from '../hooks';
import { IconBack, IconClose, IconMinus, IconPause, IconPlay, IconPlus, IconPopOut, IconSkip, IconSound } from '../icons';
import { go } from '../router';
import { clearToast, toast } from '../toast';

/** How long a step takes, the way you'd say it. */
const span = (s: number) => (s % 60 === 0 && s >= 60 ? `${s / 60} min` : s < 60 ? `${s} s` : clock(s));

const at = (s: Segment, ftp: number, bias: number): string => {
  const a = targetWatts(s.load, 0, ftp);
  const b = targetWatts(s.load, 1, ftp);
  if (a === null || b === null) return 'free ride';
  const w = (x: number) => Math.round((x * bias) / 100);
  return a === b ? `at ${w(a)} W` : `${w(a)} to ${w(b)} W`;
};

/** Colour says how hard the step is. Too slow and it goes out, too fast and it burns white. */
const toneOf = (pace: Pace): Tone | undefined => (!prefs.value.cadenceLight || pace === 'right' ? undefined : pace === 'slow' ? 'dark' : 'light');

export function RideScreen({ session: s }: { session: RideSession }) {
  const e = s.engine;
  const phase = e.phase.value;
  const [size, dims] = useSize<HTMLDivElement>();
  const ending = useSignal(false);
  const key = useMemo(() => planStats(s.segments, s.ftp).zone, [s]);

  useEffect(() => {
    document.body.classList.add('riding');
    clearToast();
    return () => document.body.classList.remove('riding');
  }, []);

  // Leaving with the browser's back button would drop the ride; keep it on screen instead.
  useEffect(() => {
    const onHash = () => {
      const p = e.phase.peek();
      if (p === 'running' || p === 'paused') {
        location.hash = '/ride';
        e.pause();
        ending.value = true;
      } else if (p !== 'done') closeSession();
    };
    const onUnload = (ev: BeforeUnloadEvent) => {
      if (e.phase.peek() === 'running' && !s.simulated) ev.preventDefault();
    };
    addEventListener('hashchange', onHash);
    addEventListener('beforeunload', onUnload);
    return () => {
      removeEventListener('hashchange', onHash);
      removeEventListener('beforeunload', onUnload);
    };
  }, [s]);

  useKeys((ev) => {
    const act: Record<string, () => void> = {
      ' ': () => (phase === 'running' ? e.pause() : phase === 'paused' ? s.resume() : phase === 'ready' && trainerReady.value ? s.start() : undefined),
      ArrowRight: () => e.skip(),
      ArrowLeft: () => e.back(),
      ArrowUp: () => harder(s, 1),
      ArrowDown: () => harder(s, -1),
    };
    const fn = act[ev.key];
    if (!fn) return;
    ev.preventDefault();
    fn();
  });

  const active = phase === 'running' || phase === 'paused';
  const total = e.total;
  const seg = e.segment.value;
  const place = Math.min(1, e.position.value / total);
  const watts = s.power.value;
  const zone = phase === 'ready' || phase === 'armed' ? key : phase === 'paused' ? null : !seg ? 1 : segmentZone(seg, s.ftp) ? powerZone(e.target.value ?? 0, s.ftp) : 0;
  const { width, height } = dims;
  const portrait = height > width;
  const band = Math.min(58, Math.max(24, Math.min(width, height) * (portrait ? 0.094 : 0.088)));
  const trail = useMemo(() => trailOf(s), [s, s.seconds.value, active]);

  const finish = async () => {
    const id = await s.finish();
    closeSession();
    if (id) go(`/history/${id}`, true);
    else {
      go('/', true);
      toast('That was too short to save');
    }
  };

  if (host.small.value) return <Mini s={s} />;
  return (
    <div class="ride" data-phase={phase}>
      <header class="ride-top">
        <button
          class="icon-btn"
          aria-label={active ? 'End ride' : 'Close'}
          onClick={() => {
            if (active) {
              e.pause();
              ending.value = true;
            } else {
              closeSession();
              go('/');
            }
          }}
        >
          <IconClose />
        </button>
        <div class="ride-title">
          {phase !== 'ready' && <h1>{s.workout.name}</h1>}
          {active && <p class="tnum">{e.complete.value ? `${clock(e.ridden.value)} ridden` : `${clock(total - e.position.value)} to go`}</p>}
        </div>
        <button class="icon-btn" aria-label={prefs.value.sound ? 'Turn sound off' : 'Turn sound on'} onClick={() => s.setSound(!prefs.value.sound)}>
          <IconSound on={prefs.value.sound} />
        </button>
        {(host.popOut || 'documentPictureInPicture' in window) && (
          <button class="icon-btn ride-popout" data-app={host.app ? '' : undefined} aria-label="Show in a small window on top" onClick={() => (host.popOut ? host.popOut() : void popOut(s))}>
            <IconPopOut />
          </button>
        )}
      </header>

      <div class="ride-track" ref={size}>
        <Velodrome
          segments={s.segments}
          ftp={s.ftp}
          width={width}
          height={height}
          band={band}
          margin={6}
          at={active ? place : null}
          now={watts === null ? 0 : (watts / s.ftp) * 100}
          trail={trail}
          zone={zone}
          tone={phase === 'running' ? toneOf(s.pace.value) : undefined}
          flood
        >
          {phase === 'ready' && <Ready s={s} />}
          {phase === 'armed' && (
            <div class="call">
              <p class="call-big num">Start pedalling</p>
              <p>The clock starts with your first turn.</p>
              {s.aim.value && <p>The trainer holds the watts, you hold the cadence.{prefs.value.cadenceLight && ' Too slow and the colour goes dark, too fast and it goes white.'}</p>}
            </div>
          )}
          {phase === 'running' && <Now s={s} />}
          {phase === 'paused' && (
            <div class="call">
              <p class="call-big num">Paused</p>
              <p>
                {e.pauseReason.value === 'idle' && 'You stopped pedalling. Keep turning to continue.'}
                {e.pauseReason.value === 'lost' && 'The trainer went quiet. The ride continues when it is back.'}
                {e.pauseReason.value === 'manual' && `${clock(e.ridden.value)} ridden so far.`}
              </p>
              <button class="btn" onClick={() => (ending.value = true)}>
                End ride
              </button>
            </div>
          )}
        </Velodrome>
      </div>

      {active && <Totals s={s} />}
      {active && <Controls s={s} onEnd={() => (ending.value = true)} />}
      {active && trainer.value.state.value === 'reconnecting' && (
        <p class="ride-alert" role="alert">
          Lost the trainer. Reconnecting, keep pedalling.
        </p>
      )}
      {active && trainer.value.state.value === 'on' && trainer.value.problem.value && (
        <p class="ride-alert" role="alert">
          {trainer.value.problem.value}
        </p>
      )}
      {active && trainer.value.state.value === 'off' && (
        <div class="ride-alert" role="alert">
          <Devices />
        </div>
      )}

      {ending.value && (
        <Sheet title="End this ride?" onClose={() => (ending.value = false)}>
          <p class="soft">
            {clock(e.ridden.value)} ridden{e.complete.value ? ', workout complete' : `, ${clock(total - e.position.value)} left in the workout`}.
          </p>
          <button class="btn btn-main" onClick={() => void finish()}>
            End and save
          </button>
          <button
            class="btn"
            onClick={() => {
              ending.value = false;
              s.resume();
            }}
          >
            Keep riding
          </button>
          <button
            class="link small"
            onClick={() => {
              void s.discard().then(() => {
                closeSession();
                go('/', true);
                toast('Ride discarded');
              });
            }}
          >
            Discard this ride
          </button>
        </Sheet>
      )}
    </div>
  );
}

/** Actual power along the lap, one point per few pixels. */
function trailOf(s: RideSession) {
  return s.trail().map(({ u, watts }) => ({ u, percent: (watts / s.ftp) * 100 }));
}

function harder(s: RideSession, direction: 1 | -1) {
  const e = s.engine;
  if (e.erg.value && e.target.value !== null) e.setBias(e.bias.value + direction * BIAS.step);
  else e.setGrade(e.grade.value + direction * GRADE.step);
}

/* ---------- before the start ---------- */

function Ready({ s }: { s: RideSession }) {
  const ready = trainerReady.value;
  const stats = useMemo(() => planStats(s.segments, s.ftp), [s]);
  return (
    <div class="ready">
      <h1 class="ready-name">
        <Name>{s.workout.name}</Name>
      </h1>
      <p class="ready-meta">
        {minutes(stats.seconds)}, load {Math.round(stats.load)}, FTP {s.ftp} W
      </p>
      <Devices />
      <button class="btn btn-ink ready-go" disabled={!ready} onClick={() => s.start()}>
        Start
      </button>
      {!ready && (
        <p class="small">
          <button class="link" onClick={startDemo}>
            Try it with a demo trainer
          </button>
        </p>
      )}
    </div>
  );
}

/* ---------- the numbers ---------- */

function Now({ s }: { s: RideSession }) {
  const e = s.engine;
  const seg = e.segment.value;
  const target = e.target.value;
  const next = s.segments[(seg?.index ?? 0) + 1];
  const left = seg ? seg.end - e.position.value : e.ridden.value;
  const hr = heartRate.value;
  const aim = s.aim.value;
  return (
    <div class="now">
      <p class="now-step">
        {s.message.value ? (
          <b>{s.message.value}</b>
        ) : (
          <>
            <b>{seg ? segmentName(seg, s.segments, s.ftp) : 'Workout complete'}</b>
            {seg?.reps && (
              <span>
                {seg.rep} of {seg.reps}
                {seg.sets ? `, set ${seg.set}` : ''}
              </span>
            )}
          </>
        )}
      </p>
      <p class="now-time num tnum" role="timer" aria-label="Time left in this step">
        {seg ? clock(Math.ceil(left - 0.05)) : `+${clock(e.position.value - e.total)}`}
      </p>
      {aim ? <Legs s={s} aim={aim} /> : <Power s={s} target={target} />}
      <div class="now-body">
        <p>
          <span class="now-mid num tnum">{hr ?? '–'}</span>
          <small>{hr ? `bpm, zone ${heartZone(hr, profile.value.maxHr)}` : strap.value.silent.value ? (strap.value.watch.value ? 'open Broadcast HR' : 'no skin contact') : 'bpm'}</small>
        </p>
        {aim ? (
          <p>
            <span class="now-mid num tnum">{s.power.value ?? '–'}</span>
            <small>W, target {Math.round(target!)}</small>
          </p>
        ) : (
          <p>
            <span class="now-mid num tnum">{s.cadence.value ?? '–'}</span>
            <small>rpm</small>
          </p>
        )}
      </div>
      <p class="now-next">
        {next ? `Then ${span(next.duration)} ${at(next, s.ftp, e.bias.value)}` : seg ? 'Last step' : 'Keep spinning, or end the ride'}
      </p>
    </div>
  );
}

/** The trainer holds the watts, so what is left to do is to keep the legs turning at the right speed. */
function Legs({ s, aim }: { s: RideSession; aim: Range }) {
  const rpm = s.cadence.value;
  const pace = s.pace.value;
  return (
    <div class="now-main" data-pace={pace}>
      <p class="now-big num tnum">
        <span class="sr">Cadence </span>
        {rpm ?? '–'}
      </p>
      <Gauge rpm={rpm} aim={aim} />
      <p class="now-target" role="status">
        {s.engine.easing.value ? (
          <b>Lighter for a moment, spin up</b>
        ) : pace === 'slow' ? (
          <>
            <Arrow /> <b>Faster</b>, at least {aim.from}
          </>
        ) : pace === 'fast' ? (
          <>
            <Arrow down /> <b>Slower</b>, at most {aim.to}
          </>
        ) : (
          `hold ${aim.from} to ${aim.to} rpm`
        )}
      </p>
    </div>
  );
}

/** Without a trainer that holds them, the watts are what the legs have to keep an eye on. */
function Power({ s, target }: { s: RideSession; target: number | null }) {
  return (
    <div class="now-main">
      <p class="now-big num tnum">
        <span class="sr">Power </span>
        {s.power.value ?? '–'}
      </p>
      {target !== null && <Needle power={s.power.value} target={target} />}
      <p class="now-target">{target === null ? `watts at ${s.engine.grade.value.toFixed(1)}% grade` : `watts, target ${Math.round(target)}`}</p>
    </div>
  );
}

const Arrow = ({ down = false }: { down?: boolean }) => (
  <svg class="now-arrow" viewBox="0 0 12 11" aria-hidden="true">
    <path d={down ? 'M1 1h10L6 10z' : 'M1 10h10L6 1z'} fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
  </svg>
);

/** Turns per minute that the scale shows beyond each end of the range. */
const BEYOND = 24;

/** The range on a scale, with a dot for the legs. */
function Gauge({ rpm, aim }: { rpm: number | null; aim: Range }) {
  const place = (x: number) => Math.min(100, Math.max(0, ((x - aim.from + BEYOND) / (aim.to - aim.from + 2 * BEYOND)) * 100));
  return (
    <span class="gauge" aria-hidden="true">
      <u style={{ left: `${place(aim.from)}%`, right: `${100 - place(aim.to)}%` }} />
      {rpm !== null && <i style={{ left: `${place(rpm)}%` }} />}
    </span>
  );
}

/** How far the legs are from the target: the dot chases the mark in the middle. */
function Needle({ power, target }: { power: number | null; target: number }) {
  const off = power === null ? 0 : Math.max(-1, Math.min(1, (power - target) / Math.max(40, target * 0.25)));
  return (
    <span class="needle" aria-hidden="true">
      <i style={{ left: `${50 + off * 50}%` }} />
    </span>
  );
}

function Totals({ s }: { s: RideSession }) {
  const t = s.totals.value;
  const items: [string | number, string][] = [
    [t.power, 'W average'],
    [t.np, 'W normalized'],
    [t.load, 'load'],
    [t.kcal, 'kcal'],
  ];
  return (
    <dl class="ride-totals">
      {items.map(([v, label]) => (
        <div key={label}>
          <dd class="num tnum">{v}</dd>
          <dt>{label}</dt>
        </div>
      ))}
    </dl>
  );
}

function Controls({ s, onEnd }: { s: RideSession; onEnd(): void }) {
  const e = s.engine;
  const running = e.phase.value === 'running';
  const following = e.erg.value && e.target.value !== null;
  return (
    <footer class="ride-controls">
      <div class="stepper">
        <button onClick={() => harder(s, -1)} aria-label={following ? 'Easier' : 'Less steep'}>
          <IconMinus />
        </button>
        <p>
          <b class="num tnum">{following ? `${e.bias.value}%` : `${e.grade.value.toFixed(1)}%`}</b>
          <small>{following ? 'intensity' : 'grade'}</small>
        </p>
        <button onClick={() => harder(s, 1)} aria-label={following ? 'Harder' : 'Steeper'}>
          <IconPlus />
        </button>
      </div>
      <div class="transport">
        <button class="icon-btn" onClick={() => e.back()} aria-label="Back to the start of this step">
          <IconBack />
        </button>
        {e.complete.value ? (
          <button class="btn btn-main transport-main" onClick={onEnd}>
            End ride
          </button>
        ) : (
          <button class="btn btn-main transport-main" onClick={() => (running ? e.pause() : s.resume())}>
            {running ? <IconPause /> : <IconPlay />}
            {running ? 'Pause' : 'Resume'}
          </button>
        )}
        <button class="icon-btn" onClick={() => e.skip()} disabled={e.complete.value} aria-label="Skip to the next step">
          <IconSkip />
        </button>
      </div>
      <div class="ride-extra">
        <button class="erg" role="switch" aria-checked={e.erg.value} onClick={() => e.setErg(!e.erg.value)}>
          <span>{e.erg.value ? 'Trainer holds the target' : 'You choose the grade'}</span>
        </button>
        {s.simulated && (
          <div class="choice demo-speed" role="group" aria-label="Demo speed">
            {[1, 10, 60].map((r) => (
              <button key={r} aria-pressed={demo.trainer.rate.value === r} onClick={() => (demo.trainer.rate.value = r)}>
                {r}x
              </button>
            ))}
          </div>
        )}
      </div>
    </footer>
  );
}

/* ---------- small window on top of other apps ---------- */

interface PictureInPicture {
  requestWindow(o: { width: number; height: number }): Promise<Window>;
}

async function popOut(s: RideSession) {
  const api = (window as unknown as { documentPictureInPicture: PictureInPicture }).documentPictureInPicture;
  const w = await api.requestWindow({ width: 340, height: 210 });
  for (const el of document.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('link[rel=stylesheet], style')) {
    const copy = el.cloneNode(true) as typeof el;
    if (copy instanceof HTMLLinkElement) copy.href = (el as HTMLLinkElement).href; // absolute, so fonts are found too
    w.document.head.append(copy);
  }
  const root = w.document.createElement('div');
  w.document.body.append(root);
  render(<Mini s={s} />, root);
  w.addEventListener('pagehide', () => render(null, root));
}

function Mini({ s }: { s: RideSession }) {
  const e = s.engine;
  const seg = e.segment.value;
  const target = e.target.value;
  const paused = e.phase.value !== 'running';
  const zone = paused ? null : target === null ? 0 : powerZone(target, s.ftp);
  const pace = s.pace.value;
  const tone = paused ? undefined : toneOf(pace);
  const aim = s.aim.value;
  return (
    <div class="pip" style={{ background: paint(zone, tone), color: tone === 'dark' || (!tone && !zone) ? 'var(--chalk)' : 'var(--ink)' }}>
      <p class="pip-time num tnum">{seg ? clock(Math.ceil(seg.end - e.position.value)) : clock(e.ridden.value)}</p>
      {aim ? (
        <p class="pip-lead num tnum">
          {s.cadence.value ?? '–'}
          <small> rpm, {pace === 'slow' ? 'faster' : pace === 'fast' ? 'slower' : `${aim.from} to ${aim.to}`}</small>
        </p>
      ) : (
        <p class="pip-lead num tnum">
          {s.power.value ?? '–'}
          <small>{target === null ? ' W' : ` of ${Math.round(target)} W`}</small>
        </p>
      )}
      <p class="pip-more tnum">
        {aim ? `${s.power.value ?? '–'} W` : `${s.cadence.value ?? '–'} rpm`}, {heartRate.value ?? '–'} bpm
      </p>
    </div>
  );
}

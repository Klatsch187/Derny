import { computed, effect, signal, untracked } from '@preact/signals';
import { host } from '../host';
import { kvDelete, kvGet, kvSet } from '../store/db';
import { demo, heartRate, strap, trainer, trainerReady, usingDemo } from '../store/devices';
import { takeIn } from '../plan/live';
import { announceRide, newId, prefs, profile, putRide, realRides, savePrefs, whoRides } from '../store/state';
import { speedOn, type Who } from '../route/pace';
import { roadOf } from '../route/rides';
import { slopeAt } from '../route/road';
import { expand, parseProgram } from '../workout/parse';
import { targetWatts } from '../workout/plan';
import type { Range, Segment, Workout } from '../workout/types';
import { aimFor, Pacer, TOO_SHORT, TYPICAL, usualCadence, type Pace } from './cadence';
import { cues, spokenStep } from './cues';
import { RideEngine, type EngineSnapshot } from './engine';
import { summarize, summarizeLaps, trusted } from './summary';
import type { Ride, RideData } from './types';

/** Milliseconds that can run faster than real time, for the demo. */
class Clock {
  private base = 0;
  private from = performance.now();
  private rate = 1;
  now = () => this.base + (performance.now() - this.from) * this.rate;
  setRate(rate: number) {
    this.base = this.now();
    this.from = performance.now();
    this.rate = rate;
  }
}

export interface Draft {
  workout: Workout;
  ftp: number;
  engine: EngineSnapshot;
  rr: number[];
  rrCount: number[];
  savedAt: number;
}

const BINS = 480;

/** The cadence the rider is comfortable with: their own word for it, or what their rides say. */
export const ownCadence = () => profile.value.cadence ?? usualCadence(realRides.value) ?? TYPICAL;

/** The cadence for each step of a workout. */
export const aimsOf = (workout: Pick<Workout, 'builtin'>, segments: Segment[], ftp: number, own = ownCadence()): Range[] => segments.map((s) => aimFor(s, ftp, own, !!workout.builtin));

/** One ride: the engine plus everything around it (devices, sound, screen lock, saving). */
export class RideSession {
  readonly engine: RideEngine;
  readonly segments: Segment[];
  readonly ftp: number;

  /** Power averaged over three seconds, which is calm enough to read. */
  readonly power = signal<number | null>(null);
  readonly cadence = signal<number | null>(null);
  /** Where the cadence should be, one range per step. */
  readonly aims: Range[];
  /** The range for right now. Null while the rider sets the resistance: then the watts are up to the legs too. */
  readonly aim = computed<Range | null>(() => {
    const e = this.engine;
    return e.erg.value && e.target.value !== null ? (this.aims[e.index.value] ?? this.after) : null;
  });
  readonly pace = signal<Pace>('right');
  /** Goes up every recorded second; charts depend on it. */
  readonly seconds = signal(0);
  readonly message = computed(() => {
    const e = this.engine;
    const s = e.segment.value;
    return s?.note && e.position.value - s.start < 20 ? s.note : null;
  });

  /** The road under the wheels, if the workout follows one. */
  readonly road: ReturnType<typeof roadOf>;
  private readonly who: Who;
  /** Where on it the rider is. Beside the road, during the warm-up or a rest, it is where they get on it next. */
  readonly km = computed<number | null>(() => {
    const e = this.engine;
    if (!this.road) return null;
    const i = e.index.value;
    const leg = this.road.legs[i];
    const seg = this.segments[i];
    if (leg && seg) return leg[0] + (leg[1] - leg[0]) * Math.min(1, Math.max(0, e.position.value - seg.start) / seg.duration);
    return this.road.legs.slice(i).find((l) => l)?.[0] ?? this.road.legs.findLast((l) => l)?.[1] ?? null;
  });
  /** Whether this step is on the road. */
  readonly rolling = computed(() => !!this.road?.legs[this.engine.index.value]);
  /** Metres per second on it. */
  readonly speed = computed<number | null>(() => {
    const e = this.engine;
    const watts = e.phase.value === 'running' ? (this.power.value ?? e.target.value) : null;
    return watts === null || !this.road || !this.rolling.value ? null : speedOn(watts, slopeAt(this.road.route, this.km.value!), this.who);
  });
  /** Seconds until the step and the workout are over, at the intensity of now. */
  readonly stepLeft = computed(() => {
    const e = this.engine;
    const seg = e.segment.value;
    if (!seg) return 0;
    const planned = targetWatts(seg.load, 0.5, this.ftp);
    const share = e.erg.value ? e.bias.value / 100 : planned ? (this.power.value ?? planned) / planned : 1;
    return this.secondsFrom(seg, e.position.value, share);
  });
  readonly left = computed(() => {
    const e = this.engine;
    const seg = e.segment.value;
    return seg ? this.stepLeft.value + this.later.value : 0;
  });
  private readonly later = computed(() => {
    const e = this.engine;
    const share = e.erg.value ? e.bias.value / 100 : 1;
    return this.segments.slice(e.index.value + 1).reduce((a, s) => a + this.secondsFrom(s, s.start, share), 0);
  });

  /** True once any part of the ride came from the demo trainer; such rides don't count. */
  get simulated() {
    return this.demoUsed || usingDemo.value;
  }

  private demoUsed = false;
  private clock = new Clock();
  private stops: (() => void)[] = [];
  private recent: { t: number; watts: number }[] = [];
  private rr: number[] = [];
  private rrCount: number[] = [];
  private rrPending: number[] = [];
  private binSum = new Float64Array(BINS);
  private binN = new Uint32Array(BINS);
  private lastBin = -1;
  private finished = false;
  private pacer = new Pacer();
  /** Once the workout is over. */
  private readonly after: Range;

  constructor(
    readonly workout: Workout,
    draft?: Draft,
  ) {
    this.ftp = draft?.ftp ?? profile.value.ftp;
    this.segments = expand(parseProgram(workout.text));
    this.road = roadOf(workout.course, this.segments.length);
    this.who = { ...untracked(whoRides), ftp: this.ftp };
    const own = untracked(ownCadence);
    this.aims = aimsOf(workout, this.segments, this.ftp, own);
    this.after = aimFor(null, this.ftp, own, true);
    this.engine = new RideEngine({
      segments: this.segments,
      ftp: this.ftp,
      now: this.clock.now,
      hasTrainer: () => trainerReady.peek(),
      autoPause: () => prefs.value.autoPause,
      letGo: () => !workout.test,
      ...(this.road ? { rate: (seg: Segment, position: number, watts: number, planned: number) => this.rateOn(seg, position, watts / planned, planned) } : {}),
      setLoad: (c) => {
        const t = trainer.peek();
        if (c.kind === 'power') t.setPower(c.watts);
        else t.setGrade(c.percent);
      },
    });
    if (draft) {
      this.engine.restore(draft.engine, Math.max(0, Date.now() - draft.savedAt));
      this.rr = draft.rr;
      this.rrCount = draft.rrCount;
      this.seconds.value = draft.engine.streams.power.length;
    }
    this.wire();
  }

  /** How fast the rider gets along with a share of the planned watts. Uphill that decides nearly everything, downhill little. */
  private rateOn(s: Segment, position: number, share: number, planned?: number): number {
    const leg = this.road?.timed ? null : this.road?.legs[s.index];
    if (!leg || share === 1) return 1;
    const watts = planned ?? targetWatts(s.load, 0.5, this.ftp) ?? 0;
    const slope = slopeAt(this.road!.route, leg[0] + ((leg[1] - leg[0]) * (position - s.start)) / s.duration);
    return speedOn(watts * share, slope, this.who) / speedOn(watts, slope, this.who);
  }

  /** Seconds from a place in a step to its end, with a share of the planned watts. The slope changes on the way. */
  private secondsFrom(s: Segment, position: number, share: number): number {
    const parts = share === 1 || !this.road?.legs[s.index] ? 1 : 6;
    const part = (s.end - position) / parts;
    let sum = 0;
    for (let i = 0; i < parts; i++) sum += part / Math.min(5, Math.max(0.1, this.rateOn(s, position + part * (i + 0.5), share)));
    return sum;
  }

  private wire() {
    const { engine } = this;
    const listen = (fn: () => void) => this.stops.push(fn);

    // Follow whichever devices are in use, also when the rider switches to the demo before starting.
    const follow = <T>(source: { value: T }, subscribe: (x: T) => () => void) =>
      listen(
        effect(() => {
          const x = source.value;
          return untracked(() => subscribe(x));
        }),
      );
    follow(trainer, (t) =>
      t.onReading((r) => {
        if (r.power !== null) {
          const t = this.clock.now();
          this.recent = [...this.recent.filter((x) => t - x.t < 2600), { t, watts: r.power }];
          this.power.value = Math.round(this.recent.reduce((a, b) => a + b.watts, 0) / this.recent.length);
        }
        this.cadence.value = r.cadence === null ? null : Math.round(r.cadence);
        engine.reading(r);
      }),
    );
    follow(strap, (h) => h.onBeats((rr) => void this.rrPending.push(...rr)));
    listen(effect(() => engine.heart(heartRate.value)));
    listen(effect(() => this.clock.setRate(usingDemo.value ? demo.trainer.rate.value : 1)));

    let previousTarget = 0;
    listen(
      engine.on((e) => {
        if (e.type === 'start' || e.type === 'step' || e.type === 'pause' || e.type === 'resume') this.announce();
        if (e.type === 'step' || e.type === 'resume') this.pacer.settle(), (this.pace.value = 'right');
        switch (e.type) {
          case 'second':
            this.onSecond();
            break;
          case 'countdown':
            cues.count();
            break;
          case 'step': {
            const now = engine.target.peek() ?? previousTarget;
            if (engine.phase.peek() === 'running') {
              if (e.segment) {
                cues.change(now >= previousTarget);
                cues.say(e.segment.note ? `${spokenStep(e.segment.duration, engine.target.peek())}. ${e.segment.note}` : spokenStep(e.segment.duration, engine.target.peek()));
              } else {
                cues.done();
                cues.say('Workout complete.');
              }
            }
            previousTarget = now;
            break;
          }
          case 'pause':
            void this.saveDraft();
            break;
          default:
        }
      }),
    );

    const timer = setInterval(() => engine.tick(), 100);
    listen(() => clearInterval(timer));

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        engine.tick();
        void host.keepAwake(true);
      } else {
        void this.saveDraft();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    listen(() => document.removeEventListener('visibilitychange', onVisibility));
  }

  /** Call from a tap, so the browser allows sound and keeps the screen on. */
  start() {
    cues.unlock();
    void host.keepAwake(true);
    this.engine.start();
  }

  resume() {
    cues.unlock();
    void host.keepAwake(true);
    this.engine.resume();
  }

  /** Turns the beeps on or off during the ride. Call from a tap. */
  setSound(on: boolean) {
    void savePrefs({ sound: on });
    cues.unlock();
  }

  /** Tells the system what is going on, so the ride goes on behind other apps. */
  private announce() {
    const e = this.engine;
    const s = e.segment.peek();
    const now = e.phase.peek() === 'paused' ? 'Paused' : s ? spokenStep(s.duration, e.target.peek()) : 'Workout complete';
    host.riding({ title: this.workout.name, text: now, devices: !this.simulated });
  }

  /** Average power by place in the workout, for drawing the ride onto the lap. */
  trail(): { u: number; watts: number }[] {
    const out: { u: number; watts: number }[] = [];
    for (let i = 0; i < BINS; i++) if (this.binN[i]) out.push({ u: (i + 0.5) / BINS, watts: this.binSum[i]! / this.binN[i]! });
    return out;
  }

  private place(watts: number) {
    if (this.engine.complete.peek()) return;
    const i = Math.min(BINS - 1, Math.floor((this.engine.position.peek() / this.engine.total) * BINS));
    if (i !== this.lastBin) {
      // A repeated step replaces what was drawn there before.
      this.binSum[i] = this.binN[i] = 0;
      this.lastBin = i;
    }
    this.binSum[i]! += watts;
    this.binN[i]!++;
  }

  private onSecond() {
    if (usingDemo.peek()) this.demoUsed = true;
    this.place(this.engine.streams.power.at(-1) ?? 0);
    const { power, cadence } = this.engine.streams;
    const step = this.engine.segment.peek();
    this.pace.value = this.pacer.second(cadence.at(-1) ?? null, step && step.duration < TOO_SHORT ? null : this.aim.peek());
    const beats = this.rrPending.splice(0).map(Math.round);
    this.rr.push(...beats);
    this.rrCount.push(beats.length);
    this.seconds.value = power.length;
    if (power.length % 10 === 0) void this.saveDraft();
  }

  private async saveDraft() {
    if (this.finished || this.simulated || !this.engine.streams.power.length) return;
    const draft: Draft = {
      workout: this.workout,
      ftp: this.ftp,
      engine: this.engine.snapshot(),
      rr: this.rr,
      rrCount: this.rrCount,
      savedAt: Date.now(),
    };
    await kvSet('draft', draft);
  }

  /** Ends the ride and saves it. Returns its id, or null when there is nothing worth keeping. */
  async finish(): Promise<string | null> {
    this.engine.finish();
    const saved = this.engine.streams.power.length >= 10 ? await saveRide(this.workout, this.ftp, this.engine.snapshot(), this.rr, this.rrCount, this.simulated) : null;
    await this.close();
    return saved;
  }

  async discard() {
    this.engine.finish();
    await this.close();
  }

  private async close() {
    this.finished = true;
    this.dispose();
    if (!this.simulated) await kvDelete('draft');
  }

  dispose() {
    if (!this.stops.length) return;
    for (const stop of this.stops.splice(0)) stop();
    trainer.peek().release();
    void host.keepAwake(false);
    host.riding(null);
    if (this.simulated) demo.trainer.rate.value = 1;
  }
}

async function saveRide(workout: Workout, ftp: number, e: EngineSnapshot, rr: number[], rrCount: number[], isDemo: boolean): Promise<string> {
  const segments = expand(parseProgram(workout.text));
  const { maxHr, weight } = profile.value;
  const { streams, lost } = trusted(e.streams, e.pauses);
  const laps = summarizeLaps(e.laps, segments, streams, ftp, aimsOf(workout, segments, ftp), workout.course);
  const ride: Ride = {
    id: newId(),
    startedAt: e.startedAt,
    name: workout.name,
    workoutId: workout.id,
    workoutText: workout.text,
    ...(workout.test ? { test: workout.test } : {}),
    ...(roadOf(workout.course, segments.length) ? { course: workout.course } : {}),
    ftp,
    maxHr,
    weight,
    demo: isDemo,
    laps,
    pauses: e.pauses,
    summary: { ...summarize(streams, laps, { ftp, maxHr, weight }, e.pauses), lost },
    updatedAt: Date.now(),
  };
  const data: RideData = { id: ride.id, streams: e.streams, ...(rr.length ? { rr, rrCount } : {}) };
  await putRide(ride, data);
  // The ride is safe by now. Whatever goes wrong while learning from it must not get in the way.
  if (!isDemo) await takeIn(ride.id).catch((e: unknown) => console.error(e));
  announceRide(ride.id);
  return ride.id;
}

/** The ride in progress, if any. */
export const session = signal<RideSession | null>(null);

export function openSession(workout: Workout, draft?: Draft) {
  session.value?.dispose();
  session.value = new RideSession(workout, draft);
  return session.value;
}

export function closeSession() {
  session.value?.dispose();
  session.value = null;
}

/* ---------- a ride that was cut off ---------- */

export const draft = signal<Draft | null>(null);

export async function loadDraft() {
  draft.value = (await kvGet<Draft>('draft')) ?? null;
}

export async function saveDraftAsRide(): Promise<string | null> {
  const d = draft.value;
  if (!d) return null;
  const id = await saveRide(d.workout, d.ftp, d.engine, d.rr, d.rrCount, false);
  await dropDraft();
  return id;
}

export async function dropDraft() {
  draft.value = null;
  await kvDelete('draft');
}

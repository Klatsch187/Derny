import { computed, effect, signal, untracked } from '@preact/signals';
import { host } from '../host';
import { kcalFromKj, trainingLoad } from '../metrics/power';
import { kvDelete, kvGet, kvSet } from '../store/db';
import { demo, heartRate, strap, trainer, trainerReady, usingDemo } from '../store/devices';
import { takeIn } from '../plan/live';
import { announceRide, newId, prefs, profile, putRide, realRides, savePrefs } from '../store/state';
import { expand, parseProgram } from '../workout/parse';
import type { Range, Segment, Workout } from '../workout/types';
import { aimFor, Pacer, TOO_SHORT, TYPICAL, usualCadence, type Pace } from './cadence';
import { cues, spokenStep } from './cues';
import { RideEngine, type EngineSnapshot } from './engine';
import { summarize, summarizeLaps } from './summary';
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

export interface Totals {
  power: number;
  np: number;
  kj: number;
  kcal: number;
  load: number;
  heart: number | null;
}

const BINS = 480;
const EMPTY: Totals = { power: 0, np: 0, kj: 0, kcal: 0, load: 0, heart: null };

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
  readonly totals = signal<Totals>(EMPTY);
  /** Goes up every recorded second; charts depend on it. */
  readonly seconds = signal(0);
  readonly message = computed(() => {
    const e = this.engine;
    const s = e.segment.value;
    return s?.note && e.position.value - s.start < 20 ? s.note : null;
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
  private acc = { sum: 0, window: [] as number[], windowSum: 0, fourth: 0, fourthN: 0, heart: 0, heartN: 0 };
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
      draft.engine.streams.power.forEach((p, i) => this.accumulate(p ?? 0, draft.engine.streams.heart[i] ?? null));
      this.publishTotals();
    }
    this.wire();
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
                cues.say('Workout complete. Keep spinning, or finish when you are ready.');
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
    void savePrefs({ lastWorkout: this.workout.id });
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

  private accumulate(watts: number, bpm: number | null) {
    const a = this.acc;
    a.sum += watts;
    a.window.push(watts);
    a.windowSum += watts;
    if (a.window.length > 30) a.windowSum -= a.window.shift()!;
    if (a.window.length === 30) (a.fourth += (a.windowSum / 30) ** 4), a.fourthN++;
    if (bpm) (a.heart += bpm), a.heartN++;
  }

  private publishTotals() {
    const n = this.engine.streams.power.length;
    if (!n) return;
    const a = this.acc;
    const power = a.sum / n;
    const np = a.fourthN ? (a.fourth / a.fourthN) ** 0.25 : power;
    const kj = a.sum / 1000;
    this.totals.value = {
      power: Math.round(power),
      np: Math.round(np),
      kj: Math.round(kj),
      kcal: Math.round(kcalFromKj(kj)),
      load: Math.round(trainingLoad(n, np, this.ftp)),
      heart: a.heartN ? Math.round(a.heart / a.heartN) : null,
    };
    this.seconds.value = n;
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
    const { power, heart, cadence } = this.engine.streams;
    this.accumulate(power.at(-1) ?? 0, heart.at(-1) ?? null);
    const step = this.engine.segment.peek();
    this.pace.value = this.pacer.second(cadence.at(-1) ?? null, step && step.duration < TOO_SHORT ? null : this.aim.peek());
    const beats = this.rrPending.splice(0).map(Math.round);
    this.rr.push(...beats);
    this.rrCount.push(beats.length);
    this.publishTotals();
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
  const laps = summarizeLaps(e.laps, segments, e.streams, ftp, aimsOf(workout, segments, ftp));
  const ride: Ride = {
    id: newId(),
    startedAt: e.startedAt,
    name: workout.name,
    workoutId: workout.id,
    workoutText: workout.text,
    ...(workout.test ? { test: workout.test } : {}),
    ftp,
    maxHr,
    weight,
    demo: isDemo,
    laps,
    pauses: e.pauses,
    summary: summarize(e.streams, laps, { ftp, maxHr, weight }),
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

import { computed, signal } from '@preact/signals';
import type { TrainerReading } from '../ble/types';
import { targetWatts } from '../workout/plan';
import type { Segment } from '../workout/types';

export type Phase =
  | 'ready'
  | 'armed' // started, waiting for the first pedal stroke
  | 'running'
  | 'paused'
  | 'done';

export type PauseReason = 'manual' | 'idle' | 'lost';

export type LoadCommand = { kind: 'power'; watts: number } | { kind: 'grade'; percent: number };

export type EngineEvent =
  | { type: 'start' }
  | { type: 'step'; segment: Segment | null } // null once the workout is complete
  | { type: 'countdown'; seconds: number }
  | { type: 'pause'; reason: PauseReason }
  | { type: 'resume' }
  | { type: 'second' }
  | { type: 'done' };

export interface Streams {
  power: (number | null)[];
  target: (number | null)[];
  cadence: (number | null)[];
  heart: (number | null)[];
}

export interface Lap {
  segment: number | null;
  start: number; // seconds ridden
  end: number;
  /** On a road: the places in the workout where it began and ended. */
  place?: [from: number, to: number];
}

export interface Pause {
  at: number; // seconds ridden
  ms: number;
}

export interface EngineSnapshot {
  startedAt: number;
  position: number;
  ridden: number;
  bias: number;
  erg: boolean;
  grade: number;
  streams: Streams;
  laps: Lap[];
  pauses: Pause[];
}

export interface EngineOptions {
  segments: Segment[];
  ftp: number;
  /** Monotonic milliseconds. */
  now(): number;
  /** Wall clock, for the start time. */
  wallClock?(): number;
  hasTrainer(): boolean;
  autoPause(): boolean;
  /** Whether the trainer may let go for a moment when the legs are about to stall. Not in a test, where that is the end. */
  letGo?(): boolean;
  /** On a road, steps end where their part of the road does. How fast the rider gets there with these watts, seen from the planned ones: 1 is as planned. */
  rate?(segment: Segment, position: number, watts: number, planned: number): number;
  setLoad(c: LoadCommand): void;
}

const EPS = 1e-6;
const IDLE_AFTER = 3500; // ms without pedalling
const LOST_AFTER = 12000; // ms without any data
const STALE_AFTER = 4000; // a reading older than this isn't "now"
const SLEEP_GAP = 30; // s; a longer jump means the device slept
const EASE_IN = 6; // s to build back up to the target after a pause
const EASE_FROM = 0.45;
const STALL = 50; // turns per minute; slower than this and a trainer that holds the watts gets too heavy to turn
const STALL_AFTER = 3000; // ms
const COOLDOWN = 0.5; // share of FTP once the workout is over

export const BIAS = { min: 50, max: 150, step: 2 };
export const GRADE = { min: -4, max: 15, step: 0.5 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Runs a workout: keeps time, decides the trainer's load every moment, and records one sample per second.
 *
 * Two clocks: `ridden` counts seconds actually ridden and never jumps; `position` is the place in the
 * workout and jumps when steps are skipped or repeated.
 */
export class RideEngine {
  readonly segments: Segment[];
  readonly total: number;

  readonly phase = signal<Phase>('ready');
  readonly pauseReason = signal<PauseReason | null>(null);
  readonly position = signal(0);
  readonly ridden = signal(0);
  readonly bias = signal(100);
  readonly erg = signal(true);
  readonly grade = signal(0);
  readonly index = signal(0); // === segments.length once complete
  /** How fast time passes in the workout. Only on a road is it ever anything but 1. */
  readonly rate = signal(1);
  /** The legs were about to stall, so the trainer has let go until they are back up to speed. */
  readonly easing = signal(false);

  readonly segment = computed<Segment | null>(() => this.segments[this.index.value] ?? null);
  readonly complete = computed(() => this.index.value >= this.segments.length);
  /** Watts the rider should be holding now, or null when there is no power target. */
  readonly target = computed<number | null>(() => this.targetAt(this.position.value));

  startedAt = 0;
  readonly streams: Streams = { power: [], target: [], cadence: [], heart: [] };
  readonly laps: Lap[] = [];
  readonly pauses: Pause[] = [];

  private listeners = new Set<(e: EngineEvent) => void>();
  private pos = 0;
  private el = 0;
  private lastTick = 0;
  private lapStart = 0;
  private lapPlace = 0;
  private pausedAt = 0;
  private easeFrom = -Infinity; // ridden seconds at the last resume
  private lastCount = 0;

  private bucket = { power: 0, powerN: 0, cadence: 0, cadenceN: 0 };
  private latest: { power: number | null; cadence: number | null; at: number } | null = null;
  private lastActive = -Infinity;
  private lastData = 0;
  private slowSince: number | null = null;
  private heartNow: number | null = null;

  private sent: LoadCommand | null = null;
  private sentAt = -Infinity;

  constructor(private readonly o: EngineOptions) {
    if (!o.segments.length) throw new Error('A workout needs at least one step.');
    this.segments = o.segments;
    this.total = o.segments.at(-1)!.end;
    this.lastTick = o.now();
  }

  on(fn: (e: EngineEvent) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  /* ---------- inputs ---------- */

  reading(r: Pick<TrainerReading, 'power' | 'cadence'>) {
    const at = this.o.now();
    this.latest = { power: r.power, cadence: r.cadence, at };
    this.lastData = at;
    if (r.power !== null) (this.bucket.power += r.power), this.bucket.powerN++;
    if (r.cadence !== null) (this.bucket.cadence += r.cadence), this.bucket.cadenceN++;
    if ((r.cadence ?? 0) >= 15 || (r.power ?? 0) >= 15) this.lastActive = at;
    if (r.cadence && r.cadence < this.stall()) this.slowSince ??= at;
    else this.slowSince = null;
    this.tick(); // notifications keep the clock going when the browser slows timers in the background
  }

  heart(bpm: number | null) {
    this.heartNow = bpm;
  }

  /* ---------- controls ---------- */

  start() {
    if (this.phase.value !== 'ready') return;
    this.lastTick = this.o.now();
    this.lastActive = -Infinity;
    if (this.o.hasTrainer()) {
      this.phase.value = 'armed';
      this.updateLoad(true);
    } else {
      this.begin();
    }
  }

  pause(reason: PauseReason = 'manual') {
    if (this.phase.value !== 'running') return;
    this.phase.value = 'paused';
    this.easing.value = false;
    this.slowSince = null;
    this.pauseReason.value = reason;
    this.pausedAt = this.o.now();
    this.updateLoad(true);
    this.emit({ type: 'pause', reason });
  }

  resume() {
    if (this.phase.value !== 'paused') return;
    const now = this.o.now();
    this.pauses.push({ at: Math.round(this.el), ms: Math.round(now - this.pausedAt) });
    this.phase.value = 'running';
    this.pauseReason.value = null;
    this.lastTick = now;
    this.lastActive = now;
    this.lastData = now;
    this.easeFrom = this.el;
    this.clearBucket();
    this.updateLoad(true);
    this.emit({ type: 'resume' });
  }

  skip() {
    const seg = this.segment.value;
    if (!seg || !this.isActive()) return;
    this.jump(seg.end);
  }

  /** Back to the start of this step, or to the previous one when already there. */
  back() {
    if (!this.isActive()) return;
    const i = this.index.value;
    const seg = this.segments[i];
    const intoStep = seg ? this.pos - seg.start : Infinity;
    if (seg && (intoStep > 5 || i === 0)) this.jump(seg.start);
    else this.jump(this.segments[Math.min(i, this.segments.length) - 1]!.start);
  }

  setBias(percent: number) {
    this.bias.value = clamp(Math.round(percent), BIAS.min, BIAS.max);
    this.updateLoad(true);
  }

  setErg(on: boolean) {
    this.erg.value = on;
    if (on) this.easeFrom = this.el;
    this.updateLoad(true);
  }

  setGrade(percent: number) {
    this.grade.value = clamp(Math.round(percent * 2) / 2, GRADE.min, GRADE.max);
    this.updateLoad(true);
  }

  finish() {
    if (this.phase.value === 'done') return;
    if (this.el > 0) this.closeLap();
    this.phase.value = 'done';
    this.o.setLoad({ kind: 'grade', percent: 0 }); // let go of the flywheel
    this.emit({ type: 'done' });
  }

  /* ---------- time ---------- */

  tick() {
    const now = this.o.now();
    const dt = Math.max(0, (now - this.lastTick) / 1000);
    this.lastTick = now;

    switch (this.phase.value) {
      case 'armed':
        if (now - this.lastActive < 2000) this.begin();
        return;
      case 'paused': {
        const reason = this.pauseReason.value;
        if (reason !== 'manual' && now - this.lastActive < 1500 && this.lastActive > this.pausedAt) this.resume();
        return;
      }
      case 'running': {
        if (dt > SLEEP_GAP) {
          // The phone slept. That time wasn't ridden here, so treat it as a pause.
          this.pauses.push({ at: Math.round(this.el), ms: Math.round(dt * 1000) });
          this.lastData = this.lastActive = now;
          this.clearBucket();
        } else {
          this.advance(dt);
        }
        if (this.phase.value !== 'running') return;
        this.watchLegs(now);
        this.updateLoad();
        if (!this.o.hasTrainer()) return;
        if (now - this.lastData > LOST_AFTER) this.pause('lost');
        // Idle means the trainer keeps reporting that nothing turns, not that it went quiet.
        else if (this.o.autoPause() && this.lastData - this.lastActive > IDLE_AFTER) this.pause('idle');
        return;
      }
      default:
    }
  }

  /** Slow legs against a trainer that holds the watts only get slower. Letting go for a moment gets them out of that. */
  private watchLegs(now: number) {
    const heavy = this.erg.value && (this.targetAt(this.pos) ?? 0) >= 80 && (this.o.letGo?.() ?? true);
    const stalling = heavy && this.slowSince !== null && now - this.slowSince >= STALL_AFTER;
    if (stalling) this.easeFrom = this.el;
    this.easing.value = stalling || (this.easing.value && heavy && this.el - this.easeFrom < EASE_IN);
  }

  /** Where stalling begins. Lower in steps that are meant to be slow and heavy. */
  private stall() {
    const c = this.segment.peek()?.cadence;
    return c ? Math.min(STALL, c.from - 12) : STALL;
  }

  private begin() {
    this.startedAt = (this.o.wallClock ?? Date.now)();
    this.phase.value = 'running';
    this.lastTick = this.o.now();
    this.lastActive = this.lastTick;
    this.lastData = this.lastTick;
    this.clearBucket();
    this.emit({ type: 'start' });
    this.emit({ type: 'step', segment: this.segment.value });
    this.updateLoad(true);
  }

  private advance(dt: number) {
    let left = dt;
    while (left > EPS && this.phase.value === 'running') {
      const seg = this.segment.value;
      const toSecond = Math.floor(this.el + 1 + EPS) - this.el;
      const rate = seg ? this.rateAt(seg) : 1;
      const toEnd = seg ? Math.max(EPS, (seg.end - this.pos) / rate) : Infinity;
      const h = Math.min(left, toSecond, toEnd);
      this.el += h;
      this.pos += h * rate;
      this.rate.value = rate;
      left -= h;
      if (Math.abs(this.el - Math.round(this.el)) < EPS) {
        this.el = Math.round(this.el);
        this.sample();
      }
      if (seg && this.pos >= seg.end - EPS) this.enter(seg.index + 1, seg.end);
      else if (seg) this.countdown(seg);
    }
    this.publish();
  }

  private rateAt(seg: Segment): number {
    const planned = targetWatts(seg.load, (this.pos - seg.start) / seg.duration, this.o.ftp);
    if (!this.o.rate || planned === null || (this.erg.value && this.bias.value === 100)) return 1;
    const watts = this.erg.value ? (planned * this.bias.value) / 100 : this.latest && this.o.now() - this.latest.at < STALE_AFTER ? (this.latest.power ?? planned) : planned;
    return clamp(this.o.rate(seg, this.pos, watts, planned), 0.1, 5);
  }

  private enter(index: number, position: number) {
    this.closeLap();
    this.pos = this.lapPlace = position;
    this.index.value = index;
    this.lastCount = 0;
    this.publish();
    this.updateLoad(true);
    this.emit({ type: 'step', segment: this.segment.value });
  }

  private jump(position: number) {
    const i = this.segments.findIndex((s) => position < s.end - EPS);
    this.enter(i < 0 ? this.segments.length : i, position);
  }

  private countdown(seg: Segment) {
    if (seg.duration < 10) return;
    const n = Math.ceil((seg.end - this.pos) / this.rate.value - EPS);
    if (n <= 3 && n >= 1 && n !== this.lastCount) {
      this.lastCount = n;
      this.emit({ type: 'countdown', seconds: n });
    }
  }

  private closeLap() {
    const lap = this.lap();
    if (lap) this.laps.push(lap);
    this.lapStart = Math.round(this.el);
  }

  /** The one that is going on, or null if it has only just begun. */
  private lap(): Lap | null {
    const end = Math.round(this.el);
    if (end <= this.lapStart) return null;
    return { segment: this.segment.value ? this.index.value : null, start: this.lapStart, end, ...(this.o.rate ? { place: [this.lapPlace, this.pos] as [number, number] } : {}) };
  }

  private isActive() {
    return this.phase.value === 'running' || this.phase.value === 'paused';
  }

  /* ---------- recording ---------- */

  private sample() {
    const { power, powerN, cadence, cadenceN } = this.bucket;
    const fresh = this.latest && this.o.now() - this.latest.at < STALE_AFTER ? this.latest : null;
    const s = this.streams;
    s.power.push(powerN ? Math.round(power / powerN) : (fresh?.power ?? null));
    s.cadence.push(cadenceN ? Math.round(cadence / cadenceN) : fresh?.cadence == null ? null : Math.round(fresh.cadence));
    s.heart.push(this.heartNow);
    const t = this.targetAt(Math.max(0, this.pos - 0.5));
    s.target.push(t === null || !this.erg.value ? null : Math.round(t));
    this.clearBucket();
    this.emit({ type: 'second' });
  }

  private clearBucket() {
    this.bucket = { power: 0, powerN: 0, cadence: 0, cadenceN: 0 };
  }

  /* ---------- load ---------- */

  private targetAt(position: number): number | null {
    const share = this.bias.value / 100;
    const seg = this.segment.value;
    if (!seg) return this.o.ftp * COOLDOWN * share;
    const w = targetWatts(seg.load, (position - seg.start) / seg.duration, this.o.ftp);
    return w === null ? null : w * share;
  }

  private updateLoad(force = false) {
    const phase = this.phase.value;
    if (phase === 'ready' || phase === 'done') return;
    const target = this.targetAt(this.pos);
    let want: LoadCommand;
    if (!this.erg.value || target === null) {
      want = { kind: 'grade', percent: phase === 'paused' ? 0 : this.grade.value };
    } else if (phase === 'paused') {
      want = { kind: 'power', watts: Math.round(Math.max(40, target * EASE_FROM)) };
    } else {
      const ease = clamp((this.el - this.easeFrom) / EASE_IN, 0, 1);
      want = { kind: 'power', watts: Math.round(target * (EASE_FROM + (1 - EASE_FROM) * ease)) };
    }
    const now = this.o.now();
    const same = this.sent && this.sent.kind === want.kind && (want.kind === 'power' ? this.sent.kind === 'power' && this.sent.watts === want.watts : this.sent.kind === 'grade' && this.sent.percent === want.percent);
    if (same || (!force && now - this.sentAt < 950)) return;
    this.sent = want;
    this.sentAt = now;
    this.o.setLoad(want);
  }

  /* ---------- saving and restoring ---------- */

  snapshot(): EngineSnapshot {
    const lap = this.lap();
    return {
      startedAt: this.startedAt,
      position: this.pos,
      ridden: this.el,
      bias: this.bias.value,
      erg: this.erg.value,
      grade: this.grade.value,
      streams: this.streams,
      laps: lap ? [...this.laps, lap] : [...this.laps],
      pauses: this.pauses,
    };
  }

  /** Puts an interrupted ride back, paused, `awayMs` after it stopped. */
  restore(s: EngineSnapshot, awayMs: number) {
    this.startedAt = s.startedAt;
    this.pos = s.position;
    this.el = Math.floor(s.ridden);
    this.bias.value = s.bias;
    this.erg.value = s.erg;
    this.grade.value = s.grade;
    for (const k of ['power', 'target', 'cadence', 'heart'] as const) this.streams[k].push(...s.streams[k].slice(0, this.el));
    const last = s.laps.at(-1);
    const open = last && last.end >= this.el ? last : null;
    this.laps.push(...(open ? s.laps.slice(0, -1) : s.laps));
    this.lapStart = open ? open.start : this.el;
    this.lapPlace = open?.place?.[0] ?? this.pos;
    this.pauses.push(...s.pauses);
    const i = this.segments.findIndex((seg) => this.pos < seg.end - EPS);
    this.index.value = i < 0 ? this.segments.length : i;
    this.phase.value = 'paused';
    this.pauseReason.value = 'manual';
    this.pausedAt = this.o.now() - awayMs;
    this.publish();
  }

  private publish() {
    this.position.value = this.pos;
    this.ridden.value = this.el;
  }

  private emit(e: EngineEvent) {
    for (const fn of this.listeners) fn(e);
  }
}

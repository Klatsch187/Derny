import { signal } from '@preact/signals';
import type { HeartStrap, LinkState, Trainer, TrainerReading } from './types';

/**
 * A stand-in rider on a stand-in trainer, for looking around the app without hardware.
 * It answers to the same calls as the real devices. `rate` speeds its time up.
 */

interface Body {
  ftp: number;
  restingHr: number;
  maxHr: number;
}

const gauss = () => {
  const u = 1 - Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
};

export class DemoTrainer implements Trainer {
  readonly simulated = true;
  readonly state = signal<LinkState>('off');
  readonly name = signal('Demo trainer');
  readonly problem = signal<string | null>(null);
  readonly looking = signal(false);
  readonly gaveUp = signal(false);
  readonly rate = signal(1);

  /** What the legs are doing right now, for the demo strap. */
  watts = 0;
  pedalling = true;

  private rpm = 0;
  private t = 0;
  private demand: { kind: 'power'; watts: number } | { kind: 'grade'; percent: number } = { kind: 'grade', percent: 0 };
  private listeners = new Set<(r: TrainerReading) => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly body: () => Body) {}

  async connect() {
    this.state.value = 'on';
    this.loop();
    return true;
  }

  sendAway() {
    this.disconnect();
  }

  disconnect() {
    clearTimeout(this.timer);
    this.watts = 0;
    this.state.value = 'off';
  }

  onReading(fn: (r: TrainerReading) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  setPower(watts: number) {
    this.demand = { kind: 'power', watts };
  }

  release() {
    this.setGrade(0);
  }

  setGrade(percent: number) {
    this.demand = { kind: 'grade', percent };
  }

  private loop = () => {
    this.second();
    this.timer = setTimeout(this.loop, 1000 / this.rate.value);
  };

  private second() {
    this.t++;
    const { ftp } = this.body();
    const wantRpm = this.pedalling ? 89 + 4 * Math.sin(this.t / 41) : 0;
    this.rpm += (wantRpm - this.rpm) * (this.pedalling ? 0.45 : 0.8);
    const wantWatts = !this.pedalling ? 0 : this.demand.kind === 'power' ? this.demand.watts : Math.max(30, ftp * (0.6 + this.demand.percent * 0.07));
    this.watts += (wantWatts - this.watts) * (this.pedalling ? 0.5 : 0.85);
    const noise = this.pedalling ? gauss() * (2.5 + this.watts * 0.018) : 0;
    const reading: TrainerReading = {
      power: Math.max(0, Math.round(this.watts + noise)),
      cadence: Math.max(0, Math.round((this.rpm + (this.pedalling ? gauss() * 0.8 : 0)) * 2) / 2),
      speed: this.rpm * 0.38,
      heartRate: null,
    };
    if (!this.pedalling && this.rpm < 5) reading.cadence = 0;
    if (!this.pedalling && this.watts < 5) reading.power = 0;
    for (const fn of this.listeners) fn(reading);
  }
}

export class DemoStrap implements HeartStrap {
  readonly simulated = true;
  readonly state = signal<LinkState>('off');
  readonly name = signal('Demo heart rate');
  readonly problem = signal<string | null>(null);
  readonly looking = signal(false);
  readonly bpm = signal<number | null>(null);
  readonly battery = signal<number | null>(86);
  readonly contact = signal<boolean | null>(true);
  readonly gaveUp = signal(false);
  readonly silent = signal(false);
  readonly beats = signal<boolean | null>(true);
  readonly watch = signal(false);

  private beat = 58;
  private t = 0;
  private strain = 0;
  private listeners = new Set<(rrMs: number[], bpm: number) => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly body: () => Body,
    private readonly trainer: () => DemoTrainer | null,
  ) {}

  async connect() {
    this.beat = this.body().restingHr + 4;
    this.state.value = 'on';
    this.loop();
    return true;
  }

  sendAway() {
    this.disconnect();
  }

  disconnect() {
    clearTimeout(this.timer);
    this.bpm.value = null;
    this.state.value = 'off';
  }

  onBeats(fn: (rrMs: number[], bpm: number) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private loop = () => {
    this.second();
    this.timer = setTimeout(this.loop, 1000 / (this.trainer()?.rate.value ?? 1));
  };

  private second() {
    this.t++;
    const { ftp, restingHr, maxHr } = this.body();
    const effort = (this.trainer()?.watts ?? 0) / ftp;
    this.strain += Math.max(0, effort - 0.5) * 0.000045; // slow upward drift over a hard ride
    const share = effort < 0.05 ? 0.02 : Math.min(0.98, 0.26 + 0.56 * effort + this.strain);
    const want = restingHr + (maxHr - restingHr) * share;
    this.beat += (want - this.beat) / (want > this.beat ? 26 : 38);
    const bpm = Math.round(this.beat + gauss() * 0.4);
    const calm = Math.max(0, 1 - effort * 1.4);
    const rr: number[] = [];
    for (let i = 0; i < Math.max(1, Math.round(bpm / 60)); i++) {
      const breath = Math.sin((this.t * 2 * Math.PI) / 4.6) * 38 * calm;
      rr.push(60000 / this.beat + breath + gauss() * (2 + 20 * calm));
    }
    this.bpm.value = bpm;
    for (const fn of this.listeners) fn(rr, bpm);
  }
}

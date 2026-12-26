import type { ReadonlySignal } from '@preact/signals';

export type LinkState =
  | 'off'
  | 'choosing' // the browser's device picker is open
  | 'connecting'
  | 'on'
  | 'reconnecting'; // dropped out, trying to get it back

export interface TrainerReading {
  power: number | null;
  cadence: number | null;
  speed: number | null;
  heartRate: number | null; // some trainers pass on a paired strap
}

export interface Device {
  readonly state: ReadonlySignal<LinkState>;
  readonly name: ReadonlySignal<string>;
  readonly problem: ReadonlySignal<string | null>;
  /** True while waiting for the device used last to wake up. */
  readonly looking: ReadonlySignal<boolean>;
  /** True after the rider closed the list without choosing, probably because it wasn't in there. */
  readonly gaveUp: ReadonlySignal<boolean>;
  readonly simulated: boolean;
  /** Disconnects because the rider asked for it. */
  sendAway(): void;
}

export interface Trainer extends Device {
  /** Called for every notification. Returns an unsubscribe function. */
  onReading(fn: (r: TrainerReading) => void): () => void;
  setPower(watts: number): void;
  setGrade(percent: number): void;
  /** Lets the wheel roll freely and leaves the trainer to other apps. */
  release(): void;
}

export interface HeartStrap extends Device {
  readonly bpm: ReadonlySignal<number | null>;
  readonly battery: ReadonlySignal<number | null>;
  readonly contact: ReadonlySignal<boolean | null>;
  /** Connected, but there hasn't been a heartbeat for a few seconds. */
  readonly silent: ReadonlySignal<boolean>;
  /** Whether it tells the time from beat to beat, which HRV is made of. Null until that is clear. */
  readonly beats: ReadonlySignal<boolean | null>;
  /** A watch that only measures while “Broadcast HR” is on. */
  readonly watch: ReadonlySignal<boolean>;
  onBeats(fn: (rrMs: number[], bpm: number) => void): () => void;
}

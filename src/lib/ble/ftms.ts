/**
 * Control side of the Fitness Machine Service.
 *
 * Every command is a write to the control point, answered by an indication:
 * [0x80, the command, a result code]. Only one command may be in flight.
 */

export const OP = { requestControl: 0x00, reset: 0x01, targetPower: 0x05, start: 0x07, stop: 0x08, simulation: 0x11, response: 0x80 } as const;
export const RESULT = { ok: 0x01, notSupported: 0x02, invalid: 0x03, failed: 0x04, notPermitted: 0x05 } as const;

const u8 = (...b: number[]) => new Uint8Array(b);
const lo = (n: number) => n & 0xff;
const hi = (n: number) => (n >> 8) & 0xff;

export const command = {
  requestControl: () => u8(OP.requestControl),
  start: () => u8(OP.start),
  /** Watts, 1 W steps. */
  targetPower(watts: number) {
    const w = Math.max(0, Math.min(4000, Math.round(watts)));
    return u8(OP.targetPower, lo(w), hi(w));
  },
  /** Simulated road: wind in 0.001 m/s, grade in 0.01%, rolling resistance in 0.0001, wind coefficient in 0.01 kg/m. */
  simulation(gradePercent: number, crr = 0.004, cw = 0.51) {
    const g = Math.max(-4000, Math.min(4000, Math.round(gradePercent * 100)));
    return u8(OP.simulation, 0, 0, lo(g), hi(g), Math.round(crr * 10000), Math.round(cw * 100));
  },
};

export type Outcome = 'ok' | 'denied' | 'refused' | 'timeout' | 'error' | 'superseded';

/** The parts of a Web Bluetooth characteristic the queue needs, so tests can stand in for it. */
export interface ControlCharacteristic {
  writeValueWithResponse(value: BufferSource): Promise<void>;
}

interface Job {
  bytes: Uint8Array;
  key?: string;
  resolve(o: Outcome): void;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class ControlQueue {
  private jobs: Job[] = [];
  private running = false;
  private closed = false;
  private awaiting: { op: number; done(o: Outcome): void } | null = null;

  constructor(
    private readonly characteristic: ControlCharacteristic,
    private readonly replyTimeout = 2000,
  ) {}

  /**
   * Queues a command. Jobs with the same `key` replace each other while they wait,
   * so a burst of new targets sends only the latest one.
   */
  send(bytes: Uint8Array, key?: string): Promise<Outcome> {
    if (this.closed) return Promise.resolve('error');
    return new Promise((resolve) => {
      if (key) {
        const i = this.jobs.findIndex((j) => j.key === key);
        if (i >= 0) {
          this.jobs[i]!.resolve('superseded');
          this.jobs.splice(i, 1);
        }
      }
      this.jobs.push({ bytes, key, resolve });
      void this.drain();
    });
  }

  /** Feed indications from the control point here. */
  onIndication(dv: DataView) {
    if (dv.byteLength < 3 || dv.getUint8(0) !== OP.response) return;
    const waiting = this.awaiting;
    if (!waiting || waiting.op !== dv.getUint8(1)) return;
    const code = dv.getUint8(2);
    waiting.done(code === RESULT.ok ? 'ok' : code === RESULT.notPermitted ? 'denied' : 'refused');
  }

  close() {
    this.closed = true;
    this.awaiting?.done('error');
    for (const j of this.jobs.splice(0)) j.resolve('error');
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    while (this.jobs.length && !this.closed) {
      const job = this.jobs.shift()!;
      job.resolve(await this.perform(job.bytes));
    }
    this.running = false;
  }

  private async perform(bytes: Uint8Array): Promise<Outcome> {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (this.closed) return 'error';
      let timer: ReturnType<typeof setTimeout> | undefined;
      let finish!: (o: Outcome) => void;
      const reply = new Promise<Outcome>((resolve) => {
        finish = (o) => {
          clearTimeout(timer);
          if (this.awaiting?.done === finish) this.awaiting = null;
          resolve(o);
        };
      });
      this.awaiting = { op: bytes[0]!, done: finish };
      try {
        await this.characteristic.writeValueWithResponse(bytes as BufferSource);
        // The reply may already be here. The write itself can take long, for example while a pairing request is open.
        if (this.awaiting?.done === finish) timer = setTimeout(() => finish('timeout'), this.replyTimeout);
        return await reply;
      } catch {
        // "GATT operation already in progress" and brief radio trouble: try again shortly.
        finish('error');
        await wait(120 * (attempt + 1));
      }
    }
    return 'error';
  }
}

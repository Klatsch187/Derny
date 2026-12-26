import { computed, signal } from '@preact/signals';
import { BleLink, FatalLinkError } from './link';
import { parseHeartRate } from './parse';
import type { HeartStrap } from './types';
import { CHAR, SERVICE } from './uuids';

/**
 * COROS watches measure like a strap once “Broadcast HR” is on, but they don't say so in what they advertise.
 * They have to be found by their name, like "COROS PACE 3 1A2B3C". The arm band is a normal strap.
 */
const COROS = 'COROS';
export const isWatch = (name: string) => /^COROS (?!HEART|HR|POD|DURA)/i.test(name);

/** Without a heartbeat for this long, the last number is too old to show. */
const QUIET_MS = 5000;
/** After so many readings without beat intervals there won't be any. A strap may leave them out for a second or two. */
const NO_BEATS = 8;

/** A heart rate strap, or a watch that sends its heart rate. */
export class BleStrap extends BleLink implements HeartStrap {
  readonly bpm = signal<number | null>(null);
  readonly battery = signal<number | null>(null);
  readonly contact = signal<boolean | null>(null);
  readonly silent = signal(false);
  readonly beats = signal<boolean | null>(null);
  readonly watch = computed(() => isWatch(this.name.value));

  protected override readonly noAnswer = 'It did not answer. Put it on and move closer.';
  private listeners = new Set<(rrMs: number[], bpm: number) => void>();
  private lastBeat = 0;
  private without = 0;
  private known = '';
  private watchdog: ReturnType<typeof setInterval> | undefined;

  protected request(): RequestDeviceOptions {
    return { filters: [{ services: [SERVICE.heartRate] }, { namePrefix: COROS }], optionalServices: [SERVICE.heartRate, SERVICE.battery] };
  }

  protected async setup(server: BluetoothRemoteGATTServer) {
    const service = await server.getPrimaryService(SERVICE.heartRate).catch((e: Error) => {
      if (e.name !== 'NotFoundError') throw e;
      throw new FatalLinkError(this.watch.value ? 'The watch isn’t sending its heart rate yet. Open “Broadcast HR” on it, then connect again.' : 'This device doesn’t measure your heart rate. Choose another one.');
    });
    const measurement = await service.getCharacteristic(CHAR.heartRateMeasurement);
    measurement.addEventListener('characteristicvaluechanged', this.onData);
    await measurement.startNotifications();

    try {
      const level = await (await server.getPrimaryService(SERVICE.battery)).getCharacteristic(CHAR.batteryLevel);
      this.battery.value = (await level.readValue()).getUint8(0);
    } catch {
      this.battery.value = null;
    }

    if (this.known !== this.name.value) {
      this.known = this.name.value;
      this.beats.value = null;
      this.without = 0;
    }
    this.lastBeat = performance.now();
    this.watchdog = setInterval(() => {
      // A strap goes quiet without skin contact, and a watch when it stops broadcasting.
      if (performance.now() - this.lastBeat <= QUIET_MS) return;
      this.bpm.value = null;
      this.silent.value = true;
    }, 1000);
  }

  protected override teardown() {
    clearInterval(this.watchdog);
    this.bpm.value = null;
    this.silent.value = false;
  }

  onBeats(fn: (rrMs: number[], bpm: number) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private onData = (e: Event) => {
    const value = (e.target as BluetoothRemoteGATTCharacteristic).value;
    const d = value && parseHeartRate(value);
    if (!d) return;
    this.contact.value = d.contact;
    this.bpm.value = d.bpm > 0 ? d.bpm : null;
    if (d.bpm <= 0) return;
    this.lastBeat = performance.now();
    this.silent.value = false;
    if (d.rr.length) this.beats.value = true;
    else if (this.beats.value === null && ++this.without >= NO_BEATS) this.beats.value = false;
    for (const fn of this.listeners) fn(d.rr, d.bpm);
  };
}

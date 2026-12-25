import { signal } from '@preact/signals';
import { BleLink } from './link';
import { parseHeartRate } from './parse';
import type { HeartStrap } from './types';
import { CHAR, SERVICE } from './uuids';

export class BleStrap extends BleLink implements HeartStrap {
  readonly bpm = signal<number | null>(null);
  readonly battery = signal<number | null>(null);
  readonly contact = signal<boolean | null>(null);

  private listeners = new Set<(rrMs: number[], bpm: number) => void>();
  private lastData = 0;
  private watchdog: ReturnType<typeof setInterval> | undefined;

  protected request(): RequestDeviceOptions {
    return { filters: [{ services: [SERVICE.heartRate] }], optionalServices: [SERVICE.battery] };
  }

  protected async setup(server: BluetoothRemoteGATTServer) {
    const service = await server.getPrimaryService(SERVICE.heartRate);
    const measurement = await service.getCharacteristic(CHAR.heartRateMeasurement);
    measurement.addEventListener('characteristicvaluechanged', this.onData);
    await measurement.startNotifications();

    try {
      const level = await (await server.getPrimaryService(SERVICE.battery)).getCharacteristic(CHAR.batteryLevel);
      this.battery.value = (await level.readValue()).getUint8(0);
    } catch {
      this.battery.value = null;
    }

    this.lastData = performance.now();
    this.watchdog = setInterval(() => {
      // A strap that lost skin contact goes quiet; don't keep showing its last number.
      if (performance.now() - this.lastData > 5000) this.bpm.value = null;
    }, 1000);
  }

  protected override teardown() {
    clearInterval(this.watchdog);
    this.bpm.value = null;
  }

  onBeats(fn: (rrMs: number[], bpm: number) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private onData = (e: Event) => {
    const value = (e.target as BluetoothRemoteGATTCharacteristic).value;
    const d = value && parseHeartRate(value);
    if (!d) return;
    this.lastData = performance.now();
    this.contact.value = d.contact;
    this.bpm.value = d.bpm > 0 ? d.bpm : null;
    if (d.bpm > 0) for (const fn of this.listeners) fn(d.rr, d.bpm);
  };
}

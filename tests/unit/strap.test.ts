import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BleStrap, isWatch } from '../../src/lib/ble/strap';

/** One heart rate sensor behind Web Bluetooth. */
class Sensor extends EventTarget {
  id = 'h1';
  value: DataView | null = null;
  listener: ((e: unknown) => void) | null = null;
  measures = true;
  constructor(readonly name: string) {
    super();
  }
  gatt = {
    connect: async () => ({
      getPrimaryService: async () => {
        if (!this.measures) throw new DOMException('No Services matching UUID 180d found in Device.', 'NotFoundError');
        return {
          getCharacteristic: async () => ({
            addEventListener: (_: string, fn: (e: unknown) => void) => void (this.listener = fn),
            startNotifications: async () => {},
            readValue: async () => new DataView(new Uint8Array([54]).buffer),
          }),
        };
      },
    }),
    disconnect: () => void (this.listener = null),
  };
  send(...bytes: number[]) {
    this.listener?.({ target: { value: new DataView(new Uint8Array(bytes).buffer) } });
  }
}

const connected = async (name: string) => {
  const sensor = new Sensor(name);
  vi.stubGlobal('navigator', { bluetooth: { requestDevice: vi.fn(async () => sensor) } });
  const strap = new BleStrap();
  expect(await strap.choose()).toBe(true);
  return { sensor, strap };
};

describe('Heart rate', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('looks for everything that measures heart rate, and for COROS watches', async () => {
    const { strap } = await connected('TICKR 9F');
    const [options] = vi.mocked(navigator.bluetooth.requestDevice).mock.calls[0]!;
    expect(options).toMatchObject({ filters: [{ services: [0x180d] }, { namePrefix: 'COROS' }], optionalServices: expect.arrayContaining([0x180d]) });
    strap.disconnect();
  });

  it('knows their watches from their other sensors', () => {
    for (const name of ['COROS PACE 3 1A2B3C', 'COROS PACE Pro', 'COROS APEX 2 Pro 77', 'COROS VERTIX 2S', 'COROS NOMAD']) expect(isWatch(name), name).toBe(true);
    for (const name of ['COROS HRM 12', 'COROS Heart Rate Monitor', 'COROS POD 2', 'TICKR 9F', 'My COROS PACE', '']) expect(isWatch(name), name).toBe(false);
  });

  it('explains when a device has no heart rate to offer', async () => {
    for (const [name, text] of [['COROS POD 2', 'No heart rate from this device'], ['COROS APEX 4', 'Open “Broadcast HR” on the watch']] as const) {
      const sensor = new Sensor(name);
      sensor.measures = false;
      vi.stubGlobal('navigator', { bluetooth: { requestDevice: async () => sensor } });
      const strap = new BleStrap();
      expect(await strap.choose()).toBe(false);
      expect([strap.state.value, strap.problem.value]).toEqual(['off', expect.stringContaining(text)]);
    }
  });

  it('says when nothing comes any more, and goes on when it does', async () => {
    const { sensor, strap } = await connected('COROS PACE 3 1A2B3C');
    expect([strap.watch.value, strap.silent.value, strap.battery.value]).toEqual([true, false, 54]);
    vi.advanceTimersByTime(7000);
    expect([strap.state.value, strap.silent.value]).toEqual(['on', true]);
    sensor.send(0, 66);
    expect([strap.bpm.value, strap.silent.value]).toEqual([66, false]);
    vi.advanceTimersByTime(3000);
    expect(strap.bpm.value).toBe(66);
    // Taken off, some sensors go on sending zeros.
    for (let i = 0; i < 6; i++) sensor.send(0, 0), vi.advanceTimersByTime(1000);
    expect([strap.bpm.value, strap.silent.value]).toEqual([null, true]);
    strap.disconnect();
    expect(strap.silent.value).toBe(false);
  });

  it('finds out whether it can be used for HRV', async () => {
    const { sensor, strap } = await connected('TICKR 9F');
    // With a slow heart, some seconds have no beat in them.
    sensor.send(0x06, 44);
    sensor.send(0x06, 44);
    expect(strap.beats.value).toBeNull();
    sensor.send(0x16, 44, 0x00, 0x05);
    for (let i = 0; i < 20; i++) sensor.send(0x06, 44);
    expect(strap.beats.value).toBe(true);
    strap.disconnect();

    const other = await connected('COROS PACE 3 1A2B3C');
    for (let i = 0; i < 7; i++) other.sensor.send(0, 60);
    expect(other.strap.beats.value).toBeNull();
    other.sensor.send(0, 60);
    expect(other.strap.beats.value).toBe(false);
    other.strap.disconnect();
  });
});

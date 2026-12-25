import { describe, expect, it } from 'vitest';
import { ControlQueue, command } from '../../src/lib/ble/ftms';
import { CrankCadence, parseCrank, parseHeartRate, parseIndoorBikeData } from '../../src/lib/ble/parse';

const dv = (...b: number[]) => new DataView(new Uint8Array(b).buffer);

describe('notifications', () => {
  it('reads speed, cadence and power', () => {
    // flags 0x0044: cadence and power, speed present because bit 0 is clear
    expect(parseIndoorBikeData(dv(0x44, 0x00, 0xb8, 0x0b, 0xb4, 0x00, 0xfa, 0x00))).toEqual({ speed: 30, cadence: 90, power: 250 });
  });

  it('skips over optional fields to reach heart rate', () => {
    // average speed, cadence, average cadence, distance, resistance, power, average power, energy, heart rate
    const flags = 0b11_1111_1110;
    const bytes = [flags & 255, flags >> 8, 0x10, 0x0e, 0, 0, 0xb4, 0, 0, 0, 1, 2, 3, 5, 0, 0xc8, 0, 0, 0, 1, 2, 3, 4, 5, 142];
    expect(parseIndoorBikeData(dv(...bytes))).toEqual({ speed: 36, cadence: 90, power: 200, heartRate: 142 });
  });

  it('copes with short packets', () => {
    expect(parseIndoorBikeData(dv(0x44, 0x00, 0xb8, 0x0b))).toEqual({ speed: 30 });
    expect(parseIndoorBikeData(dv(0x44))).toEqual({});
  });

  it('reads heart rate with beat intervals', () => {
    expect(parseHeartRate(dv(0x16, 60, 0x00, 0x04, 0x00, 0x02))).toEqual({ bpm: 60, contact: true, rr: [1000, 500] });
    expect(parseHeartRate(dv(0x01, 0x2c, 0x01))).toEqual({ bpm: 300, contact: null, rr: [] });
    expect(parseHeartRate(dv(0x04, 0))).toEqual({ bpm: 0, contact: false, rr: [] });
    expect(parseHeartRate(dv(0x00))).toBeNull();
  });

  it('derives cadence from crank counts, across the counter wrap', () => {
    expect(parseCrank(dv(0x20, 0, 0xc8, 0, 10, 0, 0, 4))).toEqual({ revs: 10, time: 1024 });
    expect(parseCrank(dv(0x00, 0, 0xc8, 0))).toBeNull();
    const c = new CrankCadence();
    c.update({ revs: 65535, time: 65000 }, 0);
    expect(c.update({ revs: 1, time: (65000 + 1366) & 0xffff }, 1000)).toBe(90);
    expect(c.update({ revs: 1, time: (65000 + 1366) & 0xffff }, 2000)).toBe(90);
    expect(c.update({ revs: 1, time: (65000 + 1366) & 0xffff }, 5000)).toBe(0);
  });
});

describe('commands', () => {
  it('encodes little-endian', () => {
    expect([...command.targetPower(250)]).toEqual([0x05, 0xfa, 0x00]);
    expect([...command.targetPower(300)]).toEqual([0x05, 0x2c, 0x01]);
    expect([...command.targetPower(-5)]).toEqual([0x05, 0, 0]);
    expect([...command.simulation(2.5)]).toEqual([0x11, 0, 0, 0xfa, 0x00, 40, 51]);
    expect([...command.simulation(-1)]).toEqual([0x11, 0, 0, 0x9c, 0xff, 40, 51]);
  });
});

describe('control queue', () => {
  /** Answers like a trainer; refuses to be written to twice at once, like the browser does. */
  const fake = (opts: { result?: (op: number) => number; delay?: number; silent?: boolean; failures?: number } = {}) => {
    const writes: number[][] = [];
    let busy = false;
    let failures = opts.failures ?? 0;
    let queue: ControlQueue;
    const characteristic = {
      async writeValueWithResponse(v: BufferSource) {
        if (busy) throw new Error('GATT operation already in progress.');
        if (failures-- > 0) throw new Error('GATT operation failed for unknown reason.');
        busy = true;
        const bytes = [...new Uint8Array(v as ArrayBuffer)];
        writes.push(bytes);
        await new Promise((r) => setTimeout(r, opts.delay ?? 5));
        busy = false;
        if (!opts.silent) setTimeout(() => queue.onIndication(dv(0x80, bytes[0]!, opts.result?.(bytes[0]!) ?? 1)), 2);
      },
    };
    queue = new ControlQueue(characteristic, 60);
    return { queue, writes };
  };

  it('sends one at a time and waits for the reply', async () => {
    const { queue, writes } = fake();
    const r = await Promise.all([queue.send(command.requestControl()), queue.send(command.start()), queue.send(command.targetPower(200))]);
    expect(r).toEqual(['ok', 'ok', 'ok']);
    expect(writes.map((w) => w[0])).toEqual([0, 7, 5]);
  });

  it('keeps only the newest waiting target', async () => {
    const { queue, writes } = fake();
    const all = [100, 110, 120, 130].map((w) => queue.send(command.targetPower(w), 'load'));
    expect(await Promise.all(all)).toEqual(['ok', 'superseded', 'superseded', 'ok']);
    expect(writes.map((w) => w[1])).toEqual([100, 130]);
  });

  it('reports refusals and silence', async () => {
    expect(await fake({ result: () => 5 }).queue.send(command.targetPower(1))).toBe('denied');
    expect(await fake({ result: () => 2 }).queue.send(command.targetPower(1))).toBe('refused');
    expect(await fake({ silent: true }).queue.send(command.targetPower(1))).toBe('timeout');
  });

  it('retries a failed write', async () => {
    const { queue, writes } = fake({ failures: 2 });
    expect(await queue.send(command.targetPower(150))).toBe('ok');
    expect(writes).toHaveLength(1);
    expect(await fake({ failures: 99 }).queue.send(command.targetPower(150))).toBe('error');
  });

  it('settles everything on close', async () => {
    const { queue } = fake({ silent: true });
    const a = queue.send(command.targetPower(1));
    const b = queue.send(command.start());
    queue.close();
    expect(await Promise.all([a, b])).toEqual(['error', 'error']);
    expect(await queue.send(command.start())).toBe('error');
  });
});

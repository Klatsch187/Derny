import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Android as the plugin presents it: devices advertise, connecting takes time, one operation per device at a time. */
const phone = vi.hoisted(() => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const uuid = (n: number) => `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;
  const state = {
    allowed: true,
    on: true,
    turnsOn: true,
    awake: new Set<string>(),
    linked: new Set<string>(),
    /** Connected to this phone by another app. Then a device doesn't advertise, but its connection can be shared. */
    elsewhere: new Set<string>(),
    log: [] as string[],
    scans: 0,
    asked: 0,
    askedForOn: 0,
    watchers: [] as ((on: boolean) => void)[],
    switched: (on: boolean) => state.watchers.forEach((fn) => fn(on)),
    listener: null as ((r: unknown) => void) | null,
    lost: new Map<string, () => void>(),
    notify: new Map<string, (v: DataView) => void>(),
    busy: new Set<string>(),
    slowConnect: 20,
    /** So many requests to connect get no answer. Now and then Android does that. */
    lose: 0,
    tries: 0,
  };
  const DEVICES: Record<string, { name: string; services: number[]; chars: Record<number, number[]> }> = {
    K1: { name: 'KICKR CORE 2 A1B2', services: [0x1818, 0x1826], chars: { 0x1826: [0x2ad2, 0x2ad9, 0x2ad8], 0x1818: [0x2a63] } },
    S1: { name: 'TICKR 9F', services: [0x180d], chars: { 0x180d: [0x2a37], 0x180f: [0x2a19] } },
    W1: { name: 'COROS PACE 3 1A2B3C', services: [0x180f, 0x180a, 0xfee7], chars: { 0x180d: [0x2a37], 0x180f: [0x2a19] } },
    X1: { name: 'Somebody’s headphones', services: [0x110b], chars: {} },
  };
  const busy = async <T>(id: string, name: string, job: () => T): Promise<T> => {
    if (!state.linked.has(id)) throw new Error('Not connected to device.');
    if (state.busy.has(id)) throw new Error('Writing characteristic failed with status code 201.');
    state.busy.add(id);
    await wait(5);
    state.busy.delete(id);
    state.log.push(`${id} ${name}`);
    return job();
  };
  const air = () => {
    for (const id of state.awake) if (!state.linked.has(id) && !state.elsewhere.has(id)) state.listener?.({ device: { deviceId: id, name: DEVICES[id]!.name }, uuids: DEVICES[id]!.services.map(uuid), rssi: -55 });
  };
  const BleClient = {
    disableQueue() {},
    async initialize() {
      state.asked++;
      await wait(5);
      if (!state.allowed) throw new Error('Permission denied.');
    },
    isEnabled: async () => state.on,
    isLocationEnabled: async () => false,
    async startEnabledNotifications(fn: (on: boolean) => void) {
      state.watchers.push(fn);
    },
    async requestEnable() {
      state.askedForOn++;
      if (!state.turnsOn) throw new Error('requestEnable failed.');
      state.on = true;
    },
    async requestLEScan(_: unknown, fn: (r: unknown) => void) {
      state.scans++;
      state.listener = fn;
    },
    async stopLEScan() {
      state.listener = null;
    },
    async connect(id: string, lost: () => void) {
      state.tries++;
      await wait(state.slowConnect);
      if (state.lose-- > 0) throw new Error('Connection timeout.');
      if (!state.awake.has(id) && !state.elsewhere.has(id)) throw new Error('Connection timeout.');
      state.linked.add(id);
      state.lost.set(id, lost);
      state.log.push(`${id} connect`);
    },
    async disconnect(id: string) {
      state.linked.delete(id);
      state.log.push(`${id} disconnect`);
    },
    getConnectedDevices: async () => [...new Set([...state.linked, ...state.elsewhere])].map((id) => ({ deviceId: id, name: DEVICES[id]!.name })),
    async stopNotifications(id: string, _s: string, c: string) {
      state.notify.delete(`${id} ${c.slice(4, 8)}`);
      state.log.push(`${id} quiet ${c.slice(4, 8)}`);
    },
    getServices: async (id: string) => Object.entries(DEVICES[id]!.chars).map(([s, c]) => ({ uuid: uuid(+s), characteristics: c.map((x) => ({ uuid: uuid(x) })) })),
    startNotifications: (id: string, _s: string, c: string, fn: (v: DataView) => void) => busy(id, `notify ${c.slice(4, 8)}`, () => void state.notify.set(`${id} ${c.slice(4, 8)}`, fn)),
    read: (id: string, _s: string, c: string) => busy(id, `read ${c.slice(4, 8)}`, () => new DataView(new Uint8Array([0, 0, 8, 7, 1, 0]).buffer)),
    write: (id: string, _s: string, c: string, v: DataView) =>
      busy(id, `write ${[...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)].join(' ')}`, () => {
        const op = v.getUint8(0);
        setTimeout(() => state.notify.get(`${id} ${c.slice(4, 8)}`)?.(new DataView(new Uint8Array([0x80, op, 1]).buffer)), 2);
      }),
  };
  setInterval(air, 10);
  return { state, BleClient, uuid };
});
vi.mock('@capacitor-community/bluetooth-le', () => ({ BleClient: phone.BleClient, numberToUUID: phone.uuid, ScanMode: { SCAN_MODE_LOW_LATENCY: 2 } }));

const store = new Map<string, string>();
Object.assign(globalThis, { document: { hidden: false }, localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } });

const { startBluetooth } = await import('../../src/native/bluetooth');
const { chooser } = await import('../../src/lib/ble/chooser');
const { host } = await import('../../src/lib/host');
const { BleTrainer } = await import('../../src/lib/ble/trainer');
const { BleStrap } = await import('../../src/lib/ble/strap');

const until = async (what: () => unknown, ms = 2000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 5))) if (what()) return;
  throw new Error(`never happened: ${what}`);
};
const memory = () => {
  let id: string | undefined;
  return { get: async () => id, set: (x: string) => void (id = x) };
};

/** Links that a test has made. Left alone, they would try to get their device back in the middle of the next one. */
const made: { disconnect(): void }[] = [];
const keep = <T extends { disconnect(): void }>(link: T) => (made.push(link), link);

/** Picks a device once, so that Derny can find it by itself from then on. */
async function pickOnce(link: { choose(): Promise<boolean>; disconnect(): void }, id: string) {
  const done = link.choose();
  await until(() => chooser.value?.found.value.some((f) => f.id === id));
  chooser.value!.pick(id);
  await done;
  link.disconnect();
  await new Promise((r) => setTimeout(r, 30));
  phone.state.tries = 0;
}

describe('Bluetooth in the Android app', () => {
  const s = phone.state;
  beforeEach(() => {
    startBluetooth();
    host.app = true;
    store.clear();
    Object.assign(s, { allowed: true, on: true, turnsOn: true, awake: new Set(['K1', 'S1', 'X1']), linked: new Set(), elsewhere: new Set(), log: [], scans: 0, asked: 0, askedForOn: 0, slowConnect: 20, lose: 0, tries: 0 });
  });

  afterEach(() => made.splice(0).forEach((link) => link.disconnect()));

  it('lists fitting devices only, connects and controls', async () => {
    const t = keep(new BleTrainer(memory()));
    const done = t.choose();
    await until(() => chooser.value?.found.value.length);
    await new Promise((r) => setTimeout(r, 40));
    expect(chooser.value!.what).toBe('trainer');
    expect(chooser.value!.found.value.map((f) => f.name)).toEqual(['KICKR CORE 2 A1B2']);
    chooser.value!.pick('K1');
    expect(await done).toBe(true);
    expect(chooser.value).toBeNull();
    t.setPower(210);
    await until(() => s.log.includes('K1 write 5 210 0'));
    expect(s.log.filter((l) => l.includes('write'))).toEqual(['K1 write 0', 'K1 write 7', 'K1 write 5 210 0']);
    expect(s.listener).toBeNull(); // no more scanning
  });

  it('closing the picker is fine, and trouble is explained', async () => {
    const t = keep(new BleTrainer(memory()));
    let done = t.choose();
    await until(() => chooser.value);
    chooser.value!.cancel();
    expect(await done).toBe(false);
    expect(t.problem.value).toBeNull();

    s.allowed = false;
    expect(await t.choose()).toBe(false);
    expect(t.problem.value).toContain('Nearby devices');

    Object.assign(s, { allowed: true, on: false, turnsOn: false });
    expect(await t.choose()).toBe(false);
    expect(t.problem.value).toBe('Bluetooth is off. Turn it on.');

    s.turnsOn = true; // Android asks, and the rider agrees
    done = t.choose();
    await until(() => chooser.value?.found.value.length);
    chooser.value!.pick('K1');
    expect(await done).toBe(true);
    expect(t.problem.value).toBeNull();
  });

  it('mentions location on old Android versions only', async () => {
    const t = keep(new BleTrainer(memory()));
    vi.stubGlobal('navigator', Object.assign(Object.create(null), { bluetooth: navigator.bluetooth, userAgent: 'Mozilla/5.0 (Linux; Android 11; Pixel 3)' }));
    expect(await t.choose()).toBe(false);
    expect(t.problem.value).toContain('Turn on location');
    vi.unstubAllGlobals();
  });

  it('finds both devices again once they wake up, with one scan', async () => {
    const [mt, ms] = [memory(), memory()];
    for (const [link, id] of [[keep(new BleTrainer(mt)), 'K1'], [keep(new BleStrap(ms)), 'S1']] as const) {
      const done = link.choose();
      await until(() => chooser.value?.found.value.length);
      chooser.value!.pick(id);
      await done;
      link.disconnect();
    }
    vi.resetModules();
    s.linked.clear();
    s.awake = new Set(['S1']);
    s.scans = 0;
    s.asked = 0;
    const fresh = await import('../../src/native/bluetooth'); // the app was closed in between
    fresh.startBluetooth();
    const t = keep(new BleTrainer(mt));
    const h = keep(new BleStrap(ms));
    void t.rejoin();
    void h.rejoin();
    await until(() => h.state.value === 'on');
    expect(t.looking.value).toBe(true);
    expect(t.state.value).toBe('connecting');
    s.awake.add('K1');
    await until(() => t.state.value === 'on');
    expect(t.looking.value).toBe(false);
    expect(s.scans).toBeLessThanOrEqual(3); // Android blocks apps that start more than five in 30 s
    expect(s.asked).toBe(1);
  });

  it('stops looking when asked to, without calling it a problem', async () => {
    const m = memory();
    const t = keep(new BleTrainer(m));
    const done = t.choose();
    await until(() => chooser.value?.found.value.length);
    chooser.value!.pick('K1');
    await done;
    t.sendAway();
    await t.rejoin();
    expect(t.state.value).toBe('off'); // sent away means it stays away

    s.awake.clear();
    vi.resetModules();
    (await import('../../src/native/bluetooth')).startBluetooth();
    const u = keep(new BleTrainer(m));
    void u.rejoin();
    await until(() => u.looking.value);
    u.stopLooking();
    await new Promise((r) => setTimeout(r, 30));
    expect([u.state.value, u.problem.value, u.looking.value]).toEqual(['off', null, false]);
  });

  it('tries again when the phone loses a request to connect', async () => {
    const strap = keep(new BleStrap(memory()));
    await pickOnce(strap, 'S1');
    s.lose = 1;
    const seen = new Set<string>();
    const stop = [strap.state.subscribe((v) => void seen.add(v)), strap.problem.subscribe((v) => void (v && seen.add(v)))];
    await strap.rejoin();
    expect(s.tries).toBe(2);
    expect(strap.state.value).toBe('on');
    expect(strap.looking.value).toBe(false);
    // Nobody has to know.
    expect([...seen]).toEqual(['off', 'connecting', 'on']);
    stop.forEach((fn) => fn());
    strap.disconnect();
  });

  it('gives up after three lost requests and says so, and stops in between when it has to let go', async () => {
    const t = keep(new BleTrainer(memory()));
    await pickOnce(t, 'K1');
    s.lose = 99;
    await t.rejoin();
    expect(s.tries).toBe(3);
    expect(t.state.value).toBe('off');
    expect(t.problem.value).toBeTruthy();

    s.tries = 0;
    const again = t.rejoin();
    await until(() => s.lose === 95); // the first of the second round is lost
    await new Promise((r) => setTimeout(r, 100));
    expect(t.state.value).toBe('connecting');
    t.disconnect(); // the app went to the background
    await again;
    await new Promise((r) => setTimeout(r, 1200));
    expect(s.tries).toBe(1);
    expect(t.state.value).toBe('off');
    expect(t.problem.value).toBeNull();
    s.lose = 0;
  });

  it('asks once to switch Bluetooth back on, and reconnects when it is', async () => {
    const t = keep(new BleTrainer(memory()));
    const done = t.choose();
    await until(() => chooser.value?.found.value.length);
    chooser.value!.pick('K1');
    await done;

    Object.assign(s, { on: false, turnsOn: false }); // switched off during the ride, and the rider says no
    s.linked.clear();
    s.switched(false);
    s.lost.get('K1')!();
    await until(() => s.askedForOn === 1);
    await new Promise((r) => setTimeout(r, 1700)); // two more attempts
    expect([t.state.value, s.askedForOn]).toEqual(['reconnecting', 1]);

    s.on = true;
    s.switched(true);
    await until(() => t.state.value === 'on', 5000);
    expect(s.listener).toBeNull();
    t.disconnect();
  }, 10_000);

  it('looks again after Bluetooth was off and on', async () => {
    const m = memory();
    const t = keep(new BleTrainer(m));
    const done = t.choose();
    await until(() => chooser.value?.found.value.length);
    chooser.value!.pick('K1');
    await done;
    t.disconnect();
    s.awake.clear();
    s.switched(false); // forgets who it heard
    s.switched(true);
    void t.rejoin();
    await until(() => s.listener);
    s.listener = null; // Android ends the scan without telling
    s.switched(false);
    s.awake.add('K1');
    s.switched(true);
    await until(() => t.state.value === 'on');
    t.disconnect();
  });

  it('finds a COROS watch by its name, and knows whether it sends anything', async () => {
    s.awake.add('W1');
    const h = keep(new BleStrap(memory()));
    const done = h.choose();
    await until(() => chooser.value?.found.value.length === 2);
    await new Promise((r) => setTimeout(r, 40));
    expect(chooser.value!.what).toBe('strap');
    expect(chooser.value!.found.value.map((f) => [f.name, f.rssi]).sort()).toEqual([['COROS PACE 3 1A2B3C', -55], ['TICKR 9F', -55]]);
    chooser.value!.pick('W1');
    expect(await done).toBe(true);
    expect([h.watch.value, h.bpm.value, h.beats.value]).toEqual([true, null, null]);
    const send = (...b: number[]) => s.notify.get('W1 2a37')!(new DataView(new Uint8Array(b).buffer));
    for (let i = 0; i < 8; i++) send(0, 71);
    expect([h.bpm.value, h.beats.value]).toEqual([71, false]); // the rate, but not the time between beats
    h.disconnect();
    expect(h.bpm.value).toBeNull();
    await until(() => s.log.includes('W1 disconnect'));
  });

  it('shares a watch that the COROS app is connected to, and leaves it connected', async () => {
    s.awake = new Set(['K1']);
    s.elsewhere.add('W1');
    const m = memory();
    const h = keep(new BleStrap(m));
    const done = h.choose();
    await until(() => chooser.value?.found.value.length);
    // Known without a signal strength, because it doesn't advertise.
    expect(chooser.value!.found.value).toEqual([{ id: 'W1', name: 'COROS PACE 3 1A2B3C', rssi: null }]);
    chooser.value!.pick('W1');
    expect(await done).toBe(true);
    s.notify.get('W1 2a37')!(new DataView(new Uint8Array([0, 88]).buffer));
    expect(h.bpm.value).toBe(88);
    h.disconnect();
    await until(() => s.log.includes('W1 disconnect'));
    expect(s.log.slice(-2)).toEqual(['W1 quiet 2a37', 'W1 disconnect']); // or the watch would go on sending
    expect(s.elsewhere.has('W1')).toBe(true);

    // The next time it is there by itself, also if the COROS app only gets to it later.
    vi.resetModules();
    (await import('../../src/native/bluetooth')).startBluetooth();
    s.elsewhere.clear();
    const again = keep(new BleStrap(m));
    void again.rejoin();
    await until(() => s.listener);
    await new Promise((r) => setTimeout(r, 50));
    expect(again.state.value).toBe('connecting');
    s.elsewhere.add('W1');
    await until(() => again.state.value === 'on', 4000);
    expect(again.looking.value).toBe(false);
    again.disconnect();
  }, 10_000);

  it('leaves a trainer alone that another app is using', async () => {
    s.awake = new Set(['S1']);
    s.elsewhere.add('K1');
    const t = keep(new BleTrainer(memory()));
    const done = t.choose();
    await until(() => s.listener);
    await new Promise((r) => setTimeout(r, 60));
    expect(chooser.value!.found.value).toEqual([]);
    chooser.value!.cancel();
    expect(await done).toBe(false);
  });

  it('keeps commanding the trainer while the strap is out of range', async () => {
    const t = keep(new BleTrainer(memory()));
    const h = keep(new BleStrap(memory()));
    for (const [link, id] of [[t, 'K1'], [h, 'S1']] as const) {
      const done = link.choose();
      await until(() => chooser.value?.found.value.length);
      chooser.value!.pick(id);
      await done;
    }
    s.awake.delete('S1');
    s.slowConnect = 1000; // as long as Android tries in vain
    s.linked.delete('S1');
    s.lost.get('S1')!();
    await until(() => h.state.value === 'reconnecting');
    const from = Date.now();
    t.setPower(250);
    await until(() => s.log.includes('K1 write 5 250 0'));
    expect(Date.now() - from).toBeLessThan(150);
    h.disconnect();
  });
});

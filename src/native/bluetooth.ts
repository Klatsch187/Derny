import { BleClient, numberToUUID, ScanMode, type BleDevice, type BleService, type ScanResult } from '@capacitor-community/bluetooth-le';
import { signal } from '@preact/signals';
import { chooser, type Found } from '../lib/ble/chooser';
import { isWatch } from '../lib/ble/strap';
import { SERVICE } from '../lib/ble/uuids';
import { host } from '../lib/host';

/**
 * The part of Web Bluetooth that Derny uses, on top of Android's own Bluetooth.
 * Android's web view has none, so this takes the place of `navigator.bluetooth`;
 * everything above it is the same code as in the browser.
 *
 * What the app can do and a browser can't: find a device again without asking.
 */

const full = (uuid: BluetoothServiceUUID) => (typeof uuid === 'number' ? numberToUUID(uuid) : String(uuid).toLowerCase());
const fail = (name: string, message: string) => new DOMException(message, name);
const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

const CONNECT_MS = 15_000;
const CLOSE_MS = 3000;

let preparing: Promise<void> | null = null;
let watching = false;
/** The rider didn't want to switch Bluetooth on. Only ask again when they choose a device. */
let leaveOff = false;

/** Asks for the permission and for Bluetooth to be switched on, where needed. Once, also when two devices ask. */
const prepare = () => (preparing ??= getReady().finally(() => (preparing = null)));

async function getReady() {
  try {
    await BleClient.initialize({ androidNeverForLocation: true });
  } catch (e) {
    throw /denied/i.test(text(e)) ? fail('NotFoundError', 'User denied the permission to scan for devices.') : fail('NotFoundError', 'Bluetooth adapter not available.');
  }
  if (!watching) {
    watching = true;
    void BleClient.startEnabledNotifications(onSwitched);
  }
  if (await BleClient.isEnabled()) leaveOff = false;
  else await switchOn();
  // Up to Android 11 a scan finds nothing while location is off, and doesn't say why.
  const android = Number(navigator.userAgent.match(/Android (\d+)/)?.[1] ?? 12);
  if (android < 12 && !(await BleClient.isLocationEnabled())) throw fail('NotFoundError', 'Location is turned off.');
}

async function switchOn() {
  const off = fail('NotFoundError', 'Bluetooth adapter not available.');
  // Android only shows the question while the app is in front.
  if (leaveOff || document.hidden || host.small.value) throw off;
  try {
    await BleClient.requestEnable();
  } catch {
    leaveOff = true;
    throw off;
  }
}

/* ---------- listening for devices ---------- */

const listeners = new Set<(r: ScanResult) => void>();
/** Devices heard since the last failed connection. Android only connects reliably to those. */
const heard = new Set<string>();
let scanning = false;
let holding = 0;
let turn: Promise<void> = Promise.resolve();

/** Starts or stops the one scan that everyone shares. Android allows only a few starts per minute. */
function updateScan(): Promise<void> {
  turn = turn
    .then(async () => {
      const want = listeners.size > 0 && holding === 0;
      if (want === scanning) return;
      scanning = want;
      if (!want) return BleClient.stopLEScan();
      await BleClient.requestLEScan({ allowDuplicates: true, scanMode: ScanMode.SCAN_MODE_LOW_LATENCY }, (r) => {
        heard.add(r.device.deviceId);
        for (const fn of [...listeners]) fn(r);
      });
    })
    .catch(() => {
      scanning = false;
    });
  return turn;
}

/** Bluetooth was switched on or off, which ends a scan without a word. */
function onSwitched(on: boolean) {
  scanning = false;
  heard.clear();
  if (on) void updateScan();
}

function listen(fn: (r: ScanResult) => void) {
  listeners.add(fn);
  void updateScan();
  return () => {
    listeners.delete(fn);
    void updateScan();
  };
}

/**
 * What this phone is connected to, also through other apps. A watch only has one connection, so while the COROS app
 * is using it, no scan finds it. But Android lets apps share a connection. For trainers Derny doesn't make use of that:
 * two apps that both set the resistance only get in each other's way.
 */
const linked = () => BleClient.getConnectedDevices([]).catch((): BleDevice[] => []);
const LOOK_AGAIN_MS = 2000;

/** Waits until a device is awake and in range. With the screen off Android finds nothing, so then just try. */
async function hear({ id, shared }: Device, until: AbortSignal): Promise<void> {
  const near = async () => heard.has(id) || document.hidden || (shared && (await linked()).some((d) => d.deviceId === id));
  if (await near()) return;
  const gone = fail('AbortError', 'Connecting was cancelled.');
  if (until.aborted) throw gone;
  await new Promise<void>((resolve, reject) => {
    const timer = shared ? setInterval(() => void near().then((yes) => yes && done()), LOOK_AGAIN_MS) : undefined;
    const quiet = listen((r) => r.device.deviceId === id && done());
    const stop = () => {
      clearInterval(timer);
      quiet();
    };
    const done = () => {
      stop();
      resolve();
    };
    until.addEventListener('abort', () => {
      stop();
      reject(gone);
    });
  });
}

/* ---------- a device ---------- */

class Characteristic extends EventTarget {
  value?: DataView;

  constructor(
    private readonly device: Device,
    private readonly service: string,
    readonly uuid: string,
  ) {
    super();
  }

  async startNotifications() {
    await this.device.inTurn(() =>
      BleClient.startNotifications(this.device.id, this.service, this.uuid, (v) => {
        this.value = v;
        this.dispatchEvent(new Event('characteristicvaluechanged'));
      }),
    );
    this.device.sending.push([this.service, this.uuid]);
    return this;
  }

  readValue() {
    return this.device.inTurn(async () => (this.value = await BleClient.read(this.device.id, this.service, this.uuid)));
  }

  writeValueWithResponse(data: BufferSource) {
    const view = ArrayBuffer.isView(data) ? new DataView(data.buffer, data.byteOffset, data.byteLength) : new DataView(data);
    return this.device.inTurn(() => BleClient.write(this.device.id, this.service, this.uuid, view));
  }
}

class Device extends EventTarget {
  private connected = false;
  private services: BleService[] = [];
  private line: Promise<unknown> = Promise.resolve();
  private closing: Promise<unknown> = Promise.resolve();
  private attempt: AbortController | null = null;
  /** Another app may use it at the same time. */
  readonly shared: boolean;
  /** The characteristics that send their value by themselves. */
  readonly sending: [service: string, characteristic: string][] = [];

  constructor(
    readonly id: string,
    readonly name: string,
  ) {
    super();
    this.shared = isWatch(name);
  }

  readonly gatt = {
    connect: () => this.connect(),
    disconnect: () => this.disconnect(),
    getPrimaryService: async (uuid: BluetoothServiceUUID) => {
      const want = full(uuid);
      const service = this.services.find((s) => s.uuid === want);
      if (!service) throw fail('NotFoundError', `No Services matching UUID ${want} found in Device.`);
      return {
        getCharacteristic: async (c: BluetoothCharacteristicUUID) => {
          const id = full(c);
          if (!service.characteristics.some((x) => x.uuid === id)) throw fail('NotFoundError', `No Characteristics matching UUID ${id} found in Service.`);
          return new Characteristic(this, want, id);
        },
      };
    },
  };

  /** Android handles one operation per device at a time. Devices don't wait for each other. */
  inTurn<T>(job: () => Promise<T>): Promise<T> {
    const run = async () => {
      if (!this.connected) throw fail('NetworkError', 'GATT Server is disconnected.');
      return job();
    };
    const result = this.line.then(run, run);
    this.line = result.catch(() => {});
    return result;
  }

  private async connect() {
    this.attempt?.abort();
    const attempt = (this.attempt = new AbortController());
    await Promise.all([prepare(), Promise.race([this.closing, new Promise((r) => setTimeout(r, CLOSE_MS))])]);
    await hear(this, attempt.signal);
    holding++; // some phones can't connect while they scan
    await updateScan();
    try {
      if (attempt.signal.aborted) throw fail('AbortError', 'Connecting was cancelled.');
      await BleClient.connect(this.id, this.lost, { timeout: CONNECT_MS });
      if (attempt.signal.aborted) {
        void BleClient.disconnect(this.id).catch(() => {});
        throw fail('AbortError', 'Connecting was cancelled.');
      }
      this.services = await BleClient.getServices(this.id);
      this.connected = true;
    } catch (e) {
      heard.delete(this.id);
      throw e instanceof DOMException ? e : fail('NetworkError', text(e));
    } finally {
      holding--;
      void updateScan();
    }
    return this.gatt;
  }

  private disconnect() {
    this.attempt?.abort();
    if (!this.connected) return;
    this.connected = false;
    this.closing = this.close(this.sending.splice(0)).catch(() => {});
    this.dispatchEvent(new Event('gattserverdisconnected'));
  }

  private async close(sending: [string, string][]) {
    // While the other app stays connected, the watch would go on sending.
    if (this.shared) for (const [s, c] of sending) await BleClient.stopNotifications(this.id, s, c).catch(() => {});
    await BleClient.disconnect(this.id);
  }

  private lost = () => {
    if (!this.connected) return;
    this.connected = false;
    this.sending.length = 0;
    this.dispatchEvent(new Event('gattserverdisconnected'));
  };
}

/* ---------- choosing and remembering ---------- */

const MEMORY = 'derny-devices';
const known = new Map<string, Device>();

function remembered(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(MEMORY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function deviceFor(id: string, name: string): Device {
  let d = known.get(id);
  if (!d) known.set(id, (d = new Device(id, name)));
  return d;
}

const nameOf = (r: ScanResult) => r.localName ?? r.device.name ?? '';

function fits(r: ScanResult, filters: BluetoothLEScanFilter[]) {
  const uuids = (r.uuids ?? []).map((u) => u.toLowerCase());
  return filters.some((f) => (f.services ?? []).every((s) => uuids.includes(full(s))) && (!f.namePrefix || nameOf(r).startsWith(f.namePrefix)));
}

export const appBluetooth = {
  async requestDevice(options: { filters: BluetoothLEScanFilter[] }) {
    leaveOff = false;
    await prepare();
    const what = options.filters.some((f) => f.services?.includes(SERVICE.heartRate)) ? 'strap' : 'trainer';
    const found = signal<Found[]>([]);
    const stop = listen((r) => {
      const id = r.device.deviceId;
      const before = found.value.find((f) => f.id === id);
      if (!before && !fits(r, options.filters)) return;
      const now = { id, name: nameOf(r) || before?.name || 'Unnamed device', rssi: r.rssi ?? before?.rssi ?? -100 };
      if (!before) found.value = [...found.value, now];
      else if (before.name !== now.name || before.rssi === null || Math.abs(before.rssi - now.rssi) > 8) found.value = found.value.map((f) => (f === before ? now : f));
    });
    const look = async () => {
      const more = (await linked()).filter((d) => isWatch(d.name ?? '') && !found.value.some((f) => f.id === d.deviceId));
      if (more.length) found.value = [...found.value, ...more.map((d) => ({ id: d.deviceId, name: d.name!, rssi: null }))];
    };
    const timer = what === 'strap' ? setInterval(() => void look(), LOOK_AGAIN_MS) : undefined;
    if (timer) void look();
    try {
      const id = await new Promise<string>((pick, reject) => {
        chooser.value = {
          what,
          found,
          pick,
          cancel: () => reject(fail('NotFoundError', 'User cancelled the chooser.')),
        };
      });
      const { name } = found.value.find((f) => f.id === id)!;
      localStorage.setItem(MEMORY, JSON.stringify({ ...remembered(), [id]: name }));
      return deviceFor(id, name);
    } finally {
      chooser.value = null;
      clearInterval(timer);
      stop();
    }
  },

  /** Devices that were chosen before. */
  async getDevices() {
    return Object.entries(remembered()).map(([id, name]) => deviceFor(id, name));
  },
};

export function startBluetooth() {
  BleClient.disableQueue(); // it would make the trainer wait for a strap that is out of range
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: appBluetooth });
}

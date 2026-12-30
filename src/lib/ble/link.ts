import { signal } from '@preact/signals';
import { host } from '../host';
import type { LinkState } from './types';

export type BluetoothSupport = 'ok' | 'browser' | 'insecure';

export function bluetoothSupport(): BluetoothSupport {
  if (typeof navigator !== 'undefined' && navigator.bluetooth) return 'ok';
  return typeof isSecureContext !== 'undefined' && !isSecureContext ? 'insecure' : 'browser';
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

class TimeoutError extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(message)), ms);
    p.then(
      (v) => (clearTimeout(timer), resolve(v)),
      (e) => (clearTimeout(timer), reject(e)),
    );
  });
}

/** Thrown by `setup` when trying again won't help. */
export class FatalLinkError extends Error {}

/** Where a link keeps the id of the device it used last. */
export interface DeviceMemory {
  get(): Promise<string | undefined>;
  set(id: string): void;
}

const CONNECT_MS = 20_000;
const LOOK_MS = 3 * 60_000;
const TRIES = 3;

/**
 * One Bluetooth device: the picker, the connection, and getting it back when it drops.
 * Subclasses subscribe to their characteristics in `setup`, which runs on every (re)connection.
 */
export abstract class BleLink {
  readonly simulated = false;
  readonly state = signal<LinkState>('off');
  readonly name = signal('');
  readonly problem = signal<string | null>(null);
  /** True while waiting for the device used last to wake up or come into range. */
  readonly looking = signal(false);
  readonly gaveUp = signal(false);

  private device: BluetoothDevice | null = null;
  private wanted = false;
  private generation = 0;
  private quickFailed = false;
  private sentAway = false;

  constructor(private readonly memory?: DeviceMemory) {}

  protected abstract request(): RequestDeviceOptions;
  protected abstract setup(server: BluetoothRemoteGATTServer): Promise<void>;
  protected teardown(): void {}
  protected readonly noAnswer: string = 'No answer. Come closer and turn the pedals.';

  /** Opens the device picker. In a browser this must be called from a tap or click. */
  async choose(): Promise<boolean> {
    this.stopLooking();
    this.problem.value = null;
    this.gaveUp.value = false;
    const before = this.state.value;
    this.state.value = 'choosing';
    let device: BluetoothDevice;
    try {
      device = await navigator.bluetooth.requestDevice(this.request());
    } catch (e) {
      this.state.value = before === 'on' ? 'on' : 'off';
      const err = e as DOMException;
      // Browsers use NotFoundError for a closed picker, but also when Bluetooth is off or not allowed.
      if (err.name !== 'AbortError' && !/cancel/i.test(err.message)) this.problem.value = explain(err);
      else this.gaveUp.value = this.state.value === 'off';
      return false;
    }
    this.sentAway = false;
    this.use(device);
    return this.connect();
  }

  /** Connects to the device picked earlier, without the picker. */
  async connect(patience = CONNECT_MS): Promise<boolean> {
    const device = this.device;
    if (!device?.gatt) return false;
    this.teardown();
    this.wanted = true;
    this.name.value = device.name || 'Unnamed device';
    this.state.value = 'connecting';
    this.problem.value = null;
    this.gaveUp.value = false;
    const generation = ++this.generation;
    try {
      await this.persist(generation, patience);
      if (generation !== this.generation) return false;
      this.memory?.set(device.id);
      return true;
    } catch (e) {
      if (generation !== this.generation) return false; // cancelled, or something newer is going on
      this.wanted = false;
      this.teardown();
      device.gatt.disconnect();
      this.state.value = 'off';
      // Not finding the device we looked for by ourselves isn't an error.
      this.problem.value = this.looking.value && e instanceof TimeoutError ? null : explain(e as Error);
      return false;
    }
  }

  /**
   * One tap to get back to the device used before. If that fails, the next tap opens the picker:
   * by then the browser no longer counts this tap, so it can't be opened right away.
   */
  async connectOrChoose(): Promise<boolean> {
    if (host.app) return this.choose(); // it reconnects by itself, so a tap means "another one"
    if (this.device && !this.quickFailed) {
      const ok = await this.connect();
      this.quickFailed = !ok;
      return ok;
    }
    this.quickFailed = false;
    return this.choose();
  }

  /**
   * Looks for the device used last and connects as soon as it wakes up, without asking.
   * Only where that is possible: in the Android app, and in browsers with `getDevices`.
   */
  async rejoin(): Promise<void> {
    if (!this.memory || this.state.value !== 'off' || this.sentAway || !navigator.bluetooth?.getDevices) return;
    const id = await this.memory.get();
    const device = id && (await navigator.bluetooth.getDevices()).find((d) => d.id === id);
    if (!device || this.state.value !== 'off') return;
    this.use(device);
    this.looking.value = true;
    await this.connect(LOOK_MS);
    this.looking.value = false;
  }

  stopLooking() {
    if (!this.looking.value) return;
    this.looking.value = false;
    this.disconnect();
  }

  /** The rider doesn't want this device now, so don't look for it again by ourselves. */
  sendAway() {
    this.sentAway = true;
    this.looking.value = false;
    this.disconnect();
  }

  disconnect() {
    this.wanted = false;
    this.generation++;
    this.teardown();
    this.device?.gatt?.disconnect();
    this.state.value = 'off';
    this.problem.value = null;
  }

  /** Forces a fresh connection, for when data stops although the link looks fine. */
  protected restart() {
    if (this.state.value !== 'on') return;
    this.device?.gatt?.disconnect();
    this.onDropped();
  }

  private use(device: BluetoothDevice) {
    if (this.device && this.device !== device) {
      this.device.removeEventListener('gattserverdisconnected', this.onDropped);
      this.disconnect();
    }
    this.device = device;
    device.addEventListener('gattserverdisconnected', this.onDropped);
  }

  private async open(generation: number, patience = CONNECT_MS) {
    const gatt = this.device!.gatt!;
    const server = await withTimeout(gatt.connect(), patience, this.noAnswer);
    if (generation !== this.generation) return;
    await withTimeout(
      this.setup(server),
      30000,
      'No answer. Accept the pairing request, or close other apps that use it.',
    );
    if (generation !== this.generation) return;
    this.state.value = 'on';
    this.problem.value = null;
  }

  /**
   * Opens the link. When Derny looks for a device by itself, nobody is there to tap again if that fails, and now and
   * then Android loses a request to connect without ever answering. The next one usually gets through.
   */
  private async persist(generation: number, patience: number) {
    for (let tries = 1; ; tries++) {
      try {
        return await this.open(generation, patience);
      } catch (e) {
        const hopeless = e instanceof FatalLinkError || e instanceof TimeoutError || tries === TRIES;
        if (hopeless || !this.looking.value || generation !== this.generation) throw e;
        this.teardown();
        this.device?.gatt?.disconnect();
        await wait(1000);
        if (generation !== this.generation) throw e;
      }
    }
  }

  private onDropped = () => {
    if (!this.wanted || this.state.value === 'connecting' || this.state.value === 'reconnecting') return;
    this.teardown();
    this.state.value = 'reconnecting';
    void this.recover(++this.generation);
  };

  private async recover(generation: number) {
    for (let attempt = 0; this.wanted && generation === this.generation; attempt++) {
      try {
        await this.open(generation);
        return;
      } catch (e) {
        this.teardown();
        this.device?.gatt?.disconnect();
        if (e instanceof FatalLinkError) {
          this.wanted = false;
          this.state.value = 'off';
          this.problem.value = e.message;
          return;
        }
        await wait(Math.min(8000, 500 * 2 ** attempt));
      }
    }
  }
}

function explain(e: Error): string {
  if (/not paired|not authorized|authentication|encryption/i.test(e.message)) return 'Accept the pairing request, then connect again.';
  if (/adapter|low energy|powered/i.test(e.message)) return 'Bluetooth is off. Turn it on.';
  if (/denied|permission to scan/i.test(e.message)) {
    return `Allow “Nearby devices” for ${host.app ? 'Derny' : 'the browser'} in the system settings${host.app ? ', up to Android 11 “Location”' : ''}.`;
  }
  if (/location is turned off/i.test(e.message)) return 'Turn on location, this Android version needs it for Bluetooth.';
  if (/disabled/i.test(e.message)) return 'Bluetooth is switched off in this browser.';
  if (e.name === 'SecurityError') return 'Allow Bluetooth in the site settings.';
  if (e.name === 'NetworkError') return 'No connection. Is another app using it?';
  return e.message || 'No connection. Try again.';
}

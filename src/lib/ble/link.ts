import { signal } from '@preact/signals';
import type { LinkState } from './types';

export type BluetoothSupport = 'ok' | 'browser' | 'insecure';

export function bluetoothSupport(): BluetoothSupport {
  if (typeof navigator !== 'undefined' && navigator.bluetooth) return 'ok';
  return typeof isSecureContext !== 'undefined' && !isSecureContext ? 'insecure' : 'browser';
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    p.then(
      (v) => (clearTimeout(timer), resolve(v)),
      (e) => (clearTimeout(timer), reject(e)),
    );
  });
}

/** Thrown by `setup` when trying again won't help. */
export class FatalLinkError extends Error {}

/**
 * One Bluetooth device: the picker, the connection, and getting it back when it drops.
 * Subclasses subscribe to their characteristics in `setup`, which runs on every (re)connection.
 */
export abstract class BleLink {
  readonly simulated = false;
  readonly state = signal<LinkState>('off');
  readonly name = signal('');
  readonly problem = signal<string | null>(null);

  private device: BluetoothDevice | null = null;
  private wanted = false;
  private generation = 0;
  private quickFailed = false;

  protected abstract request(): RequestDeviceOptions;
  protected abstract setup(server: BluetoothRemoteGATTServer): Promise<void>;
  protected teardown(): void {}

  /** Opens the browser's picker. Must be called from a tap or click. */
  async choose(): Promise<boolean> {
    this.problem.value = null;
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
      return false;
    }
    if (this.device && this.device !== device) this.drop();
    this.device = device;
    device.addEventListener('gattserverdisconnected', this.onDropped);
    return this.connect();
  }

  /** Connects to the device picked earlier, without the picker. */
  async connect(): Promise<boolean> {
    const device = this.device;
    if (!device?.gatt) return false;
    this.teardown();
    this.wanted = true;
    this.name.value = device.name || 'Unnamed device';
    this.state.value = 'connecting';
    this.problem.value = null;
    try {
      await this.open(++this.generation);
      return true;
    } catch (e) {
      this.wanted = false;
      this.teardown();
      device.gatt.disconnect();
      this.state.value = 'off';
      this.problem.value = explain(e as Error);
      return false;
    }
  }

  /**
   * One tap to get back to the device used before. If that fails, the next tap opens the picker:
   * by then the browser no longer counts this tap, so it can't be opened right away.
   */
  async connectOrChoose(): Promise<boolean> {
    if (this.device && !this.quickFailed) {
      const ok = await this.connect();
      this.quickFailed = !ok;
      return ok;
    }
    this.quickFailed = false;
    return this.choose();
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

  private drop() {
    this.device?.removeEventListener('gattserverdisconnected', this.onDropped);
    this.disconnect();
    this.device = null;
  }

  private async open(generation: number) {
    const gatt = this.device!.gatt!;
    const server = await withTimeout(gatt.connect(), 20000, 'It did not answer. Move closer and wake it up by turning the pedals.');
    if (generation !== this.generation) return;
    await withTimeout(this.setup(server), 30000, 'It connected but did not answer. Accept the pairing request if there is one, close other apps that use the device, and try again.');
    if (generation !== this.generation) return;
    this.state.value = 'on';
    this.problem.value = null;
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
  if (/not paired|not authorized|authentication|encryption/i.test(e.message)) return 'This device wants to be paired first. Accept the pairing request, then connect again.';
  if (/adapter|low energy|powered/i.test(e.message)) return 'Bluetooth is off. Turn it on and try again.';
  if (/denied|permission to scan/i.test(e.message)) return 'The browser may not look for devices. Allow it in the system settings, on Android under Nearby devices.';
  if (/disabled/i.test(e.message)) return 'Bluetooth for web pages is switched off in this browser.';
  if (e.name === 'SecurityError') return 'The browser blocked Bluetooth for this page. Allow it in the site settings.';
  if (e.name === 'NetworkError') return 'The connection failed. Make sure no other app is using the device, then try again.';
  return e.message || 'The connection failed. Try again.';
}

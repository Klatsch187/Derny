import { ControlQueue, command, type Outcome } from './ftms';
import { BleLink, FatalLinkError } from './link';
import { CrankCadence, parseCrank, parseHeartRate, parseIndoorBikeData } from './parse';
import type { Trainer, TrainerReading } from './types';
import { CHAR, SERVICE } from './uuids';

/** What the trainer should be doing, kept so it can be sent again after a dropout. */
type Demand = { kind: 'power'; watts: number } | { kind: 'grade'; percent: number };

const SILENCE_MS = 7000;
const REPEAT_MS = 20000; // say it again now and then, in case another app changed the load
const RETRY_MS = 2000;

export class BleTrainer extends BleLink implements Trainer {
  private listeners = new Set<(r: TrainerReading) => void>();
  private control: ControlQueue | null = null;
  private demand: Demand | null = null;
  private crank = new CrankCadence();
  private crankRpm: number | null = null;
  private relayed: { bpm: number; at: number } | null = null;
  private sentAt = 0;
  private maxPower = 2000;
  private lastData = 0;
  private watchdog: ReturnType<typeof setInterval> | undefined;

  protected request(): RequestDeviceOptions {
    return {
      // Any of these will do; KICKRs don't always advertise the fitness machine service.
      filters: [{ services: [SERVICE.fitnessMachine] }, { services: [SERVICE.cyclingPower] }, { namePrefix: 'KICKR' }, { namePrefix: 'Wahoo KICKR' }],
      optionalServices: [SERVICE.fitnessMachine, SERVICE.cyclingPower, SERVICE.heartRate],
    };
  }

  protected async setup(server: BluetoothRemoteGATTServer) {
    let service: BluetoothRemoteGATTService;
    try {
      service = await server.getPrimaryService(SERVICE.fitnessMachine);
    } catch (e) {
      if ((e as DOMException).name === 'NotFoundError') {
        throw new FatalLinkError("This device can't be controlled over Bluetooth. If it's a KICKR, update its firmware in the Wahoo app.");
      }
      throw e;
    }

    const data = await service.getCharacteristic(CHAR.indoorBikeData);
    data.addEventListener('characteristicvaluechanged', this.onData);
    await data.startNotifications();

    const point = await service.getCharacteristic(CHAR.controlPoint);
    const queue = new ControlQueue(point);
    point.addEventListener('characteristicvaluechanged', (e) => {
      const value = (e.target as BluetoothRemoteGATTCharacteristic).value;
      if (value) queue.onIndication(value);
    });
    await point.startNotifications(); // replies only come once these are on

    try {
      const range = await (await service.getCharacteristic(CHAR.powerRange)).readValue();
      const top = range.getInt16(2, true);
      if (top > 0) this.maxPower = top;
    } catch {
      // Optional; the default is fine.
    }
    await this.followCrank(server);
    await this.followHeart(server);

    this.control = queue;
    const granted = await queue.send(command.requestControl());
    if (granted === 'denied' || granted === 'refused') {
      throw new Error('Another app is controlling the trainer. Close Zwift or the Wahoo app and try again.');
    }
    await queue.send(command.start());
    if (this.demand) void this.push(this.demand);

    this.lastData = performance.now();
    this.watchdog = setInterval(() => {
      const now = performance.now();
      if (now - this.lastData > SILENCE_MS) this.restart();
      else if (this.demand && now - this.sentAt > REPEAT_MS) void this.push(this.demand);
    }, 1000);
  }

  protected override teardown() {
    clearInterval(this.watchdog);
    this.control?.close();
    this.control = null;
    this.relayed = null;
  }

  onReading(fn: (r: TrainerReading) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  setPower(watts: number) {
    this.demand = { kind: 'power', watts: Math.min(watts, this.maxPower) };
    void this.push(this.demand);
  }

  setGrade(percent: number) {
    this.demand = { kind: 'grade', percent };
    void this.push(this.demand);
  }

  release() {
    if (!this.demand) return;
    this.setGrade(0);
    this.demand = null; // from here on nothing is repeated, so we never take the trainer back from another app
  }

  private async push(d: Demand): Promise<void> {
    const queue = this.control;
    if (!queue) return; // sent again once the link is back
    this.sentAt = performance.now();
    const bytes = d.kind === 'power' ? command.targetPower(d.watts) : command.simulation(d.percent);
    let outcome: Outcome = await queue.send(bytes, 'load');
    if (outcome === 'denied') {
      // Another app took over, or the trainer forgot us. Ask again, once.
      if ((await queue.send(command.requestControl())) === 'ok') outcome = await queue.send(bytes, 'load');
    }
    if (outcome === 'ok') this.problem.value = null;
    else if (outcome === 'denied') this.problem.value = 'Another app is controlling the trainer. Close Zwift or the Wahoo app.';
    else if (outcome === 'timeout' || outcome === 'error') this.sentAt = performance.now() - REPEAT_MS + RETRY_MS;
  }

  private async followCrank(server: BluetoothRemoteGATTServer) {
    try {
      const service = await server.getPrimaryService(SERVICE.cyclingPower);
      const measurement = await service.getCharacteristic(CHAR.cyclingPowerMeasurement);
      measurement.addEventListener('characteristicvaluechanged', (e) => {
        const value = (e.target as BluetoothRemoteGATTCharacteristic).value;
        const crank = value && parseCrank(value);
        if (crank) this.crankRpm = this.crank.update(crank, performance.now());
      });
      await measurement.startNotifications();
    } catch {
      // Cadence then comes from the bike data alone.
    }
  }

  /** Newer KICKRs can pass on a strap that was paired with them in the Wahoo app (KICKR Bridge). */
  private async followHeart(server: BluetoothRemoteGATTServer) {
    try {
      const service = await server.getPrimaryService(SERVICE.heartRate);
      const measurement = await service.getCharacteristic(CHAR.heartRateMeasurement);
      measurement.addEventListener('characteristicvaluechanged', (e) => {
        const value = (e.target as BluetoothRemoteGATTCharacteristic).value;
        const bpm = value && parseHeartRate(value)?.bpm;
        this.relayed = bpm ? { bpm, at: performance.now() } : null;
      });
      await measurement.startNotifications();
    } catch {
      // Most trainers don't have this.
    }
  }

  private onData = (e: Event) => {
    const value = (e.target as BluetoothRemoteGATTCharacteristic).value;
    if (!value) return;
    this.lastData = performance.now();
    const d = parseIndoorBikeData(value);
    if (d.power === undefined && d.cadence === undefined && d.speed === undefined) return;
    const reading: TrainerReading = {
      power: d.power === undefined ? null : Math.max(0, d.power),
      cadence: d.cadence ?? this.crankRpm,
      speed: d.speed ?? null,
      heartRate: d.heartRate ?? (this.relayed && this.lastData - this.relayed.at < 5000 ? this.relayed.bpm : null),
    };
    for (const fn of this.listeners) fn(reading);
  };
}

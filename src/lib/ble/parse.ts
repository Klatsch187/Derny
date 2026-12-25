/** Decoders for the notifications the trainer and heart rate strap send. Pure functions, little-endian data. */

export interface BikeData {
  speed?: number; // km/h
  cadence?: number; // rpm
  power?: number; // W
  heartRate?: number; // bpm
}

/** Indoor Bike Data (0x2AD2). Only fields named in the flags are present, in a fixed order. */
export function parseIndoorBikeData(dv: DataView): BikeData {
  const out: BikeData = {};
  if (dv.byteLength < 2) return out;
  const flags = dv.getUint16(0, true);
  let at = 2;
  const read = (present: boolean, size: number, use?: (at: number) => void) => {
    if (!present) return;
    if (use && at + size <= dv.byteLength) use(at);
    at += size;
  };
  const bit = (n: number) => (flags & (1 << n)) !== 0;

  read(!bit(0), 2, (i) => (out.speed = dv.getUint16(i, true) / 100)); // bit 0 is inverted ("more data")
  read(bit(1), 2); // average speed
  read(bit(2), 2, (i) => (out.cadence = dv.getUint16(i, true) / 2));
  read(bit(3), 2); // average cadence
  read(bit(4), 3); // total distance
  read(bit(5), 2); // resistance level
  read(bit(6), 2, (i) => (out.power = dv.getInt16(i, true)));
  read(bit(7), 2); // average power
  read(bit(8), 5); // energy
  read(bit(9), 1, (i) => (out.heartRate = dv.getUint8(i) || undefined));
  if (out.heartRate === undefined) delete out.heartRate;
  return out;
}

export interface HeartData {
  bpm: number;
  contact: boolean | null; // null when the strap can't tell
  rr: number[]; // beat-to-beat intervals in ms
}

/** Heart Rate Measurement (0x2A37). */
export function parseHeartRate(dv: DataView): HeartData | null {
  if (dv.byteLength < 2) return null;
  const flags = dv.getUint8(0);
  const wide = (flags & 1) !== 0;
  if (wide && dv.byteLength < 3) return null;
  const bpm = wide ? dv.getUint16(1, true) : dv.getUint8(1);
  let at = wide ? 3 : 2;
  const contact = (flags & 4) !== 0 ? (flags & 2) !== 0 : null;
  if (flags & 8) at += 2; // energy expended
  const rr: number[] = [];
  if (flags & 16) for (; at + 2 <= dv.byteLength; at += 2) rr.push((dv.getUint16(at, true) / 1024) * 1000);
  return { bpm, contact, rr };
}

export interface CrankData {
  revs: number;
  time: number; // 1/1024 s
}

/** The crank part of Cycling Power Measurement (0x2A63), for trainers that leave cadence out of the bike data. */
export function parseCrank(dv: DataView): CrankData | null {
  if (dv.byteLength < 4) return null;
  const flags = dv.getUint16(0, true);
  if (!(flags & 0x20)) return null;
  let at = 4;
  if (flags & 0x01) at += 1; // pedal balance
  if (flags & 0x04) at += 2; // torque
  if (flags & 0x10) at += 6; // wheel
  if (at + 4 > dv.byteLength) return null;
  return { revs: dv.getUint16(at, true), time: dv.getUint16(at + 2, true) };
}

/** Turns cumulative crank counts into cadence. Handles the 16-bit counters wrapping around. */
export class CrankCadence {
  private last: CrankData | null = null;
  private lastChange = 0;
  private rpm: number | null = null;

  update(d: CrankData, nowMs: number): number | null {
    const prev = this.last;
    this.last = d;
    if (!prev) {
      this.lastChange = nowMs;
      return this.rpm;
    }
    const revs = (d.revs - prev.revs) & 0xffff;
    const ticks = (d.time - prev.time) & 0xffff;
    if (revs > 0 && ticks > 0 && revs < 20) {
      this.rpm = Math.round((revs * 60 * 1024) / ticks);
      this.lastChange = nowMs;
    } else if (nowMs - this.lastChange > 3000) {
      this.rpm = 0;
    }
    return this.rpm;
  }
}

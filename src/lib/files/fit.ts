import type { Ride, RideData } from '../ride/types';
import { speedsOf } from '../ride/summary';

/**
 * Writes a Garmin FIT activity file, which Strava, Garmin Connect, TrainingPeaks and GoldenCheetah import.
 * Layout: header, then definition messages (which fields follow) and data messages, then a checksum.
 */

const FIT_EPOCH = 631065600; // 1989-12-31T00:00:00Z in Unix seconds

const TYPES = {
  enum: { code: 0x00, size: 1, none: 0xff },
  uint8: { code: 0x02, size: 1, none: 0xff },
  uint16: { code: 0x84, size: 2, none: 0xffff },
  sint16: { code: 0x83, size: 2, none: 0x7fff },
  uint32: { code: 0x86, size: 4, none: 0xffffffff },
  uint32z: { code: 0x8c, size: 4, none: 0 },
} as const;

type Field = readonly [num: number, type: keyof typeof TYPES, count?: number];
type Value = number | null | (number | null)[];

interface Message {
  global: number;
  fields: readonly Field[];
}

const MESSAGES = {
  fileId: { global: 0, fields: [[0, 'enum'], [1, 'uint16'], [2, 'uint16'], [3, 'uint32z'], [4, 'uint32']] },
  event: { global: 21, fields: [[253, 'uint32'], [0, 'enum'], [1, 'enum']] },
  record: { global: 20, fields: [[253, 'uint32'], [7, 'uint16'], [3, 'uint8'], [4, 'uint8'], [6, 'uint16'], [5, 'uint32']] },
  hrv: { global: 78, fields: [[0, 'uint16', 5]] },
  lap: {
    global: 19,
    fields: [[254, 'uint16'], [253, 'uint32'], [2, 'uint32'], [7, 'uint32'], [8, 'uint32'], [9, 'uint32'], [15, 'uint8'], [16, 'uint8'], [17, 'uint8'], [19, 'uint16'], [20, 'uint16'], [0, 'enum'], [1, 'enum'], [25, 'enum'], [39, 'enum']],
  },
  session: {
    global: 18,
    fields: [[253, 'uint32'], [2, 'uint32'], [7, 'uint32'], [8, 'uint32'], [9, 'uint32'], [48, 'uint32'], [11, 'uint16'], [14, 'uint16'], [20, 'uint16'], [21, 'uint16'], [34, 'uint16'], [35, 'uint16'], [36, 'uint16'], [45, 'uint16'], [25, 'uint16'], [26, 'uint16'], [16, 'uint8'], [17, 'uint8'], [18, 'uint8'], [5, 'enum'], [6, 'enum'], [0, 'enum'], [1, 'enum']],
  },
  activity: { global: 34, fields: [[253, 'uint32'], [0, 'uint32'], [5, 'uint32'], [1, 'uint16'], [2, 'enum'], [3, 'enum'], [4, 'enum']] },
} as const satisfies Record<string, Message>;

class Writer {
  private buf = new DataView(new ArrayBuffer(1 << 16));
  private at = 0;
  private local = new Map<string, number>();

  private room(n: number) {
    if (this.at + n <= this.buf.byteLength) return;
    const next = new Uint8Array(this.buf.byteLength * 2);
    next.set(new Uint8Array(this.buf.buffer));
    this.buf = new DataView(next.buffer);
  }

  private put(v: number, size: 1 | 2 | 4) {
    this.room(size);
    if (size === 1) this.buf.setUint8(this.at, v);
    else if (size === 2) this.buf.setUint16(this.at, v, true);
    else this.buf.setUint32(this.at, v, true);
    this.at += size;
  }

  write(name: keyof typeof MESSAGES, values: Value[]) {
    const m: Message = MESSAGES[name];
    let id = this.local.get(name);
    if (id === undefined) {
      id = this.local.size;
      this.local.set(name, id);
      this.put(0x40 | id, 1);
      this.put(0, 1);
      this.put(0, 1); // little-endian
      this.put(m.global, 2);
      this.put(m.fields.length, 1);
      for (const [num, type, count = 1] of m.fields) {
        this.put(num, 1);
        this.put(TYPES[type].size * count, 1);
        this.put(TYPES[type].code, 1);
      }
    }
    this.put(id, 1);
    m.fields.forEach(([, type, count = 1], i) => {
      const t = TYPES[type];
      const list = Array.isArray(values[i]) ? (values[i] as (number | null)[]) : [values[i] as number | null];
      for (let k = 0; k < count; k++) {
        const v = list[k];
        const ok = v !== null && v !== undefined && Number.isFinite(v);
        this.put(ok ? Math.min(Math.max(0, Math.round(v)), t.none ? t.none - 1 : 0xffffffff) : t.none, t.size);
      }
    });
  }

  finish(): Uint8Array {
    const size = this.at;
    const out = new Uint8Array(14 + size + 2);
    const head = new DataView(out.buffer);
    head.setUint8(0, 14);
    head.setUint8(1, 0x20);
    head.setUint16(2, 21158, true);
    head.setUint32(4, size, true);
    out.set([0x2e, 0x46, 0x49, 0x54], 8); // ".FIT"
    head.setUint16(12, crc(out.subarray(0, 12)), true);
    out.set(new Uint8Array(this.buf.buffer, 0, size), 14);
    head.setUint16(14 + size, crc(out.subarray(0, 14 + size)), true);
    return out;
  }
}

function crc(bytes: Uint8Array): number {
  const table = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
  let c = 0;
  for (const b of bytes) {
    c = ((c >> 4) & 0x0fff) ^ table[c & 0xf]! ^ table[b & 0xf]!;
    c = ((c >> 4) & 0x0fff) ^ table[c & 0xf]! ^ table[(b >> 4) & 0xf]!;
  }
  return c;
}

export function encodeFit(ride: Ride, data: RideData): Uint8Array {
  const w = new Writer();
  const { streams } = data;
  const n = streams.power.length;
  const start = ride.startedAt / 1000 - FIT_EPOCH;

  /** Wall-clock time (FIT seconds) once `ridden` seconds have been ridden, pauses included. */
  const pauses = [...ride.pauses].sort((a, b) => a.at - b.at);
  const clock = (ridden: number) => start + ridden + pauses.reduce((sum, p) => (p.at < ridden ? sum + p.ms / 1000 : sum), 0);
  const end = clock(n);

  w.write('fileId', [4, 255, 0, Math.floor(ride.startedAt / 1000) & 0x7fffffff, start]);
  w.write('event', [start, 0, 0]); // timer, start

  const speeds = speedsOf(ride.laps, streams.power, ride.weight);
  const distance = new Float64Array(n + 1);
  let nextPause = 0;
  let rrAt = 0;
  for (let i = 0; i < n; i++) {
    while (nextPause < pauses.length && pauses[nextPause]!.at <= i) {
      const p = pauses[nextPause++]!;
      const from = clock(p.at);
      w.write('event', [from, 0, 4]); // timer, stop all
      w.write('event', [from + p.ms / 1000, 0, 0]);
    }
    const speed = speeds[i]!;
    distance[i + 1] = distance[i]! + speed;
    w.write('record', [clock(i + 1), streams.power[i] ?? null, streams.heart[i] ?? null, streams.cadence[i] ?? null, speed * 1000, distance[i + 1]! * 100]);
    const beats = data.rrCount?.[i] ?? 0;
    for (let k = 0; k < beats; k += 5) w.write('hrv', [data.rr!.slice(rrAt + k, rrAt + Math.min(beats, k + 5))]);
    rrAt += beats;
  }
  w.write('event', [end, 0, 4]);

  const s = ride.summary;
  ride.laps.forEach((lap, i) => {
    const heart = streams.heart.slice(lap.start, lap.end).filter((x): x is number => !!x);
    const power = streams.power.slice(lap.start, lap.end).filter((x): x is number => x !== null);
    const from = clock(lap.start + (i ? 0.001 : 0));
    const to = clock(lap.end);
    w.write('lap', [
      i, to, from, (to - from) * 1000, (lap.end - lap.start) * 1000, (distance[lap.end]! - distance[lap.start]!) * 100,
      lap.heart, heart.length ? Math.max(...heart) : null, lap.cadence, lap.power, power.length ? Math.max(...power) : null,
      9, 1, 2, 6, // event lap, stop, cycling, indoor
    ]);
  });
  w.write('session', [
    end, start, (end - start) * 1000, n * 1000, distance[n]! * 100, s.kj * 1000, s.kcal, n ? (distance[n]! / n) * 1000 : 0,
    s.power, s.maxPower, s.np, s.load * 10, s.intensity * 1000, ride.ftp, 0, ride.laps.length,
    s.heart, s.maxHeart, s.cadence, 2, 6, 8, 1, // cycling, indoor cycling, event session, stop
  ]);
  const offset = -new Date(ride.startedAt).getTimezoneOffset() * 60;
  w.write('activity', [end, n * 1000, end + offset, 1, 0, 26, 1]);
  return w.finish();
}

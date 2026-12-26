import { ftpBehind } from './curve';
import { expectedEffort, type Evidence } from './evidence';

/**
 * Learns a rider's fitness from ordinary rides, not only from tests.
 *
 * It keeps an estimate of the FTP, of the heart rate at FTP and at no load, of how the heart is doing these days, and
 * of how the rider uses the effort scale, and it knows how sure it is about each. Every ride moves them a little, by
 * as much as what it says is more certain than what was known (a Kalman filter):
 *
 * - Heart rate at a given power. A heart that beats slower for the same watts belongs to a fitter rider. In trained
 *   cyclists the power at 90% of the maximum heart rate went with their 40 km time at r = 0.91 to 0.94 (Lamberts and
 *   others, 2011). But 3 to 4 beats up or down from one day to the next are normal (Nuuttila and others, 2022),
 *   so one ride never says much.
 * - How hard the ride felt, against how hard it should have felt.
 * - Best efforts: whoever has held a power can hold it.
 * - Tests count most.
 *
 * After a hard block riders show a lower heart rate at the same power too, while everything feels harder (Hammes and
 * others, 2016). That is being tired, not being fit, so then the heart rate doesn't count.
 *
 * Nothing is stored. The whole history is gone through again whenever it changes, which takes a moment for years of it.
 */

export interface Seen {
  id: string;
  at: number; // ms
  /** The FTP it was ridden with. */
  ftp: number;
  evidence: Evidence | null;
  /** Best average power by duration. */
  peaks: Record<number, number>;
  /** What a test said. `sure` is false if nothing shows that the rider went all out: it may have been cut short. */
  test?: { ftp: number; kind: 'ramp' | '20min'; sure?: boolean };
  /** How hard it felt, 1 to 10. */
  effort?: number;
}

/** An FTP that the rider typed in, and whether it comes from a test or is a guess, if they have said so. */
export interface Said {
  at: number;
  ftp: number;
  guess?: boolean;
}

export interface Rider {
  ftp: number;
  maxHr: number;
  restingHr: number;
  /** How far to trust the maximum heart rate: seen in a ride, typed in, or never looked at. */
  maxHrFrom: 'seen' | 'said' | 'guess';
}

export type Reason = 'heart' | 'felt' | 'best' | 'test' | 'said' | 'break';

export interface Lesson {
  /** The ride, or null for a number that was typed in. */
  id: string | null;
  at: number;
  before: number;
  after: number;
  /** One standard deviation, as a share. */
  doubt: number;
  /** By how much each reason moved the FTP, as a share. */
  because: Partial<Record<Reason, number>>;
  /** Beats per minute above or below what was expected for these watts. */
  heart?: number;
  /** Points above or below what was expected, measured by how this rider rates. */
  felt?: number;
  /** Heart rate low but legs heavy. */
  tired?: boolean;
  /** Heart rate at FTP and at no load, as far as Derny knew it after this. */
  pulse: [threshold: number, idle: number];
}

export interface Fitness {
  ftp: number;
  /** One standard deviation, as a share of FTP. */
  doubt: number;
  /** Heart rate at FTP and at no load, and how sure the first one is. */
  heart: { threshold: number; idle: number; doubt: number };
  /** Beats per minute above or below usual these days. */
  lately: number;
  /** How many points above others this rider rates the same effort. */
  scale: number;
  /** Rides with a usable heart rate. */
  beats: number;
  /** Rides with a rating. */
  ratings: number;
  tests: number;
  lessons: Lesson[];
}

const DAY = 86_400_000;
const N = 6;
const [FTP, HOT, IDLE, SCALE, LATELY, TODAY] = [0, 1, 2, 3, 4, 5];

const sq = (x: number) => x * x;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** How uncertain things are, as standard deviations. */
const DOUBT = {
  /** FTP by how it came about, as a share. Whoever types in a number later has a reason, so that one counts more. */
  start: 0.25,
  said: 0.08,
  measured: 0.05,
  guessed: 0.16,
  saidLater: 0.05,
  changed: 0.1,
  ramp: 0.04,
  '20min': 0.03,
  best: 0.035,
  /** Heart rate at FTP in bpm, by where the maximum comes from. */
  hot: { seen: 6.5, said: 8.5, guess: 13 },
  idle: 9,
  /** Heart rate over some days, from day to day, and within a ride. */
  lately: 2.5,
  day: 3,
  beat: 2,
  /** Points on the effort scale: from rider to rider, and from ride to ride when it was hard or easy. */
  scale: 0.8,
  hard: 1.2,
  easy: 1.6,
  /** What changes within a day, times the square root of the days. */
  drift: { ftp: 0.0055, hot: 0.12, idle: 0.2, scale: 0.03 },
};
/** Days after which a heart that beats faster or slower than usual is back to normal by two thirds. */
const PASSES = 8;
/** Fitness starts to go after so many days without riding, by this share a day. */
const BREAK = { after: 10, loss: 0.0015, most: 0.12 };
/** Beats per minute that the heart drifts upwards in a minute of steady riding, after the first twenty. */
const DRIFT = 0.08;

class Filter {
  x: number[];
  p: number[][];

  constructor(x: number[], sd: number[]) {
    this.x = x;
    this.p = sd.map((s, i) => sd.map((_, k) => (i === k ? s * s : 0)));
  }

  /** Takes in a measurement that is off by `gap` from what was expected. `h` says how it depends on each part. */
  see(h: number[], gap: number, noise: number, most = 3) {
    const ph = this.p.map((row) => row.reduce((a, v, k) => a + v * h[k]!, 0));
    const s = h.reduce((a, v, i) => a + v * ph[i]!, 0) + noise * noise;
    // Something far off is more likely a bad day than news.
    const z = clamp(gap, -most * Math.sqrt(s), most * Math.sqrt(s));
    for (let i = 0; i < N; i++) this.x[i]! += (ph[i]! / s) * z;
    for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) this.p[i]![k]! -= (ph[i]! * ph[k]!) / s;
  }

  spread(h: number[], noise: number) {
    return Math.sqrt(h.reduce((a, v, i) => a + v * this.p[i]!.reduce((b, w, k) => b + w * h[k]!, 0), 0) + noise * noise);
  }

  /** Lets one part fade towards zero and grow uncertain again. `keep` = 0 forgets it altogether. */
  fade(i: number, keep: number, sd: number) {
    this.x[i]! *= keep;
    for (let k = 0; k < N; k++) {
      this.p[i]![k]! *= keep;
      this.p[k]![i]! *= keep;
    }
    this.p[i]![i]! += sd * sd * (1 - keep * keep);
  }

  get ftp() {
    return Math.exp(this.x[FTP]!);
  }
  get doubt() {
    return Math.sqrt(this.p[FTP]![FTP]!);
  }
}

type Point = Evidence['heartAt'][number];

/** One steady part per level of power, the earliest one, because the heart drifts upwards during a ride. */
function points(e: Evidence, ftp: number): Point[] {
  const seen = new Map<number, Point>();
  for (const p of e.heartAt) {
    const share = p[0] / ftp;
    // Above threshold the heart never settles, and far below it says little.
    if (share < 0.4 || share > 1.04) continue;
    const level = Math.round(share * 10);
    if (!seen.has(level)) seen.set(level, p);
  }
  return [...seen.values()].slice(0, 5);
}

/** `active` are the times of other trainings, which say nothing about power but keep the rider fit. */
export function learn(rider: Rider, rides: Seen[], said: Said[] = [], active: number[] = []): Fitness {
  const list: { at: number; ride?: Seen; said?: Said }[] = [...rides.map((ride) => ({ at: ride.at, ride })), ...said.map((s) => ({ at: s.at, said: s })), ...active.map((at) => ({ at }))].sort((a, b) => a.at - b.at);
  const first = list.find((x) => x.ride || x.said);
  const start = first?.said?.ftp ?? first?.ride?.ftp ?? rider.ftp;
  const reserve = rider.maxHr - rider.restingHr;
  const f = new Filter([Math.log(start), rider.restingHr + 0.86 * reserve, rider.restingHr + 0.2 * reserve, 0, 0, 0], [DOUBT.start, DOUBT.hot[rider.maxHrFrom], DOUBT.idle, DOUBT.scale, DOUBT.lately, 0]);
  const lessons: Lesson[] = [];
  const count = { beats: 0, ratings: 0, tests: 0 };
  let last = first?.at ?? 0;
  let ridden = first?.at ?? 0;

  for (const x of list) {
    if (!first || x.at < first.at) continue;
    const before = f.ftp;
    const because: Lesson['because'] = {};
    const step = (why: Reason, fn: () => void) => {
      const was = f.x[FTP]!;
      fn();
      because[why] = (because[why] ?? 0) + (f.x[FTP]! - was);
    };

    const days = Math.max(0, (x.at - last) / DAY);
    last = x.at;
    f.p[FTP]![FTP]! += days * sq(DOUBT.drift.ftp);
    f.p[HOT]![HOT]! += days * sq(DOUBT.drift.hot);
    f.p[IDLE]![IDLE]! += days * sq(DOUBT.drift.idle);
    f.p[SCALE]![SCALE]! += days * sq(DOUBT.drift.scale);
    f.fade(LATELY, Math.exp(-days / PASSES), DOUBT.lately);
    const idle = (x.at - ridden) / DAY - BREAK.after;
    if (idle > 0) {
      const lost = Math.min(BREAK.most, idle * BREAK.loss);
      step('break', () => (f.x[FTP]! -= lost));
      f.p[FTP]![FTP]! += sq(lost * 0.6);
      ridden = x.at - BREAK.after * DAY;
    }
    if (!x.ride && !x.said) {
      ridden = x.at;
      continue;
    }

    const lesson: Lesson = { id: x.ride?.id ?? null, at: x.at, before, after: before, doubt: f.doubt, because, pulse: [0, 0] };
    if (x.said) {
      const { ftp, guess } = x.said;
      const later = lessons.length > 0 && !guess;
      if (later) f.p[FTP]![FTP]! += sq(DOUBT.changed);
      step('said', () => f.see([1, 0, 0, 0, 0, 0], Math.log(ftp) - f.x[FTP]!, later ? DOUBT.saidLater : guess ? DOUBT.guessed : guess === false ? DOUBT.measured : DOUBT.said));
    }

    const r = x.ride;
    if (r) {
      ridden = x.at;
      f.fade(TODAY, 0, DOUBT.day);
      const e = r.evidence;
      /** How hard it should have felt for somebody with this FTP, by how this rider rates. */
      const effort = () => expectedEffort(e!.strain, r.ftp / f.ftp) + f.x[SCALE]!;
      // Whose legs gave way had a hard time, whether they say so or not.
      const rated = r.effort ?? (e && e.gaveWay >= 15 ? Math.max(8.5, expectedEffort(e.strain) + 1.5) : undefined);
      if (rated !== undefined && e) lesson.felt = rated - effort();
      if (r.effort !== undefined) count.ratings++;

      /** What the heart should do at these watts, and how that depends on each part. */
      const heart = (watts: number): [number, number[]] => {
        const q = watts / f.ftp;
        const span = f.x[HOT]! - f.x[IDLE]!;
        return [f.x[IDLE]! + span * q + f.x[LATELY]! + f.x[TODAY]!, [-span * q, q, 1 - q, 0, 1, 1]];
      };
      const early = (p: Point) => p[1] - DRIFT * Math.max(0, p[2] - 20);
      const steady = e ? points(e, f.ftp) : [];
      // A strap that has slipped or a watch that counts the pedal strokes is far off everywhere.
      const usable = steady.filter((p) => {
        const [want, h] = heart(p[0]);
        return Math.abs(early(p) - want) < 4 * f.spread(h, DOUBT.beat);
      });
      if (usable.length && usable.length * 2 > steady.length) {
        count.beats++;
        lesson.heart = usable.reduce((a, p) => a + early(p) - heart(p[0])[0], 0) / usable.length;
        lesson.tired = lesson.felt !== undefined && lesson.felt >= 1.5 && lesson.heart <= -3;
        if (!lesson.tired) {
          step('heart', () => {
            for (const p of usable) {
              const [want, h] = heart(p[0]);
              f.see(h, early(p) - want, DOUBT.beat);
            }
          });
        }
      }

      const test = r.test && (r.test.sure !== false || r.test.ftp >= f.ftp) ? r.test : null;
      if (test) {
        count.tests++;
        step('test', () => f.see([1, 0, 0, 0, 0, 0], Math.log(test.ftp) - f.x[FTP]!, DOUBT[test.kind], 4));
      } else {
        const proven = Math.max(0, ...Object.entries(r.peaks).filter(([d]) => +d >= 180 && +d <= 3600).map(([d, w]) => ftpBehind(w, +d)));
        if (proven > f.ftp) step('best', () => f.see([1, 0, 0, 0, 0, 0], Math.log(proven / f.ftp), DOUBT.best));
        if (rated !== undefined && e && !r.test) {
          const want = effort();
          // The slope of the expectation: how many points one more percent of FTP would have saved.
          const slope = (expectedEffort(e.strain, r.ftp / f.ftp / 1.02) - expectedEffort(e.strain, (r.ftp / f.ftp) * 1.02)) / (2 * Math.log(1.02));
          const noise = (want - f.x[SCALE]! >= 5 ? DOUBT.hard : DOUBT.easy) * (r.effort === undefined || lesson.tired ? 1.5 : 1);
          step('felt', () => f.see([slope, 0, 0, 1, 0, 0], rated - want, noise, 2));
        }
      }
    }
    lesson.after = f.ftp;
    lesson.doubt = f.doubt;
    lesson.pulse = [f.x[HOT]!, f.x[IDLE]!];
    lessons.push(lesson);
  }

  return {
    ftp: f.ftp,
    doubt: f.doubt,
    heart: { threshold: f.x[HOT]!, idle: f.x[IDLE]!, doubt: Math.sqrt(f.p[HOT]![HOT]!) },
    lately: f.x[LATELY]!,
    scale: f.x[SCALE]!,
    ...count,
    lessons,
  };
}

/** Heart rate that goes with a power, for this rider on an ordinary day. */
export const heartFor = (f: Fitness, watts: number) => f.heart.idle + (f.heart.threshold - f.heart.idle) * (watts / f.ftp);
/** The same, as it was after one of the rides. */
export const heartThen = (l: Lesson, watts: number) => l.pulse[1] + (l.pulse[0] - l.pulse[1]) * (watts / l.after);

/* ---------- from the estimate to the FTP that rides are built on ---------- */

export const STEP = { up: 0.03, down: 0.04, least: 0.015, sure: 0.12, guess: 0.13 };

/**
 * The FTP to use after a ride: a step towards the estimate, or null if it should stay. Small and rare enough that
 * the watts of a workout don't jump around. Without a confirmed FTP the first good estimate replaces the guess at once.
 */
export function follow(now: number, f: Fitness, sure: boolean): number | null {
  const gap = f.ftp / now - 1;
  if (Math.abs(gap) < STEP.least) return null;
  if (!sure) return f.doubt <= STEP.guess ? Math.round(f.ftp) : null;
  if (f.doubt > STEP.sure) return null;
  const next = Math.round(now * (1 + clamp(gap, -STEP.down, STEP.up)));
  return next === now ? null : next;
}

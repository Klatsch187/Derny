import { evidenceOf, expectedEffort, strain } from '../../src/lib/fitness/evidence';
import { follow, learn, type Fitness, type Rider, type Said, type Seen } from '../../src/lib/fitness/learn';
import { bestEfforts } from '../../src/lib/metrics/power';
import { easyRide, hardRide, longRide } from '../../src/lib/plan/bike';
import { GOALS } from '../../src/lib/plan/goals';
import type { Streams } from '../../src/lib/ride/engine';
import { expand, parseProgram } from '../../src/lib/workout/parse';
import { targetWatts } from '../../src/lib/workout/plan';

/** Made-up riders whose real fitness is known, to see whether Derny finds it out. */

export function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return { next, gauss };
}

export interface Body {
  ftp: number;
  threshold: number;
  idle: number;
  /** Beats per minute that the heart drifts up in a minute after the first twenty. */
  drift: number;
}

/** A ride on the trainer, second by second, as this body would do it. `shift` moves the heart rate of the whole ride. */
export function rideOf(text: string, used: number, body: Body, shift: number, rnd: ReturnType<typeof random>): Streams {
  const s: Streams = { power: [], target: [], cadence: [], heart: [] };
  let bpm = body.idle - 15;
  for (const g of expand(parseProgram(text))) {
    for (let t = 0; t < g.duration; t++) {
      const target = targetWatts(g.load, t / g.duration, used) ?? 0.6 * used;
      const minute = s.power.length / 60;
      const share = target / body.ftp;
      // Close to the maximum the heart rate climbs less.
      const want = body.idle + (body.threshold - body.idle) * (share > 1 ? 1 + (share - 1) * 0.5 : share) + shift + body.drift * Math.max(0, minute - 20);
      bpm += (want - bpm) / (want > bpm ? 38 : 50);
      s.power.push(Math.round(target + rnd.gauss() * 4));
      s.target.push(Math.round(target));
      s.cadence.push(Math.round(88 + rnd.gauss() * 2));
      s.heart.push(Math.round(bpm + rnd.gauss()));
    }
  }
  return s;
}

export interface Season {
  seed: number;
  weeks?: number;
  heart?: boolean;
  rate?: boolean;
  /** Whether the rider has typed in an FTP. */
  sure?: boolean;
  /** How far that FTP is from the truth, as a share. Random if left out. */
  off?: number;
  /** Whether they call it a guess. */
  guess?: boolean;
  /** Error of the maximum heart rate in the profile. */
  maxOff?: number;
  /** Change of the true FTP per week, as a share. */
  gain?: number;
  /** A ramp test at the start of these weeks. */
  tests?: number[];
}

/** A season of four rides a week in which the FTP follows the learner. */
export function season(o: Season) {
  const { weeks = 12, heart = true, rate = true, sure = true, gain = 0.004, tests = [], seed } = o;
  const rnd = random(seed);
  const start = 150 + rnd.next() * 130;
  const max = 175 + rnd.next() * 20;
  const rest = 48 + rnd.next() * 18;
  const body: Body = {
    ftp: start,
    threshold: rest + (0.86 + rnd.gauss() * 0.035) * (max - rest),
    idle: rest + (0.2 + rnd.gauss() * 0.05) * (max - rest),
    drift: 0.02 + rnd.next() * 0.13,
  };
  const scale = rnd.gauss() * 0.8;
  const sharp = 0.7 + rnd.next() * 0.8; // how much a wrong FTP shows in the ratings
  const real = (day: number) => start * (1 + gain) ** (day / 7);
  const typed = Math.round(sure ? start * (1 + (o.off ?? rnd.gauss() * 0.08)) : 200);
  let used = typed;
  const rider: Rider = { ftp: typed, maxHr: Math.round(max + (o.maxOff ?? rnd.gauss() * 4)), restingHr: Math.round(rest), maxHrFrom: sure ? 'said' : 'guess' };
  const said: Said[] = sure ? [{ at: 0, ftp: typed, ...(o.guess === undefined ? {} : { guess: o.guess }) }] : [];
  const seen: Seen[] = [];
  const goal = GOALS[1]!;
  let fit: Fitness | null = null;
  const path: number[] = [];
  let known = sure;
  let mood = 0; // the heart over some days
  let last = 0;
  for (let w = 0; w < weeks; w++) {
    const level = Math.min(7, Math.floor(w / 2) + 1);
    const plan: [number, string][] = [
      [1, hardRide({ family: w % 2 ? 'threshold' : 'sweetspot', level, most: 75, goal }).text!],
      [3, easyRide(60, w, 'steady').text!],
      [4, hardRide({ family: w % 3 ? 'tempo' : 'vo2', level, most: 70, goal }).text!],
      [6, longRide(100, 'base', goal, 'steady').text!],
    ];
    if (tests.includes(w)) {
      const day = w * 7;
      const ftp = Math.round(real(day) * (1 + rnd.gauss() * 0.035));
      seen.push({ id: `t${w}`, at: day * 86_400_000, ftp: used, evidence: null, peaks: {}, test: { ftp, kind: 'ramp' } });
      used = ftp;
      known = true;
    }
    for (const [d, text] of plan) {
      const day = w * 7 + d;
      body.ftp = real(day);
      const keep = Math.exp(-(day - last) / 8);
      mood = mood * keep + rnd.gauss() * 2.2 * Math.sqrt(1 - keep * keep);
      last = day;
      const shift = mood + rnd.gauss() * 3 + (rnd.next() < 0.04 ? 8 : 0);
      const s = rideOf(text, used, body, shift, rnd);
      const e = evidenceOf(heart ? s : { ...s, heart: s.heart.map(() => null) }, used);
      const planned = expectedEffort(e.strain);
      const felt = planned + sharp * (expectedEffort(strain(s.power, body.ftp)) - planned);
      const effort = Math.min(10, Math.max(1, Math.round(felt + scale + rnd.gauss())));
      seen.push({ id: `${day}`, at: day * 86_400_000, ftp: used, evidence: e, peaks: bestEfforts(s.power.map((x) => x ?? 0)), ...(rate ? { effort } : {}) });
      fit = learn(rider, seen, said);
      const next = follow(used, fit, known);
      if (next !== null) (used = next), (known = true);
      path.push(used / body.ftp - 1);
    }
  }
  return { typed, truth: body.ftp, used, fit: fit!, path };
}

export const quantile = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]!;

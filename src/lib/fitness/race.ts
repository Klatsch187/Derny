import { FADE, share } from './curve';

/**
 * How long a race would take. The ride is worked out from the forces on the road: air, tyres and gravity. That model
 * hits measured power to within a few watts (Martin and others, 1998); what it can't know is the wind, the corners and
 * how well somebody paces. Runs and swims come from a time over 10 km and over 400 m.
 */

export type RaceId = 'sprint' | 'olympic' | 'half' | 'ironman' | 'tt' | 'climb' | 'ride';
export type Position = 'road' | 'bars' | 'tt';

export interface Racer {
  ftp: number;
  kg: number;
  /** How fast power falls over the hours, see curve.ts. */
  fade: number;
  position: Position;
  /** Seconds for 10 km on foot and 400 m in the water. */
  run10k?: number;
  swim400?: number;
}

export interface Race {
  id: RaceId;
  name: string;
  /** Metres to swim, kilometres to ride and run, and metres of climbing on the bike. */
  swim: number;
  km: number;
  climb: number;
  run: number;
  /** Seconds for changing between the sports. */
  change: number;
  /** Ends on top, so nothing of the climb comes back. */
  up?: boolean;
  /** Share of what the rider could hold for the time of the ride. After it there may be a run. */
  hold: number;
  /** Time lost to corners, wind and traffic, as a share. */
  lost: number;
  /** The road itself, if Derny knows it. */
  slopes?: Slopes;
}

export const RACES: Race[] = [
  { id: 'sprint', name: 'Sprint triathlon', swim: 750, km: 20, climb: 100, run: 5, change: 240, hold: 0.96, lost: 0.03 },
  { id: 'olympic', name: 'Olympic triathlon', swim: 1500, km: 40, climb: 250, run: 10, change: 300, hold: 0.95, lost: 0.03 },
  { id: 'half', name: 'Half Ironman', swim: 1900, km: 90, climb: 700, run: 21.0975, change: 480, hold: 0.93, lost: 0.03 },
  { id: 'ironman', name: 'Ironman', swim: 3800, km: 180, climb: 1400, run: 42.195, change: 840, hold: 0.91, lost: 0.03 },
  { id: 'tt', name: 'Time trial', swim: 0, km: 40, climb: 100, run: 0, change: 0, hold: 0.99, lost: 0.02 },
  { id: 'climb', name: 'Alpe d’Huez', swim: 0, km: 13.8, climb: 1120, run: 0, change: 0, up: true, hold: 0.99, lost: 0.01 },
  { id: 'ride', name: 'Long ride', swim: 0, km: 120, climb: 1500, run: 0, change: 0, hold: 0.92, lost: 0.05 },
];

/** Drag area of a rider of 75 kg in m². From hands on the hoods to a time trial position it falls by up to a third. */
const DRAG: Record<Position, number> = { road: 0.34, bars: 0.28, tt: 0.245 };
const AIR = 1.2; // kg/m³
const TYRES = 0.005;
const CHAIN = 0.975;
const BIKE = 10; // kg, with bottles and clothes
const G = 9.81;
/** Nobody rides down faster than that on average. */
export const DOWN = 13.5; // m/s

/** Speed in m/s at a power on a slope. */
export function speedAt(watts: number, slope: number, kg: number, drag: number): number {
  const m = kg + BIKE;
  const angle = Math.atan(slope);
  const pull = m * G * (TYRES * Math.cos(angle) + Math.sin(angle));
  const air = 0.5 * AIR * drag;
  // From above, Newton's steps come down to the speed without ever passing it.
  let v = 30;
  for (let i = 0; i < 40; i++) {
    const step = (air * v * v * v + pull * v - watts * CHAIN) / (3 * air * v * v + pull);
    if (!(step > 1e-6)) break;
    v -= step;
  }
  return Math.max(0.5, v);
}

export const dragOf = (r: Pick<Racer, 'kg' | 'position'>) => DRAG[r.position] * (r.kg / 75) ** 0.45;

/**
 * The power for a slope, seen from the one on the flat.
 *
 * Where it goes up, more power saves a lot of time, and where it goes down hardly any. Seven cyclists who rode ups and
 * downs of 5% with 5% more and 5% less power needed 3670 instead of 3758 seconds, at the same average power, heart rate
 * and effort (Atkinson, Peacock and Law, 2007). But two of them couldn't keep it up to the end, and the winner of a
 * hilly Ironman stayed within 7% of his average (Pryor and others, 2018). So it is a tenth on top where the road goes
 * up by 5%, and little more where it gets steeper. Down from 6% on, the legs only keep turning.
 */
export const effortOn = (slope: number) => (slope >= 0 ? 1 + 2 * Math.min(0.05, slope) + Math.min(0.07, Math.max(0, slope - 0.05)) : 1 + 10 * Math.max(-0.06, slope));

export type Slopes = readonly (readonly [slope: number, metres: number])[];

/** Seconds for a road of which every slope is known. `watts` is the normalized power. */
export function slopeTime(slopes: Slopes, watts: number, kg: number, drag: number): number {
  let flat = watts;
  let seconds = 0;
  for (let i = 0; i < 3; i++) {
    let hard = 0;
    seconds = 0;
    for (const [slope, metres] of slopes) {
      const effort = effortOn(slope);
      const s = metres / Math.min(DOWN, speedAt(flat * effort, slope, kg, drag));
      seconds += s;
      hard += effort ** 4 * s;
    }
    flat = watts / (hard / seconds) ** 0.25;
  }
  return seconds;
}

/** Seconds for a course at a power that is spread like riders spread it: more uphill, little downhill. */
export function rideTime(race: Pick<Race, 'km' | 'climb' | 'up' | 'lost' | 'slopes'>, watts: number, r: Pick<Racer, 'kg' | 'position'>): number {
  const drag = dragOf(r);
  if (race.slopes) return slopeTime(race.slopes, watts, r.kg, drag) * (1 + race.lost);
  const metres = race.km * 1000;
  if (race.up) return (metres / speedAt(watts, race.climb / metres, r.kg, drag)) * (1 + race.lost);
  // The hillier, the steeper the hills. What goes up comes down again.
  const hilly = race.climb / race.km;
  const slope = Math.max((2 * race.climb) / metres / 0.95, Math.min(0.07, 0.015 + 0.0025 * hilly));
  const up = race.climb / slope;
  const flat = metres - 2 * up;
  // Nobody pushes down a steep hill, but on a gentle one most keep pedalling.
  const easy = Math.max(0.3, 0.98 - 12 * slope);
  const seconds = up / speedAt(watts * 1.05, slope, r.kg, drag) + flat / speedAt(watts * 0.98, 0, r.kg, drag) + up / Math.min(DOWN, speedAt(watts * easy, -slope, r.kg, drag));
  return seconds * (1 + race.lost);
}

/** The power for the ride and the time it takes. The longer it takes, the less can be held, so the two have to be found together. */
export function rideOf(race: Race, r: Racer): { seconds: number; watts: number } {
  let seconds = race.km * 130;
  let watts = 0;
  for (let i = 0; i < 25; i++) {
    watts = r.ftp * share(seconds, r.fade) * race.hold;
    seconds = (seconds + rideTime(race, watts, r)) / 2;
  }
  return { seconds, watts };
}

/**
 * Riegel's formula holds up to a half marathon. For half of all hobby runners it is at least ten minutes too fast over
 * the full distance (Vickers and Vertosick, 2016), so there the time grows faster. After the ride the legs are slower.
 */
export function runOf(km: number, run10k: number): number {
  const grows = km > 30 ? 1.1 : 1.06;
  const tired = km < 7 ? 1.03 : km < 15 ? 1.05 : km < 30 ? 1.07 : 1.13;
  return run10k * (km / 10) ** grows * tired;
}

export const swimOf = (metres: number, swim400: number) => (swim400 / 4) * 1.06 * 15 * (metres / 1500) ** 1.03;

export interface Legs {
  swim: number;
  ride: number;
  run: number;
  change: number;
  total: number;
  watts: number;
  /** One standard deviation of the total, in seconds. */
  doubt: number;
}

/** What is missing for a prediction. */
export const missing = (race: Race, r: Racer): ('run' | 'swim')[] => [...(race.swim && !r.swim400 ? (['swim'] as const) : []), ...(race.run && !r.run10k ? (['run'] as const) : [])];

/** How far off the parts can be although the numbers are right, as a share. */
const OFF = { ride: 0.04, run: 0.045, swim: 0.06 };

export function predict(race: Race, r: Racer, ftpDoubt = 0.05): Legs {
  const { seconds: ride, watts } = rideOf(race, r);
  const run = race.run && r.run10k ? runOf(race.run, r.run10k) : 0;
  const swim = race.swim && r.swim400 ? swimOf(race.swim, r.swim400) : 0;
  const more = rideOf(race, { ...r, ftp: r.ftp * (1 + ftpDoubt) }).seconds;
  const doubt = Math.hypot(ride - more, ride * OFF.ride, run * OFF.run, swim * OFF.swim);
  return { swim, ride, run, change: race.change, total: swim + ride + run + race.change, watts, doubt };
}

/* ---------- getting better ---------- */

/** By how much running and swimming get faster while the FTP grows: speed gains less than power. */
const SPEED = { run: 0.5, swim: 0.4 };

/** The same rider with this much more FTP, and as much better on foot and in the water. */
export const improved = (r: Racer, gain: number): Racer => ({
  ...r,
  ftp: r.ftp * (1 + gain),
  ...(r.run10k ? { run10k: r.run10k / (1 + SPEED.run * gain) } : {}),
  ...(r.swim400 ? { swim400: r.swim400 / (1 + SPEED.swim * gain) } : {}),
});

/** The improvement that a finishing time takes, as a share of FTP. Negative if the rider is fast enough already. */
export function neededFor(race: Race, r: Racer, seconds: number): number | null {
  const at = (g: number) => predict(race, improved(r, g)).total;
  let lo = -0.4;
  let hi = 1.5;
  if (at(hi) > seconds || at(lo) < seconds) return null;
  for (let i = 0; i < 40; i++) {
    const g = (lo + hi) / 2;
    if (at(g) > seconds) lo = g;
    else hi = g;
  }
  return (lo + hi) / 2;
}

/**
 * How much FTP regular training can add, as a share, by how far the rider already is. A coach's rule of thumb and no
 * law of nature: over 13 studies, training at threshold moved it by about 7%, training above it by 12% (Peric and others,
 * 2026). It gets less from month to month, and people differ a lot, so it is always shown as a range.
 */
const ROOM: readonly (readonly [wattsPerKilo: number, most: number])[] = [
  [2, 0.24],
  [2.5, 0.18],
  [3, 0.13],
  [3.5, 0.09],
  [4, 0.06],
  [4.5, 0.035],
  [5.5, 0.015],
];
const PACE = 13; // weeks until about two thirds of it are reached
export const SPREAD = [0.5, 1.5] as const;

export function roomFor(wattsPerKilo: number): number {
  if (wattsPerKilo <= ROOM[0]![0]) return ROOM[0]![1];
  const i = ROOM.findIndex(([w]) => w >= wattsPerKilo);
  if (i < 0) return ROOM.at(-1)![1];
  const [a, pa] = ROOM[i - 1]!;
  const [b, pb] = ROOM[i]!;
  return pa + ((pb - pa) * (wattsPerKilo - a)) / (b - a);
}

export const gainAfter = (weeks: number, wattsPerKilo: number) => roomFor(wattsPerKilo) * (1 - Math.exp(-Math.max(0, weeks) / PACE));

/** Weeks of regular training for an improvement: [if it goes well, if it goes slowly]. Null where it is more than that brings. */
export function weeksFor(gain: number, wattsPerKilo: number): [number, number | null] | null {
  const weeks = (k: number) => {
    const part = gain / (roomFor(wattsPerKilo) * k);
    return part < 0.95 ? Math.max(1, Math.round(-PACE * Math.log(1 - part))) : null;
  };
  const fast = weeks(SPREAD[1]);
  return fast === null ? null : [fast, weeks(SPREAD[0]) ?? null];
}

/** What would make the rider faster, and by how many seconds. */
export function levers(race: Race, r: Racer): { what: 'ftp' | 'bars' | 'tt' | 'run' | 'swim'; by: number; saves: number }[] {
  const now = predict(race, r).total;
  const saves = (x: Racer) => now - predict(race, x).total;
  const out: ReturnType<typeof levers> = [{ what: 'ftp', by: 10, saves: saves({ ...r, ftp: r.ftp + 10 }) }];
  if (r.position === 'road') out.push({ what: 'bars', by: 0, saves: saves({ ...r, position: 'bars' }) });
  if (r.position !== 'tt' && race.km >= 20) out.push({ what: 'tt', by: 0, saves: saves({ ...r, position: 'tt' }) });
  if (race.run && r.run10k) out.push({ what: 'run', by: 60, saves: saves({ ...r, run10k: r.run10k - 60 }) });
  if (race.swim && r.swim400) out.push({ what: 'swim', by: 20, saves: saves({ ...r, swim400: r.swim400 - 20 }) });
  return out.filter((l) => l.saves >= 5).sort((a, b) => b.saves - a.saves);
}

/** How fast power falls over the hours, judged by the longest ride and the hours a week lately. */
export function fadeFrom(longestMinutes: number, hoursPerWeek: number): number {
  const part = (x: number, lo: number, hi: number) => Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  const k = 0.6 * part(longestMinutes, 45, 240) + 0.4 * part(hoursPerWeek, 2, 10);
  return FADE.worst + (FADE.best - FADE.worst) * k;
}

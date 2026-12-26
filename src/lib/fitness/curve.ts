/**
 * How much power a rider can hold for how long, seen from FTP.
 *
 * FTP is not the power for an hour: hobby riders held it for 35 minutes, trained ones for 42 (Sitko and others, 2022).
 * Up to there the shares are typical for hobby riders. Beyond, power falls by the same factor with every doubling of
 * the time, and how fast it falls is a matter of endurance.
 */

/** Seconds, and the share of FTP that can be held for that long. */
const SHORT: readonly (readonly [seconds: number, share: number])[] = [
  [60, 1.75],
  [180, 1.3],
  [300, 1.19],
  [480, 1.12],
  [600, 1.095],
  [1200, 1 / 0.95],
  [1800, 1.02],
  [2400, 1],
];
/** How long FTP itself lasts. */
export const HOLD = 2400;

/** How fast power falls over the hours: between a rider used to long days and one who never rides for long. */
export const FADE = { best: 0.095, usual: 0.13, worst: 0.175 };

export function share(seconds: number, fade = FADE.usual): number {
  if (seconds >= HOLD) return (seconds / HOLD) ** -fade;
  const t = Math.max(SHORT[0]![0], seconds);
  const i = SHORT.findIndex(([s]) => s >= t);
  if (i <= 0) return SHORT[0]![1];
  const [a, pa] = SHORT[i - 1]!;
  const [b, pb] = SHORT[i]!;
  const k = Math.log(t / a) / Math.log(b / a);
  return pa * (pb / pa) ** k;
}

/** Watts that can be held for a time. */
export const sustained = (ftp: number, seconds: number, fade?: number) => ftp * share(seconds, fade);

/** The FTP that somebody must have who has held `watts` for `seconds`. */
export const ftpBehind = (watts: number, seconds: number, fade?: number) => watts / share(seconds, fade);

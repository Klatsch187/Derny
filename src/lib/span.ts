/** Lengths of time as short as they can be, in minutes. */

const two = (n: number) => String(n).padStart(2, '0');

/** 284 → "4:44" */
export const hm = (minutes: number) => {
  const m = Math.round(minutes);
  return `${Math.floor(m / 60)}:${two(m % 60)}`;
};

/** 45 → "45 min", 75 → "75 min", 110 → "1:50 h", 240 → "4 h" */
export function spell(minutes: number): string {
  const m = Math.round(minutes);
  return m < 100 ? `${m} min` : m % 60 ? `${hm(m)} h` : `${m / 60} h`;
}

/** 252 → "4:12", 3765 → "1:02:45" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** 4200 → "70 min" */
export const minutes = (seconds: number) => `${Math.round(seconds / 60)} min`;

/** 11520 → "3 h 12 min" */
export function hours(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

const parse = (key: string) => {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', o);
const DAY = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const DAY_LONG = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const WEEKDAY = fmt({ weekday: 'long' });
const DATE = fmt({ day: 'numeric', month: 'short' });
const TIME = fmt({ hour: '2-digit', minute: '2-digit' });

export const day = (t: number | string) => DAY.format(typeof t === 'string' ? parse(t) : t).replace(',', '');
export const longDay = (t: number | string) => DAY_LONG.format(typeof t === 'string' ? parse(t) : t);
export const weekday = (key: string) => WEEKDAY.format(parse(key));
export const date = (t: number | string) => DATE.format(typeof t === 'string' ? parse(t) : t);
export const time = (t: number) => TIME.format(t);
/** The year to write behind a day that is so far away that it could be mistaken for one much closer: " 2028" */
export const year = (key: string, now = Date.now()) => (Math.abs(parse(key).getTime() - now) > 300 * 86_400_000 ? ` ${key.slice(0, 4)}` : '');

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
export const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

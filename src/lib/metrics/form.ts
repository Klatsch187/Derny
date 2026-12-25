export interface FormDay {
  date: string; // YYYY-MM-DD
  load: number;
  fitness: number; // 42-day weighted average of daily load
  fatigue: number; // 7-day weighted average
  form: number; // yesterday's fitness minus yesterday's fatigue
}

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return dayKey(new Date(y, m - 1, d + n));
}

/** Daily fitness, fatigue and form from the first ride up to `until`. */
export function formCurve(loads: { date: string; load: number }[], until: string): FormDay[] {
  if (!loads.length) return [];
  const byDay = new Map<string, number>();
  for (const l of loads) byDay.set(l.date, (byDay.get(l.date) ?? 0) + l.load);
  let day = [...byDay.keys()].sort()[0]!;
  const out: FormDay[] = [];
  let fitness = 0;
  let fatigue = 0;
  while (day <= until) {
    const load = byDay.get(day) ?? 0;
    const form = fitness - fatigue;
    fitness += (load - fitness) / 42;
    fatigue += (load - fatigue) / 7;
    out.push({ date: day, load, fitness, fatigue, form });
    day = addDays(day, 1);
  }
  return out;
}

/** Monday of the week a day belongs to. */
export function weekStart(key: string): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  return dayKey(new Date(y, m - 1, d - ((date.getDay() + 6) % 7)));
}

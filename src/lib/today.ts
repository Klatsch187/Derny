import { signal } from '@preact/signals';
import { dayKey } from './metrics/form';

/** The current day. Whoever reads it is told when a new one begins, so an app left open overnight wakes up on the right page. */
const day = signal(dayKey(new Date()));

export function todayKey(): string {
  void day.value;
  return dayKey(new Date());
}

export function watchForTomorrow() {
  const look = () => void (day.value = dayKey(new Date()));
  setInterval(look, 20_000);
  document.addEventListener('visibilitychange', look);
}

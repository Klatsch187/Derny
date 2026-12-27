import { signal } from '@preact/signals';
import { dayKey } from './metrics/form';

/** The current day. Whoever reads it is told when a new one begins, so an app left open overnight wakes up on the right page. */
const day = signal(dayKey(new Date()));
/** The quarter of an hour, for what depends on how late it is. */
const quarter = signal(0);

export function todayKey(): string {
  void day.value;
  return dayKey(new Date());
}

export function rightNow(): Date {
  void quarter.value;
  return new Date();
}

export function watchForTomorrow() {
  const look = () => {
    const now = new Date();
    day.value = dayKey(now);
    quarter.value = Math.floor(now.getTime() / 900_000);
  };
  setInterval(look, 20_000);
  document.addEventListener('visibilitychange', look);
}

import { computed } from '@preact/signals';
import { recentTraining } from '../plan/live';
import { plan, profile, saveProfile, setRider } from '../store/state';
import type { RaceSetup } from '../store/types';
import { todayKey } from '../today';
import { FADE } from './curve';
import { fitness } from './now';
import { eventOn, roadOfEvent, type Event } from '../route/events';
import { slopesOf } from '../route/pace';
import { fadeFrom, RACES, type Race, type Racer } from './race';

/** Everything Derny knows about the rider that decides how a race would go. */

export interface Endurance {
  fade: number;
  /** Minutes of the longest ride and hours a week lately, if there is anything to go by. */
  longest?: number;
  hours?: number;
}

export const endurance = computed((): Endurance => {
  const now = recentTraining(todayKey());
  const input = plan.value?.input;
  // At the start of a plan, what the rider said about the time before still counts.
  const longest = Math.max(now?.longRide ?? 0, input?.longRide ?? 0);
  const hours = Math.max(now?.hours ?? 0, input?.hours ?? 0);
  return longest ? { fade: fadeFrom(longest, hours), longest, hours } : { fade: FADE.usual };
});

export const racer = computed((): Racer => {
  const { ftp, weight, race } = profile.value;
  const run10k = race?.run10k ?? plan.value?.input.run10k;
  const swim400 = race?.swim400 ?? plan.value?.input.swim400;
  return { ftp, kg: weight, fade: endurance.value.fade, position: race?.position ?? 'road', ...(run10k ? { run10k } : {}), ...(swim400 ? { swim400 } : {}) };
});

setRider(() => racer.value);

export const saveRace = (patch: Partial<RaceSetup>) => saveProfile({ race: { ...profile.value.race, ...patch } });

/** The race whose road Derny knows, if that is the one the rider means: they have picked it, or their plan leads there. */
export function eventFor(id: Race['id']): Event | null {
  const picked = profile.value.race?.roads?.[id];
  if (picked === null) return null;
  return eventOn(picked ?? (planned.value?.id === id ? plan.value?.input.course?.route : undefined)) ?? null;
}

/** A race on a road that Derny knows. */
export function raceOn(e: Event): Race {
  const road = roadOfEvent(e);
  return { ...RACES.find((x) => x.id === e.goal)!, km: Math.round(road.km * e.laps), climb: Math.round((road.up * e.laps) / 10) * 10, slopes: slopesOf(road, e.laps) };
}

/** A race on its real road, or on the rider's own course, where they have said how long and hilly it is. */
export function raceOf(id: Race['id']): Race {
  const event = eventFor(id);
  if (event) return raceOn(event);
  const r = RACES.find((x) => x.id === id)!;
  const own = profile.value.race?.courses?.[id];
  return { ...r, km: own?.km ?? r.km, climb: own?.climb ?? r.climb };
}

/** The race that the rider's plan leads to, with its day. */
export const planned = computed((): { id: Race['id']; date: string } | null => {
  const input = plan.value?.input;
  if (!input) return null;
  const id = input.goal === 'longride' ? 'ride' : RACES.find((r) => r.id === input.goal)?.id;
  return id ? { id, date: input.date } : null;
});

/** How sure the FTP in use is: as sure as the estimate, and less so if the two disagree. */
export const doubtNow = () => Math.max(0.03, Math.hypot(fitness.value.doubt, Math.log(fitness.value.ftp / profile.value.ftp)));

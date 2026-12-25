import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Ride, RideData } from '../ride/types';
import type { Workout } from '../workout/types';
import type { BodyEntry } from './types';

interface Schema extends DBSchema {
  workouts: { key: string; value: Workout };
  rides: { key: string; value: Ride };
  rideData: { key: string; value: RideData };
  body: { key: string; value: BodyEntry };
  kv: { key: string; value: unknown };
}

let opened: Promise<IDBPDatabase<Schema>> | null = null;

export const db = () =>
  (opened ??= openDB<Schema>('derny', 1, {
    upgrade(d) {
      d.createObjectStore('workouts', { keyPath: 'id' });
      d.createObjectStore('rides', { keyPath: 'id' });
      d.createObjectStore('rideData', { keyPath: 'id' });
      d.createObjectStore('body', { keyPath: 'date' });
      d.createObjectStore('kv');
    },
  }));

export const kvGet = async <T>(key: string) => (await (await db()).get('kv', key)) as T | undefined;
export const kvSet = async (key: string, value: unknown) => void (await (await db()).put('kv', value, key));
export const kvDelete = async (key: string) => (await db()).delete('kv', key);

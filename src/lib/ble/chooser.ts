import { type ReadonlySignal, signal } from '@preact/signals';

/** Browsers bring their own device picker. In the Android app Derny shows this one. */

export interface Found {
  id: string;
  name: string;
  /** Signal strength in dBm; closer to zero is nearer. Null for a device this phone is connected to already. */
  rssi: number | null;
}

export interface Chooser {
  what: 'trainer' | 'strap';
  found: ReadonlySignal<Found[]>;
  pick(id: string): void;
  cancel(): void;
}

export const chooser = signal<Chooser | null>(null);

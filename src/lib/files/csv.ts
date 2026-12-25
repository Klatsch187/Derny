import type { RideData } from '../ride/types';

export function encodeCsv({ streams }: RideData): string {
  const rows = ['second,target_w,power_w,cadence_rpm,heart_bpm'];
  for (let i = 0; i < streams.power.length; i++) {
    rows.push([i + 1, streams.target[i] ?? '', streams.power[i] ?? '', streams.cadence[i] ?? '', streams.heart[i] ?? ''].join(','));
  }
  return `${rows.join('\n')}\n`;
}

/** Power zones, as percent of FTP (upper bounds, inclusive). */
export const POWER_ZONES = [
  { n: 1, name: 'Recovery', upTo: 55 },
  { n: 2, name: 'Endurance', upTo: 75 },
  { n: 3, name: 'Tempo', upTo: 90 },
  { n: 4, name: 'Threshold', upTo: 105 },
  { n: 5, name: 'VO₂ max', upTo: 120 },
  { n: 6, name: 'Anaerobic', upTo: Infinity },
] as const;

/** Heart rate zones, as percent of maximum heart rate (upper bounds, inclusive). */
export const HEART_ZONES = [
  { n: 1, name: 'Very light', upTo: 60 },
  { n: 2, name: 'Light', upTo: 70 },
  { n: 3, name: 'Moderate', upTo: 80 },
  { n: 4, name: 'Hard', upTo: 90 },
  { n: 5, name: 'Maximum', upTo: Infinity },
] as const;

type Zones = readonly { n: number; name: string; upTo: number }[];

const zoneOf = (zones: Zones, percent: number) => {
  // Round first so 105.2% of FTP still counts as threshold, like the number on screen.
  const p = Math.round(percent);
  return zones.find((z) => p <= z.upTo)!.n;
};

export const powerZone = (watts: number, ftp: number) => zoneOf(POWER_ZONES, (watts / ftp) * 100);
export const heartZone = (bpm: number, maxHr: number) => zoneOf(HEART_ZONES, (bpm / maxHr) * 100);
export const zoneName = (n: number) => POWER_ZONES[n - 1]?.name ?? '';

/** The watt range of a power zone, for labels. */
export function powerZoneRange(n: number, ftp: number): [number, number | null] {
  const low = n === 1 ? 0 : Math.round((POWER_ZONES[n - 2]!.upTo / 100) * ftp) + 1;
  const top = POWER_ZONES[n - 1]!.upTo;
  return [low, Number.isFinite(top) ? Math.round((top / 100) * ftp) : null];
}

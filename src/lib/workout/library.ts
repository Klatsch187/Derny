import type { Workout } from './types';

type Entry = Pick<Workout, 'id' | 'name' | 'description' | 'text' | 'test'>;

const entries: Entry[] = [
  {
    id: 'easy-spin',
    name: 'Easy spin',
    description: 'Half an hour of light pedalling. Good the day after something hard.',
    text: `5m 40-50%
20m 52% @85-95 "Light on the pedals, breathe through your nose"
5m 50-40%`,
  },
  {
    id: 'endurance-45',
    name: 'Endurance 45',
    description: 'Steady aerobic riding you could hold a conversation through.',
    text: `8m 45-65%
30m 67% @88 "Relax your shoulders"
7m 62-45%`,
  },
  {
    id: 'endurance-75',
    name: 'Endurance 75',
    description: 'A longer aerobic ride with short cadence lifts to keep the legs awake.',
    text: `10m 45-65%
4x 10m 68% @85, 2m 68% @105 "Spin it up, same power"
17m 62-45%`,
  },
  {
    id: 'tempo-2x15',
    name: 'Tempo 2 x 15',
    description: 'Two blocks at a firm, steady effort. Comfortably uncomfortable.',
    text: `10m 45-72%
2x 15m 84% @88 "Settle into a rhythm", 5m 55%
5m 55-40%`,
  },
  {
    id: 'sweet-spot-3x10',
    name: 'Sweet spot 3 x 10',
    description: 'Just under threshold: a lot of training for the fatigue it costs.',
    text: `10m 45-75%
1m 95%, 1m 50%, 1m 95%, 2m 50%
3x 10m 90% @90 "Smooth circles", 4m 50%
4m 50-40%`,
  },
  {
    id: 'threshold-4x8',
    name: 'Threshold 4 x 8',
    description: 'Eight minutes on the red line, four times. The classic FTP builder.',
    text: `10m 45-75%
2x 1m 100%, 1m 50%
2m 50%
4x 8m 100% @92 "Hold the line", 4m 50%
6m 50-40%`,
  },
  {
    id: 'over-unders',
    name: 'Over-unders 3 x 9',
    description: 'Dips above threshold, then recovery just below it, so you learn to clear the burn while working.',
    text: `10m 45-75%
2m 90%, 2m 50%
3x (3x (2m 92% "Just under", 1m 108% "Over the line"), 5m 50%)
5m 50-40%`,
  },
  {
    id: 'vo2-5x3',
    name: 'VO2 max 5 x 3',
    description: 'Three-minute efforts that get your breathing to its limit.',
    text: `12m 45-75%
3x 30s 110%, 1m 50%
2m 50%
5x 3m 115% @98 "Fast legs, big breaths", 3m 50%
6m 50-40%`,
  },
  {
    id: 'thirty-thirty',
    name: '30/30s',
    description: 'Half a minute hard, half a minute easy, in three sets. More time at high effort than it feels like.',
    text: `12m 45-75%
3x (9x (30s 122% @100, 30s 50%), 4m 48%)
5m 48-40%`,
  },
  {
    id: 'race-tempo-3x12',
    name: 'Race pace 3 x 12',
    description: 'The effort of an Olympic-distance bike leg, finished with quick legs for the run.',
    text: `10m 45-72%
3x 12m 88% @90 "Hold your race position", 4m 55%
3m 75% @100 "Quick feet, think of the run"
5m 55-40%`,
  },
  {
    id: 'sprints',
    name: 'Sprints 8 x 15 s',
    description: 'Short all-out efforts on fresh legs, with plenty of rest between them.',
    text: `12m 45-70%
8x 15s 180% @110 "Go!", 2m45s 50%
6m 50-40%`,
  },
  {
    id: 'ftp-ramp',
    name: 'FTP ramp test',
    description: 'Gets 20 W harder every minute until you have to stop. Derny sets your FTP from your best minute.',
    test: 'ramp',
    text: `5m 90w "Easy to start"
${Array.from({ length: 21 }, (_, i) => `1m ${100 + i * 20}w`).join('\n')}`,
  },
  {
    id: 'ftp-20',
    name: 'FTP 20-minute test',
    description: 'Ride the 20 minutes as hard as you can hold. There is no power target, so set the resistance with the buttons. 95% of the average is your FTP.',
    test: '20min',
    text: `12m 45-75%
3x 1m 100% @100, 1m 50%
5m 50%
20m free "Hard but steady. Save something for the last five."
8m 50-40%`,
  },
];

export const LIBRARY: Workout[] = entries.map((e) => ({ ...e, builtin: true, createdAt: 0, updatedAt: 0 }));

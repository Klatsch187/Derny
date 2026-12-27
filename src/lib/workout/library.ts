import type { Workout } from './types';

type Entry = Pick<Workout, 'id' | 'name' | 'description' | 'text' | 'test'>;

const entries: Entry[] = [
  {
    id: 'easy-spin',
    name: 'Easy spin',
    description: 'Recovery',
    text: `5m 40-50%
20m 52% @85-95
5m 50-40%`,
  },
  {
    id: 'endurance-45',
    name: 'Endurance 45',
    description: 'Talking pace',
    text: `8m 45-65%
30m 67% @88
7m 62-45%`,
  },
  {
    id: 'endurance-75',
    name: 'Endurance 75',
    description: 'Talking pace, with fast legs',
    text: `10m 45-65%
4x 10m 68% @85, 2m 68% @105 "Fast legs"
17m 62-45%`,
  },
  {
    id: 'tempo-2x15',
    name: 'Tempo 2 x 15',
    description: 'Stamina',
    text: `10m 45-72%
2x 15m 84% @88, 5m 55%
5m 55-40%`,
  },
  {
    id: 'sweet-spot-3x10',
    name: 'Sweet spot 3 x 10',
    description: 'Stamina near threshold',
    text: `10m 45-75%
1m 95%, 1m 50%, 1m 95%, 2m 50%
3x 10m 90% @90, 4m 50%
4m 50-40%`,
  },
  {
    id: 'threshold-4x8',
    name: 'Threshold 4 x 8',
    description: 'Raises your FTP',
    text: `10m 45-75%
2x 1m 100%, 1m 50%
2m 50%
4x 8m 100% @92, 4m 50%
6m 50-40%`,
  },
  {
    id: 'over-unders',
    name: 'Over-unders 3 x 9',
    description: 'Recover under load',
    text: `10m 45-75%
2m 90%, 2m 50%
3x (3x (2m 92%, 1m 108%), 5m 50%)
5m 50-40%`,
  },
  {
    id: 'vo2-5x3',
    name: 'VO2 max 5 x 3',
    description: 'Raises your VO2 max',
    text: `12m 45-75%
3x 30s 110%, 1m 50%
2m 50%
5x 3m 115% @98, 3m 50%
6m 50-40%`,
  },
  {
    id: 'thirty-thirty',
    name: '30/30s',
    description: 'Raises your VO2 max',
    text: `12m 45-75%
3x (9x (30s 122% @100, 30s 50%), 4m 48%)
5m 48-40%`,
  },
  {
    id: 'race-tempo-3x12',
    name: 'Race pace 3 x 12',
    description: 'Olympic triathlon effort',
    text: `10m 45-72%
3x 12m 88% @90, 4m 55%
3m 75% @100 "Fast legs"
5m 55-40%`,
  },
  {
    id: 'sprints',
    name: 'Sprints 8 x 15 s',
    description: 'All out, long rests',
    text: `12m 45-70%
8x 15s 180% @110 "Sprint", 2m45s 50%
6m 50-40%`,
  },
  {
    id: 'ftp-ramp',
    name: 'FTP ramp test',
    description: '+20 W every minute, until you can’t go on.',
    test: 'ramp',
    text: `5m 90w
${Array.from({ length: 21 }, (_, i) => `1m ${100 + i * 20}w`).join('\n')}`,
  },
  {
    id: 'ftp-20',
    name: 'FTP 20-minute test',
    description: '20 min as hard as you can hold. Set the resistance with − and +. FTP = 95%.',
    test: '20min',
    text: `12m 45-75%
3x 1m 100% @100, 1m 50%
5m 50%
20m free "As hard as you can hold"
8m 50-40%`,
  },
];

export const LIBRARY: Workout[] = entries.map((e) => ({ ...e, builtin: true, createdAt: 0, updatedAt: 0 }));

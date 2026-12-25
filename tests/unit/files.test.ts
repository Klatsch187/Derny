// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { exportZwo, importErg, importFile, importZwo } from '../../src/lib/workout/files';
import { expand, parseProgram } from '../../src/lib/workout/parse';

const ZWO = `<workout_file>
  <author>A</author><name>Over &amp; under</name><description>Hard</description><sportType>bike</sportType>
  <workout>
    <Warmup Duration="600" PowerLow="0.40" PowerHigh="0.75" pace="0"><textevent timeoffset="10" message="Hello there"/></Warmup>
    <SteadyState Duration="300" Power="0.88000005" Cadence="90"/>
    <IntervalsT Repeat="4" OnDuration="60" OffDuration="120" OnPower="1.2" OffPower="0.5" Cadence="100" CadenceResting="80"/>
    <Ramp Duration="120" PowerLow="0.9" PowerHigh="0.6"/>
    <FreeRide Duration="180" FlatRoad="1"/>
    <Cooldown Duration="600" PowerLow="0.75" PowerHigh="0.25"/>
  </workout>
</workout_file>`;

describe('zwo', () => {
  it('imports every element', () => {
    const w = importZwo(ZWO);
    expect(w.name).toBe('Over & under');
    expect(w.description).toBe('Hard');
    expect(w.text.split('\n')).toEqual([
      '10m 40-75% "Hello there"',
      '5m 88% @90',
      '4x 1m 120% @100, 2m 50% @80',
      '2m 90-60%',
      '3m free',
      '10m 75-25%',
    ]);
  });

  it('survives a round trip', () => {
    const w = importZwo(ZWO);
    const again = importZwo(exportZwo(w.name, w.description, w.text, 200));
    const times = (t: string) => expand(parseProgram(t)).map((s) => [s.duration, s.load]);
    expect(times(again.text)).toEqual(times(w.text));
    expect(again.name).toBe('Over & under');
  });

  it('rejects files without a workout', () => {
    expect(() => importZwo('<a/>')).toThrow('no workout');
  });
});

describe('erg and mrc', () => {
  const course = (unit: string, rows: string) =>
    `[COURSE HEADER]\nVERSION = 2\nDESCRIPTION = Test\nFILE NAME = Hills.erg\nMINUTES ${unit}\n[END COURSE HEADER]\n[COURSE DATA]\n${rows}\n[END COURSE DATA]\n`;

  it('imports watts and folds repeats', () => {
    const rows = ['0.00 100', '5.00 100', ...[0, 1, 2].flatMap((i) => [`${5 + i * 3}.00 250`, `${6 + i * 3}.00 250`, `${6 + i * 3}.00 120`, `${8 + i * 3}.00 120`])];
    const w = importErg(course('WATTS', rows.join('\n')));
    expect(w.name).toBe('Hills');
    expect(w.text).toBe('5m 100w\n3x 1m 250w, 2m 120w');
  });

  it('imports percent and ramps', () => {
    const w = importErg(course('PERCENT', '0\t50\n10\t75\n10\t100\n12.5\t100'), 'x.mrc');
    expect(w.text).toBe('10m 50-75%\n2m30s 100%');
  });

  it('picks the format from the name or content', () => {
    expect(importFile('a.zwo', ZWO).name).toBe('Over & under');
    expect(importFile('a.txt', '# My ride\n5m 50%').name).toBe('My ride');
    expect(() => importFile('a.txt', 'nonsense')).toThrow('Start with a duration');
  });
});

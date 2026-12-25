import { describe, expect, it } from 'vitest';
import { duplicateStep, enclosingRepeat, moveNode, removeNode, replaceNode } from '../../src/lib/workout/edit';
import { fold } from '../../src/lib/workout/fold';
import { durationText, programText } from '../../src/lib/workout/format';
import { expand, parseProgram, tryParse } from '../../src/lib/workout/parse';
import { keyZone, planStats, segmentName, targetWatts } from '../../src/lib/workout/plan';
import type { Step } from '../../src/lib/workout/types';

const seg = (text: string) => expand(parseProgram(text));

describe('workout language', () => {
  it('still reads everything the first version of the app could', () => {
    const s = seg('# c\n10m 45-70%\n5x 3m 105%, 2m 55%\n1m30s 200w\n3:00 free');
    expect(s).toHaveLength(13);
    expect(s.at(-1)!.end).toBe(600 + 5 * 300 + 90 + 180);
    expect(s[0]!.load).toEqual({ unit: 'ftp', from: 45, to: 70 });
    expect(s[1]).toMatchObject({ rep: 1, reps: 5, duration: 180, line: 3 });
    expect(s[11]!.load).toEqual({ unit: 'watt', from: 200, to: 200 });
    expect(s[12]!.load).toEqual({ unit: 'free' });
  });

  it.each([
    ['90s', 90],
    ['3m', 180],
    ['1m30s', 90],
    ['1 h 30 min', 5400],
    ['1h30', 5400],
    ['2.5m', 150],
    ['3:00', 180],
    ['1:10:00', 4200],
    ['45 sec', 45],
    ['10min', 600],
  ])('reads the duration %s', (text, seconds) => {
    expect(seg(`${text} 80%`)[0]!.duration).toBe(seconds);
  });

  it.each([
    ['85%', { unit: 'ftp', from: 85, to: 85 }],
    ['50-75%', { unit: 'ftp', from: 50, to: 75 }],
    ['50% - 75%', { unit: 'ftp', from: 50, to: 75 }],
    ['75 to 50%', { unit: 'ftp', from: 75, to: 50 }],
    ['200w', { unit: 'watt', from: 200, to: 200 }],
    ['100-200 watts', { unit: 'watt', from: 100, to: 200 }],
    ['z2', { unit: 'ftp', from: 65, to: 65 }],
    ['free', { unit: 'free' }],
  ])('reads the power %s', (text, load) => {
    expect(seg(`5m ${text}`)[0]!.load).toEqual(load);
  });

  it('reads cadence and messages in any order', () => {
    const [a, b] = seg('5m 90% @85-95 "Stay seated"\n5m 60% "Easy, legs" 90rpm');
    expect(a).toMatchObject({ cadence: { from: 85, to: 95 }, note: 'Stay seated' });
    expect(b).toMatchObject({ cadence: { from: 90, to: 90 }, note: 'Easy, legs' });
  });

  it('nests sets of repeats', () => {
    const s = seg('3x (8x (30s 120%, 30s 50%), 4m 50%)');
    expect(s).toHaveLength(3 * 17);
    expect(s[0]).toMatchObject({ rep: 1, reps: 8, set: 1, sets: 3 });
    expect(s[17]).toMatchObject({ rep: 1, reps: 8, set: 2, sets: 3 });
    expect(s[16]).toMatchObject({ rep: 1, reps: 3, duration: 240 });
    expect(s.at(-1)!.end).toBe(3 * (8 * 60 + 240));
  });

  it('treats a bracketed repeat as one item, and a bare one as the rest of the line', () => {
    expect(seg('2x (1m 100%, 1m 50%), 5m 60%')).toHaveLength(5);
    expect(seg('5m 60%, 2x 1m 100%, 1m 50%')).toHaveLength(5);
  });

  it.each([
    ['10m abc', 1, 'I can\'t read the power “abc”'],
    ['10m 80%\nhello', 2, 'Start with a duration'],
    ['5x (3m 90%, 1m 50%', 1, 'closing bracket'],
    ['10m', 1, 'no power'],
    ['10m 900%', 1, '900% is more than'],
    ['0s 50%', 1, 'longer than zero'],
    ['3m 90% 2m 50%', 1, 'Separate steps with a comma'],
    ['500x 1m 90%', 1, 'Repeat between'],
  ])('explains what is wrong with %j', (text, line, message) => {
    const { error } = tryParse(text);
    expect(error?.line).toBe(line);
    expect(error?.message).toContain(message);
  });

  it('keeps hashes inside messages', () => {
    const s = seg('5m 90% "Set #2"  # note to self');
    expect(s[0]!.note).toBe('Set #2');
  });

  it('writes programs back so that they read the same', () => {
    const text = [
      '# Warm up',
      '10m 45-70%',
      '5x 3m 105% @95 "Smooth", 2m 55%',
      '3x (8x (30s 120%, 30s 50%), 4m 50%)',
      '2x (1m 100%, 1m 50%), 5m 60%',
      '',
      '1h5m 180w  # long one',
      '45s free',
    ].join('\n');
    const once = programText(parseProgram(text));
    expect(once).toBe(text);
    expect(expand(parseProgram(once))).toEqual(expand(parseProgram(text)));
  });

  it('formats durations', () => {
    expect([90, 3600, 4500, 45, 0].map(durationText)).toEqual(['1m30s', '1h', '1h15m', '45s', '0s']);
  });
});

describe('editing', () => {
  const p = parseProgram('10m 50%\n5x 3m 105%, 2m 55%\n5m 40%');
  const segments = expand(p);

  it('changes one step inside a repeat', () => {
    const work = segments[1]!.step;
    const next: Step = { ...work, duration: 240 };
    expect(programText(replaceNode(p, work, next))).toBe('10m 50%\n5x 4m 105%, 2m 55%\n5m 40%');
  });

  it('removes steps and drops emptied lines', () => {
    expect(programText(removeNode(p, segments[0]!.step))).toBe('5x 3m 105%, 2m 55%\n5m 40%');
    expect(programText(removeNode(p, segments[2]!.step))).toBe('10m 50%\n5x 3m 105%\n5m 40%');
  });

  it('duplicates and moves', () => {
    expect(programText(duplicateStep(p, segments[0]!.step))).toBe('10m 50%, 10m 50%\n5x 3m 105%, 2m 55%\n5m 40%');
    expect(programText(moveNode(p, segments[1]!.step, 1))).toBe('10m 50%\n5x 2m 55%, 3m 105%\n5m 40%');
    expect(programText(moveNode(p, segments[0]!.step, 1))).toBe('5x 3m 105%, 2m 55%\n10m 50%\n5m 40%');
    expect(moveNode(p, segments[0]!.step, -1)).toBe(p);
  });

  it('finds the repeat around a step', () => {
    expect(enclosingRepeat(p, segments[1]!.step)?.count).toBe(5);
    expect(enclosingRepeat(p, segments[0]!.step)).toBeNull();
  });

  it('folds repeated steps', () => {
    const nodes = fold(segments.map((s) => s.step));
    expect(nodes).toHaveLength(3);
    expect(nodes[1]).toMatchObject({ kind: 'repeat', count: 5 });
  });
});

describe('plan', () => {
  it('computes targets along a ramp', () => {
    const [s] = seg('10m 50-100%');
    expect(targetWatts(s!.load, 0, 200)).toBe(100);
    expect(targetWatts(s!.load, 0.5, 200)).toBe(150);
    expect(targetWatts(s!.load, 1, 200)).toBe(200);
  });

  it('gives an hour at threshold a load of 100', () => {
    const s = planStats(seg('1h 100%'), 250);
    expect(s.load).toBeCloseTo(100, 5);
    expect(s.intensity).toBeCloseTo(1, 5);
    expect(s.kj).toBeCloseTo(900, 5);
  });

  it('names steps', () => {
    const s = seg('10m 45-70%\n3m 105%\n2m 112%\n5m free\n5m 60-40%');
    expect(s.map((x) => segmentName(x, s, 200))).toEqual(['Warm-up', 'Threshold', 'VO₂ max', 'Free ride', 'Cool-down']);
  });

  it('finds what a workout is about', () => {
    const zone = (t: string) => planStats(seg(t), 200).zone;
    expect(zone('45m 65%')).toBe(2);
    expect(zone('10m 45-70%\n5x 3m 115%, 3m 50%\n5m 50%')).toBe(5);
    expect(zone('10m 50%\n3x 10m 92%, 5m 55%\n5m 50%')).toBe(4);
    expect(zone('30m 48%')).toBe(1);
    expect(keyZone([0, 0, 0, 0, 0, 0])).toBe(1);
  });
});

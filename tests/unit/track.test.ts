import { describe, expect, it } from 'vitest';
import { bandPath, height, linePath, makeTrack } from '../../src/ui/track';

describe.each([
  ['landscape', 600, 300],
  ['portrait', 300, 600],
])('%s track', (_, w, h) => {
  const t = makeTrack(w, h, 40);

  it('starts and ends at the bottom centre, running anticlockwise', () => {
    expect(t.point(0, 0)[0]).toBeCloseTo(w / 2);
    expect(t.point(0, 0)[1]).toBeCloseTo(h - 40);
    expect(t.point(1, 0)[0]).toBeCloseTo(w / 2);
    expect(t.point(0.02, 0)[0]).toBeGreaterThan(w / 2);
    expect(t.point(0.25, 0)[0]).toBeGreaterThan(w * 0.8);
    expect(t.point(0.5, 0)).toEqual([expect.closeTo(w / 2), expect.closeTo(40)]);
    expect(t.point(0.75, 0)[0]).toBeLessThan(w * 0.2);
  });

  it('moves at an even pace without gaps', () => {
    const n = 2000;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = t.point(i / n, 0);
      const [bx, by] = t.point((i + 1) / n, 0);
      expect(Math.hypot(bx - ax, by - ay)).toBeCloseTo(t.length / n, 1);
    }
  });

  it('puts higher power further out, inside the frame', () => {
    for (let i = 0; i <= 40; i++) {
      const [x, y] = t.point(i / 40, 40);
      expect(x).toBeGreaterThanOrEqual(-0.01);
      expect(x).toBeLessThanOrEqual(w + 0.01);
      expect(y).toBeGreaterThanOrEqual(-0.01);
      expect(y).toBeLessThanOrEqual(h + 0.01);
      const inner = t.point(i / 40, 0);
      expect(Math.hypot(x - inner[0], y - inner[1])).toBeCloseTo(40);
    }
  });

  it('draws closed bands', () => {
    const d = bandPath(t, 0.1, 0.4, () => 20);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(d).not.toContain('NaN');
  });
});

it('caps the height at the outer edge', () => {
  expect(height(80, 40)).toBe(20);
  expect(height(400, 40)).toBe(40);
});

it('starts a line anew where a part was skipped', () => {
  const t = makeTrack(600, 300, 40);
  const line = [0, 0.01, 0.02, 0.4, 0.41].map((u) => ({ u, out: 5 }));
  expect(linePath(t, line).match(/[ML]/g)!.join('')).toBe('MLLLL');
  expect(linePath(t, line, 0.02).match(/[ML]/g)!.join('')).toBe('MLLML');
  expect(linePath(t, [])).toBe('');
});

import { describe, expect, it } from 'vitest';
import { hm, spell } from '../../src/lib/span';
import { clock, day, hours, year } from '../../src/ui/format';

describe('Numbers and days in words', () => {
  it('writes times the short way', () => {
    expect(clock(252)).toBe('4:12');
    expect(clock(3765)).toBe('1:02:45');
    expect(hours(45 * 60)).toBe('45 min');
    expect(hours(75 * 60)).toBe('75 min');
    expect(hours(11520)).toBe('3:12 h');
    expect(hours(7200)).toBe('2 h');
    expect(spell(99.6)).toBe('1:40 h');
    expect(hm(55)).toBe('0:55');
    expect(hm(284.4)).toBe('4:44');
  });

  it('adds the year only where a day could be mistaken for a closer one', () => {
    const now = new Date(2026, 11, 26).getTime();
    expect(day('2027-01-30') + year('2027-01-30', now)).toBe('Sat 30 Jan');
    expect(day('2028-01-30') + year('2028-01-30', now)).toBe('Sun 30 Jan 2028');
  });
});

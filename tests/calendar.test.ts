import { describe, expect, it } from 'vitest';
import { addDays, monthGrid, shiftMonth } from '../src/domain/calendar';

describe('calendar', () => {
  it('lays out a month under the right weekdays', () => {
    const dec = monthGrid(2026, 11); // 1 Dec 2026 is a Tuesday
    expect(dec[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(dec.flat().filter(Boolean)).toHaveLength(31);
    expect(dec.every((w) => w.length === 7)).toBe(true);
  });
  it('knows leap years', () => {
    expect(monthGrid(2028, 1).flat().filter(Boolean)).toHaveLength(29);
    expect(monthGrid(2027, 1).flat().filter(Boolean)).toHaveLength(28);
  });
  it('moves across years', () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });
});

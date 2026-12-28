import { describe, expect, it } from 'vitest';
import { fpsSummary } from '../../../../../src/app/measure/routes/places.dev';

describe('benchmark result metrics (fps)', () => {
  it('computes median and worst hundredth pictures a second', () => {
    const frames = [...Array<number>(99).fill(16), 50];
    expect(fpsSummary(frames)).toEqual({ median: 62.5, worstHundredth: 20 });
    const twoHundred = [...Array<number>(198).fill(10), 40, 60];
    expect(fpsSummary(twoHundred)).toEqual({ median: 100, worstHundredth: 20 });
    expect(fpsSummary([])).toEqual({ median: null, worstHundredth: null });
  });
});

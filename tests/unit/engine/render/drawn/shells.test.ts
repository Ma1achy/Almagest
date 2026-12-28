import { expect, it } from 'vitest';
import {
  detectRungsCpu as sharedDetect,
  limbAlphas as sharedLimb,
  radialHalfPeriod as sharedPeriod,
  shellCurves as sharedCurves,
  shellRungs as sharedRungs,
} from '../../../../../src/engine/render/drawn/shells';
import {
  detectRungsCpu as simDetect,
  limbAlphas as simLimb,
  radialHalfPeriod as simPeriod,
  shellCurves as simCurves,
  shellRungs as simRungs,
} from '../../../../../src/engine/render/drawn/sheets/shells/sim';
import {
  detectRungsCpu as lineDetect,
  limbAlphas as lineLimb,
  radialHalfPeriod as linePeriod,
  shellCurves as lineCurves,
  shellRungs as lineRungs,
} from '../../../../../src/engine/render/drawn/lines/galaxy/shells';

it('shares one tidal shell rung solver and cache between sheets and lines', () => {
  expect(simRungs).toBe(sharedRungs);
  expect(lineRungs).toBe(sharedRungs);
  expect(simPeriod).toBe(sharedPeriod);
  expect(linePeriod).toBe(sharedPeriod);
  expect(simLimb).toBe(sharedLimb);
  expect(lineLimb).toBe(sharedLimb);
  expect(simCurves).toBe(sharedCurves);
  expect(lineCurves).toBe(sharedCurves);
  expect(simDetect).toBe(sharedDetect);
  expect(lineDetect).toBe(sharedDetect);

  const params = { seed: 7, shellTime: 18, shellStars: 200, shellAxis: 30, auto: 1 };
  expect(simRungs(params)).toBe(lineRungs(params));
  expect(sharedPeriod(2.5)).toBeGreaterThan(0);
});

import { ShellParticles } from '../../../../../src/engine/render/drawn/shell-particles';
import { CpuShells as SheetShells } from '../../../../../src/engine/render/drawn/sheets/shells/kernel';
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
  CpuShells as LineShells,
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

it('uses one particle integrator and keeps identical position and velocity words for sheets and lines', () => {
  for (const auto of [0, 1]) {
    const params = { seed: 7, shellTime: 18, shellStars: 200, shellAxis: 30, auto };
    const lines = new LineShells(params);
    const sheets = new SheetShells(params);
    for (const shells of [lines, sheets]) {
      expect(shells.init).toBe(ShellParticles.prototype.init);
      expect(shells.integrate).toBe(ShellParticles.prototype.integrate);
      shells.run();
    }
    expect(Buffer.from(lines.xs.buffer)).toEqual(Buffer.from(sheets.xs.buffer));
    expect(Buffer.from(lines.vs.buffer)).toEqual(Buffer.from(sheets.vs.buffer));
  }
});

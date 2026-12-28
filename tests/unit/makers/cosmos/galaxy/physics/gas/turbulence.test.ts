import { expect, it } from 'vitest';
import { columnMips, columnSigma, logVariance, turbulentCube } from '../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/turbulence';

it('has a reproducible Gaussian log field and unit mean projected column', () => {
  const field = turbulentCube();
  expect(Buffer.from(field).equals(Buffer.from(turbulentCube()))).toBe(true);
  for (const mach of [1, 5, 20, 50]) {
    const sigma = columnSigma(mach);
    expect(sigma ** 2).toBeCloseTo(.11 * logVariance(mach), 10);
    const mean = field.reduce((s, v) => s + Math.exp((v / 255 - .5) * 10 * sigma - sigma ** 2 / 2), 0) / field.length;
    expect(Math.abs(mean - 1)).toBeLessThan(.02);
  }
});

it('integrates all four column channels to unity at unresolved scale', () => {
  const mips = columnMips();
  expect(mips.map(m => m.n)).toEqual([64,32,16,8,4,2,1]);
  expect(Array.from(mips.at(-1)!.data)).toEqual(Array(4).fill(0x3c00));
});

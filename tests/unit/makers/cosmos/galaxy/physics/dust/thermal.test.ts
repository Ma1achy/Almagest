import { expect, it } from 'vitest';
import { solarLuminosityErgS } from '../../../../../../../src/core/physics/constants';
import { PC, T_CMB, integrateLog, nuOfUm, planck } from '../../../../../../../src/core/physics/light/spectrum/domain';
import { dustOptics } from '../../../../../../../src/core/physics/light/spectrum/opacity';
import { KAPPA_D } from '../../../../../../../src/makers/cosmos/galaxy/physics/gas/light/metallicity';
import { dustHeating } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/heating';
import { generateGalaxySplats } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/emission';
import { PRESETS } from '../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';

it('closes the stellar heating budget with the dust mass and Planck spectrum of each annulus', () => {
  const made = generateGalaxySplats({ ...PRESETS.spiral, nStellar: 2400, smallNebulae: false });
  const ctx = made.structureCtx, gas = ctx.gas!;
  const { absorbed, emittedIr, thermal } = dustHeating(ctx, gas);
  expect(absorbed).toBeGreaterThan(0);
  expect(thermal.some(row => row.temperatureK > T_CMB)).toBe(true);
  expect(thermal.reduce((sum, row) => sum + row.dustMassMsun, 0) / gas.tables.dustMass).toBeCloseTo(1, 9);
  const emitted = thermal.reduce((sum, row) => {
    const spectrum = integrateLog(frequencyHz => {
      const { k, albedo } = dustOptics(frequencyHz);
      return k * (1 - albedo) * (planck(frequencyHz, row.temperatureK) - planck(frequencyHz, T_CMB));
    }, nuOfUm(1e6), nuOfUm(.1), 1600);
    return sum + 4 * Math.PI * KAPPA_D * row.dustMassMsun * PC ** 2 * spectrum / (1e6 * solarLuminosityErgS);
  }, 0);
  expect(made.emittedIr1e6Lsun).toBe(emittedIr);
  expect(emittedIr / absorbed).toBeCloseTo(1, 6);
  expect(Math.abs(emitted / emittedIr - 1)).toBeLessThan(.0005);
  let remainingMsun = .01 * gas.tables.dustMass, hottestIr1e6Lsun = 0;
  const hottest = thermal.filter(row => row.dustMassMsun > 0).sort((a, b) => b.temperatureK - a.temperatureK);
  for (const row of hottest) {
    const massMsun = Math.min(remainingMsun, row.dustMassMsun);
    hottestIr1e6Lsun += row.ir1e6Lsun * massMsun / row.dustMassMsun;
    remainingMsun -= massMsun;
    if (remainingMsun === 0) break;
  }
  expect(hottestIr1e6Lsun / emittedIr).toBeLessThan(.09);
});

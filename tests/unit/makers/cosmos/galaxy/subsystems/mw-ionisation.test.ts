import { expect, it } from 'vitest';
import { MILKY_WAY } from '../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { DIG_FRACTION } from '../../../../../../src/makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { absorbedRate } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/light/ionisation';
import { reynoldsLayer } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/reynolds';
import { findScenario } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { emitHiiNebulaeSubsystem } from '../../../../../../src/makers/cosmos/galaxy/subsystems/hii-nebulae';
import { SplatBufferWriter, type EmitPrimitiveArgs } from '../../../../../../src/makers/cosmos/galaxy/subsystems/writer';

const params = findScenario('milky_way')!.params;

it('recovers the WHAM vertical emission measure at the solar circle', () => {
  const gas = buildGalaxyStructureContext(params).gas!;
  const k = gas.kpcPerUnit, pc = 3.085677581e18;
  const perKpc2 = reynoldsLayer(gas).filter(r => r.diffuse).reduce((sum, r) => {
    const d = Math.hypot(k*r.x - MILKY_WAY.r0Kpc, k*r.y);
    const s = k * r.sigma;
    return sum + r.share * Math.exp(-.5 * (d / s) ** 2) / (2 * Math.PI * s * s);
  }, 0);
  const em = perKpc2 * absorbedRate(gas, 1) / (2 * 2.59e-13 * pc * (1000 * pc) ** 2);
  // Hill et al. 2008 diffuse sample, log EM sin |b| = .146 ± .190 dex.
  expect(Math.abs(Math.log10(em) - .146)).toBeLessThan(.190);
});

it('partitions the same OB photons and light between local, diffuse and compact gas', () => {
  const ctx = buildGalaxyStructureContext(params), gas = ctx.gas!;
  for (const count of [592, 798]) {
    const writer = new SplatBufferWriter(count);
    const packets: EmitPrimitiveArgs[] = [];
    writer.emit = s => packets.push(s);
    emitHiiNebulaeSubsystem(writer, ctx, count, 200, 1);
    expect(packets.length).toBeLessThanOrEqual(count);
    expect(packets.every(p => p.lum1e6Lsun >= 0 && p.dustOrNeb >= 0 && p.dustOrNeb <= 1)).toBe(true);
    expect(packets.reduce((sum, p) => sum + p.lum1e6Lsun, 0)).toBeCloseTo(200, 8);
    expect(gas.ionised!.photons / absorbedRate(gas, 1)).toBeCloseTo(1, 10);
    expect(gas.ionised!.diffuse / gas.ionised!.photons).toBeCloseTo(DIG_FRACTION, 10);
    const nearby = packets.filter(p =>
      Math.hypot(p.x * gas.kpcPerUnit - MILKY_WAY.r0Kpc, p.y * gas.kpcPerUnit) < 1);
    if (count === 798) {
      expect(nearby.length).toBeGreaterThanOrEqual(6);
      expect(nearby.every(p => p.dustOrNeb === 1)).toBe(true);
    }
  }
});

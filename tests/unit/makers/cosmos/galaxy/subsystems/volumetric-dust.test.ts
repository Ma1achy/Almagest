import { describe, expect, it, vi } from 'vitest';
import { PRESETS } from '../../../../engine/render/views/measured';
import { emitFractalDustSubsystem } from '../../../../../../src/makers/cosmos/galaxy/subsystems/dust/fractal';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { SplatBufferWriter } from '../../../../../../src/makers/cosmos/galaxy/subsystems/writer';

vi.mock('../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model')>(), USE_GAS_FIELD: false,
}));

describe('volumetric dust', () => {
  it.each([1600, 7200])(
    'keeps the cold layer inside the target height range at pool size %i',
    (count) => {
      const p = {
        ...PRESETS.spiral,
        seed: 628,
        bar: 0,
        knots: 0,
        armStrength: 0,
        warpStrength: 0,
        thick: 0.1,
        dust: 0.6,
      };
      const writer = new SplatBufferWriter(count);
      let mass = 0;
      let moment = 0;
      writer.emit = ({ x, y, z, sx, sy, sz, tauV0 }) => {
        const r = Math.hypot(x, y);
        if (r > 0.35) {
          const dz = z - 0.012 * Math.sin(3 * Math.atan2(y, x) + r * 2.5);
          const m = (tauV0 * sx * sy * sz) / Math.min(sx, sy, sz);
          mass += m;
          moment += m * (dz * dz + sz * sz);
        }
        return writer.count++;
      };
      emitFractalDustSubsystem(writer, buildGalaxyStructureContext(p), count, 20, true);
      const ratio = Math.sqrt(moment / mass) / (0.68 * p.thick);
      expect(ratio).toBeGreaterThan(1 / 3);
      expect(ratio).toBeLessThan(0.5);
    },
  );
  it.each([
    [128, 0.1, 0.16983820413017336],
    [1600, 0.6, 1.4774362665772787],
    [4600, 0.6, 1.4951829245354509],
    [7200, 0.6, 1.496842673081721],
  ] as const)('conserves the %i-cloud mass and absorbed luminosity', (count, dust, budget) => {
    const ctx = buildGalaxyStructureContext({ ...PRESETS.spiral, seed: 628, dust });
    const writer = new SplatBufferWriter(count);
    let mass = 0;
    let light = 0;
    writer.emit = ({ tauV0, sx, sy, sz, lum1e6Lsun }) => {
      mass += (tauV0 * sx * sy * sz) / Math.min(sx, sy, sz);
      light += lum1e6Lsun;
      return writer.count++;
    };
    emitFractalDustSubsystem(writer, ctx, count, 20);
    expect(mass).toBeCloseTo(budget, 7);
    expect(light).toBeCloseTo(20, 5);
  });
  it('replays identical packed records after reusing the scratch buffer', () => {
    function generate(seed: number) {
      const ctx = buildGalaxyStructureContext({ ...PRESETS.spiral, seed, dust: 0.6 });
      const writer = new SplatBufferWriter(512);
      emitFractalDustSubsystem(writer, ctx, 512, 20, true);
      expect(writer.count).toBe(512);
      return writer.words;
    }
    const first = generate(628);
    expect(generate(629)).not.toEqual(first);
    expect(generate(628)).toEqual(first);
  });
});

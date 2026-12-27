import { describe, expect, it } from 'vitest';
import { findScenario } from '../../../../engine/views/measured';
import { generateProceduralSplats } from '../../../../../../src/makers/galaxy/presets/procedural/index';
import { PRESETS } from '../../../../engine/views/measured';
import { evalYoungMidplaneZ } from '../../../../../../src/makers/galaxy/subsystems/galaxy-field';
import { verticalAt } from '../../../../../../src/makers/galaxy/physics/gas/flow/vertical';
import { buildGasMaps } from '../../../../../../src/makers/galaxy/physics/dust/gas/maps';
import { starLayers, starLayerFace, layerReach, youngHeight, LAYER_MAP } from '../../../../../../src/makers/galaxy/physics/stellar/layers';

const mw = generateProceduralSplats(findScenario('milky_way')!.params as never).structureCtx;
const spiral = generateProceduralSplats(PRESETS.spiral as never).structureCtx;

describe('stars under 1 Gyr stand in the gas they were born from', () => {
  it('has the molecular layer\'s height at every radius', () => {
    for (const ctx of [mw, spiral]) {
      const k = ctx.gas!.kpcPerUnit, h = youngHeight(ctx);
      for (const kpc of [2, 4, 8, 12, 16]) {
        const rms = h(kpc / k)[0] * Math.PI / Math.sqrt(12) * k * 1000;
        expect(Math.abs(rms / verticalAt(ctx.gas!.tables!.vertical, kpc).H2.rms - 1)).toBeLessThan(.02);
      }
      expect(h(16 / k)[0]).toBeGreaterThan(2 * h(6 / k)[0]);
    }
  });

  it('stands as high as measured near the Sun, by age', () => {
    const k = mw.gas!.kpcPerUnit, pc = (kpc: number) => youngHeight(mw)(kpc / k).map(h => h * k * 1000);
    expect(pc(8.2)[1]).toBeGreaterThan(80); expect(pc(8.2)[1]).toBeLessThan(120);   // A dwarfs: 100 pc (Bovy 2017)
    expect(pc(6)[0]! * .881).toBeGreaterThan(40); expect(pc(6)[0]! * .881).toBeLessThan(70);  // Cepheids: 51 pc
    // The gas moves at 4.5 km/s, stars of 100 Myr to 1 Gyr at 5.8, and a thin layer's height goes as its speed.
    expect(pc(8.2)[1]! / pc(8.2)[0]!).toBeCloseTo(1.32, 1);
  });

  it('shares the dust mid-plane of the gas maps', () => {
    for (const ctx of [mw, spiral]) {
      const m = buildGasMaps(ctx.gas!, undefined, 64, 64), k = ctx.gas!.kpcPerUnit, n = 64;
      let worst = 0;
      for (let i = 0; i < 400; i++) {
        const a = 5 + (i * 37) % 55, j = (i * 101) % n, r = m.rMin * Math.exp((a + .5) / n * m.lnSpan);
        if (r > 3.4) continue;
        // The maps' azimuth is counted from their rows' winding (params row w).
        const u = Math.min(62.999, Math.max(0, (a + .5) / n * 64 - .5)), q = Math.floor(u);
        const turn = m.params[16 + 8 * q + 3]! * (1 - u + q) + m.params[16 + 8 * (q + 1) + 3]! * (u - q);
        const phi = turn + (j + .5) / n * 2 * Math.PI;
        const z = starLayers(ctx, 1, () => [r * Math.cos(phi), r * Math.sin(phi)])[0]!;
        worst = Math.max(worst, Math.abs(z - m.aux[4 * (a * n + j)]!) * k * 1000);
      }
      expect(worst).toBeLessThan(3);   // pc
    }
  });

  it('keeps the planes within the bound the march tests, and the map within 3 pc of the rule', () => {
    const half = 4, map = starLayerFace(mw, half), reach = layerReach(mw, half * Math.SQRT2), k = mw.gas!.kpcPerUnit;
    const f = (h: number) => (h & 0x8000 ? -1 : 1) * ((h >> 10) & 31 ? 2 ** (((h >> 10) & 31) - 15) * (1 + (h & 1023) / 1024) : 2 ** -24 * (h & 1023));
    for (let o = 0; o < 4000; o++) {
      const i = (o * 7919) % LAYER_MAP ** 2, x = (i % LAYER_MAP + .5) * 2 * half / LAYER_MAP - half, y = (Math.floor(i / LAYER_MAP) + .5) * 2 * half / LAYER_MAP - half;
      const z = evalYoungMidplaneZ(mw, Math.hypot(x, y), Math.atan2(y, x), x, y);
      expect(Math.abs(z)).toBeLessThan(reach);
      expect(Math.abs(f(map[4 * i]!) - z) * k * 1000).toBeLessThan(3);
    }
  });
});

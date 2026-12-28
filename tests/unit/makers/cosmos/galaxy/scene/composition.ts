import { legacyCatalogueBytes } from '../../../../engine/render/volume/catalogue';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { findScenario } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { generateGalaxySplats } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/emission';
import { newMapSample, symEigen3 } from '../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { clampDeformation } from '../../../../../../src/makers/cosmos/galaxy/scene/tides/matrix';
import { buildGalaxyScene } from '../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { evaluateDynamicalMerger, GAS_DEPLETION_TIME_MYR } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/sim';
import { MERGER_TIME_UNIT_MYR } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/dynamics/collisions';
import { tierBudgets } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { SplatArchetype, SplatComponent } from '../../../../../../src/makers/cosmos/galaxy/types';
import { F, softplus } from './covariance';

export function checkComposition() {
  it('shares light across three independently seeded rigid placements', () => {
    const p = PRESETS.spiral;
    const placements = [-1, 0, 1].map(x => ({
      centre: [x, 0, 0] as [number, number, number], angleDeg: x * 90, scale: .4,
    }));
    const { galaxies } = buildGalaxyScene({ ...p, placements });
    expect(galaxies).toHaveLength(3);
    expect(new Set(galaxies.map(g => g.spec.params.seed)).size).toBe(3);
    const sum = galaxies.reduce((a, g) => a + g.spec.params.intrinsicLum1e6LsunR, 0);
    expect(sum).toBeCloseTo(p.intrinsicLum1e6LsunR);
    galaxies.forEach(({ map, spec }, i) => {
      const out = newMapSample();
      map!.map(0, 0, 0, false, out);
      expect(Array.from(out.x)).toEqual(placements[i]!.centre);
      expect(spec.params.placements).toBeUndefined();
    });
  });

  it('a single isolated galaxy is one spec with no map (the emitted buffer is used as is)', () => {
    for (const p of [PRESETS.spiral, PRESETS.barred, PRESETS.elliptical]) {
      const scene = buildGalaxyScene(p);
      expect(scene.galaxies).toHaveLength(1);
      expect(scene.galaxies[0]!.map).toBeNull();
      expect(scene.galaxies[0]!.spec.params).toBe(p);
      expect(scene.dynamics).toBeNull();
    }
  });

  it.each([
    ['spiral', '03d1970771f681c1e1061a410643d4e926fff79ae0582e36316ee4abb5cd76cf'],
    ['barred', '1329cd258b8b7a360e69c468f2e0d9f6cf67fd8e073aff2a5a220ff802c8c2fc'],
  ] as const)('preserves isolated %s splats byte for byte', (preset, hash) => {
    const { splats: records } = generateProceduralSplats({ ...PRESETS[preset], generator: 'measured', seed: 7319, nFgStars: 2 });
    const splats = legacyCatalogueBytes(records);
    const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
    for (let i = 3; i < words.length; i += 16) {
      const meta = words[i]!;
      if ((meta >>> 23) !== ((meta >>> 14) & 1)) throw Error('Unexpected family or frame');
      const level = (meta >>> 17) & 7;
      words[i] = (meta & 0x71ffff) | ((level & 3) << 18) | ((level >>> 2) << 23);
    }
    expect(createHash('sha256').update(splats).digest('hex')).toBe(hash);
  });

  it('repairs a rank-deficient shear despite round-off in the smallest eigenvalue', () => {
    const J = new Float64Array([10, 17, 0, 0, 0, 0, 0, 0, 1]);
    expect(clampDeformation(J, 1)).toBe(true);
    const covariance = new Float64Array(9);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        for (let k = 0; k < 3; k++) {
          covariance[3 * r + c] = covariance[3 * r + c]! + J[3 * r + k]! * J[3 * c + k]!;
        }
      }
    }
    const w = new Float64Array(3);
    symEigen3(covariance, new Float64Array(9), w);
    w.sort();
    expect(w[0]).toBeCloseTo(1, 10);
    expect(w[1]).toBeCloseTo(1, 10);
    expect(w[2]).toBeCloseTo(9, 10);
  });

  it.each([0, 4600])('shares one desktop dust pool in an equal-mass merger with nDustEmit=%i', (nDustEmit) => {
    const qualityTier = 'desktop_96k';
    const { nStellarMacro, nDustMacro } = tierBudgets(qualityTier);
    const { splats, count } = generateProceduralSplats({
      ...PRESETS.antennae_merger,
      qualityTier,
      nStellar: nStellarMacro,
      nDustEmit,
      dust: 0.92,
      mergerMassRatio: 1,
    });
    const words = new Uint32Array(splats.buffer);
    let dust = 0;
    for (let i = 0; i < count; i++) {
      if (((words[i * F + 3]! >>> 20) & 7) === SplatArchetype.FRACTAL_DUST) dust++;
    }
    expect(dust).toBe(nDustMacro);
  });

  it('keeps the tier dust floor for an isolated galaxy that starts with nDustEmit=0', () => {
    const qualityTier = 'desktop_96k';
    const { nStellarMacro, nDustMacro } = tierBudgets(qualityTier);
    const { splats, count } = generateProceduralSplats({
      ...PRESETS.spiral,
      qualityTier,
      nStellar: nStellarMacro,
      nDustEmit: 0,
      dust: 0.92,
    });
    const words = new Uint32Array(splats.buffer);
    let dust = 0;
    for (let i = 0; i < count; i++) {
      if (((words[i * F + 3]! >>> 20) & 7) === SplatArchetype.FRACTAL_DUST) dust++;
    }
    expect(dust).toBe(nDustMacro);
  });

  it('keeps foreground luminosities independent of the primary mass share', () => {
    const foreground = (mergerActive: boolean): number[] => {
      const { splats, count } = generateProceduralSplats({
        ...PRESETS.antennae_merger,
        mergerActive,
        mergerMassRatio: 1,
        nStellar: 600,
        nDustEmit: 0,
        nFgStars: 2,
      });
      const words = new Uint32Array(splats.buffer);
      const light: number[] = [];
      for (let i = 0; i < count; i++) {
        if (((words[i * F + 3]! >>> 8) & 0xf) === SplatComponent.FOREGROUND_STAR) light.push(splats[i * F + 12]!);
      }
      return light;
    };
    const isolated = foreground(false);
    expect(isolated).toHaveLength(2);
    expect(foreground(true)).toEqual(isolated);
  });

  it('integrates excess star formation over elapsed physical time', () => {
    const at = (mTime: number) => evaluateDynamicalMerger({ ...PRESETS.antennae_merger, mTime });
    let previous = at(0);
    let consumed = 0;
    for (let i = 1; i <= 120; i++) {
      const current = at(i / 5);
      const dt = (current.timeSincePericentre - previous.timeSincePericentre) * MERGER_TIME_UNIT_MYR;
      consumed += (0.5 * (previous.sfrEnhancement + current.sfrEnhancement) - 1) * dt;
      previous = current;
    }
    const reference = Math.exp(-consumed / GAS_DEPLETION_TIME_MYR);
    expect(reference).toBeLessThan(0.9);
    expect(Math.abs(previous.gasFraction - reference)).toBeLessThan(0.02);
  });

  it('a merger preset is two ordinary specs that split light and budget by mass', () => {
    const p = findScenario('antennae_merger').params;
    const scene = buildGalaxyScene(p);
    expect(scene.galaxies).toHaveLength(2);
    const [a, b] = scene.galaxies.map((g) => g.spec.params);
    expect(a!.mergerActive).toBe(false);
    expect(b!.mergerActive).toBe(false);
    expect(a!.seed).not.toBe(b!.seed);
    expect(a!.intrinsicLum1e6LsunR + b!.intrinsicLum1e6LsunR).toBeCloseTo(p.intrinsicLum1e6LsunR, 6);
    expect(Math.abs(a!.nStellar + b!.nStellar - p.nStellar)).toBeLessThanOrEqual(1);

    const lum = (g: { splats: Float32Array; count: number }): number => {
      let s = 0;
      for (let i = 0; i < g.count; i++) s += softplus(g.splats[i * F + 12]!);
      return s;
    };
    const merged = generateProceduralSplats(p);
    const overrides = { exactBudgetMode: Math.round(p.nStellar) <= 1800, starburstGain: scene.starburstGain };
    const parts = scene.galaxies.map(({ spec }) =>
      generateGalaxySplats(spec.params, undefined, { ...overrides, dustBudget: spec.params.nDustEmit }),
    );
    expect(merged.count).toBe(parts[0]!.count + parts[1]!.count);
    expect(Math.abs(lum(merged) - lum(parts[0]!) - lum(parts[1]!)) / lum(merged)).toBeLessThan(1e-6);
  });
}

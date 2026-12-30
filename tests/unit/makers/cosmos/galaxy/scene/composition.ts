import { galaxyLightPlan } from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/places';
import { expect, it } from 'vitest';
import { findScenario } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { makeGalaxyPopulation, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { populateGalaxy } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/population';
import { newMapSample } from '../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { buildGalaxyScene, sceneDustBudget } from '../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { evaluateDynamicalMerger, GAS_DEPLETION_TIME_MYR } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/sim';
import { MERGER_TIME_UNIT_MYR } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/dynamics/collisions';
import { tierBudgets } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { STELLAR_POINT_FLOATS as F, GalacticComponent } from '../../../../../../src/makers/cosmos/galaxy/types';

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

  it.each([0, 4600])('shares one desktop dust pool in an equal-mass merger with nDustEmit=%i', (nDustEmit) => {
    const qualityTier = 'desktop_96k';
    const { nStellarMacro, nDustMacro } = tierBudgets(qualityTier);
    const scene = buildGalaxyScene({
      ...PRESETS.antennae_merger,
      qualityTier,
      nStellar: nStellarMacro,
      nDustEmit,
      dust: 0.92,
      mergerMassRatio: 1,
    });
    const budgets = scene.galaxies.map(({ spec }) => spec.params.nDustEmit);
    expect(budgets).toHaveLength(2);
    expect(budgets[0]).toBe(budgets[1]);
    expect(budgets.reduce((sum, budget) => sum + budget, 0)).toBe(nDustMacro);
  });

  it('keeps the tier dust floor for an isolated galaxy that starts with nDustEmit=0', () => {
    const qualityTier = 'desktop_96k';
    const { nStellarMacro, nDustMacro } = tierBudgets(qualityTier);
    expect(sceneDustBudget({
      ...PRESETS.spiral,
      qualityTier,
      nStellar: nStellarMacro,
      nDustEmit: 0,
      dust: 0.92,
    }, false)).toBe(nDustMacro);
  });

  it('keeps foreground luminosities independent of the primary mass share', () => {
    const foreground = (mergerActive: boolean): number[] => {
      const { foreground } = makeGalaxyPopulation({
        ...PRESETS.antennae_merger,
        mergerActive,
        mergerMassRatio: 1,
        nStellar: 600,
        nDustEmit: 0,
        nFgStars: 2,
      });
      const points = foreground!, count = points.length / F;
      const words = new Uint32Array(points.buffer);
      const light: number[] = [];
      for (let i = 0; i < count; i++) {
        if (((words[i * F + 3]! >>> 8) & 0xf) === GalacticComponent.FOREGROUND_STAR) light.push(points[i * F + 12]!);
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

    const merged = makeGalaxyPopulation(p);
    const overrides = { exactBudgetMode: Math.round(p.nStellar) <= 1800, starburstGain: scene.starburstGain };
    const parts = scene.galaxies.map(({ spec }) =>
      populateGalaxy(spec.params, undefined, { ...overrides, dustBudget: spec.params.nDustEmit }),
    );
    expect(merged.galaxies).toHaveLength(parts.length);
    const placed = merged.galaxies!.reduce((sum, part) => sum + galaxyLightPlan(part.ctx).totalStellarLum1e6LsunR, 0);
    const individual = parts.reduce((sum, part) => sum + galaxyLightPlan(part.structureCtx).totalStellarLum1e6LsunR, 0);
    expect(Math.abs(placed - individual) / placed).toBeLessThan(1e-6);
    const resolved = parts.reduce((sum, part) => sum + part.resolvedStarLum1e6LsunR, 0);
    expect(merged.resolvedStarLum1e6LsunR).toBe(resolved);
  });
}

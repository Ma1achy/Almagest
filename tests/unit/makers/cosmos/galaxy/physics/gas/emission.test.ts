import { expect, it } from 'vitest';
import { PRESETS } from '../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { buildGalaxyStructureContext } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { carry } from '../../../../../../../src/makers/cosmos/galaxy/scene/carried';
import { RigidMap } from '../../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { VT_IDENTITY } from '../../../../../../../src/makers/cosmos/galaxy/scene/placement';

it.each([PRESETS.cartwheel_ring, PRESETS.polar_ring, PRESETS.jellyfish_rps])(
  'gives ring, polar ring and jellyfish the one gas model, on discs a map takes away ($seed)', p => {
    const scene = buildGalaxyScene(p), carried = scene.galaxies.filter(g => g.map?.kind === 'tidal');
    expect(carried).toHaveLength(1);
    for (const { spec } of scene.galaxies) {
      expect(spec.params.collisionalRing || spec.params.polarRing || spec.params.ramPressure).toBeFalsy();
    }
    const gas = buildGalaxyStructureContext(carried[0]!.spec.params).gas!;
    expect(gas.tables.profiles.masses.mHI).toBeGreaterThan(1e8);
    expect(gas.tables.dustMass).toBeGreaterThan(1e5);
    expect(scene.galaxies.reduce((t, g) => t + g.spec.params.intrinsicLum1e6LsunR, 0)).toBeCloseTo(p.intrinsicLum1e6LsunR, 6);
  });

import { galaxyScale } from '../../../../../../../src/makers/cosmos/galaxy/scene/units';
import { buildGalaxyScene } from '../../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';

it('shares the S0 grid with both generated and saved physical gas discs', () => {
  for (const p of [PRESETS.spiral, PRESETS.edge_on, PRESETS.barred]) {
    for (const params of [p, { ...p, kpcPerUnit: 6.125 }]) {
      const ctx = buildGalaxyStructureContext(params);
      expect(ctx.gas!.kpcPerUnit).toBeCloseTo(galaxyScale(params), 12);
    }
  }
});

it('carries the area of a uniform disc through the patch calculation', () => {
  const place = VT_IDENTITY, radius = 0.2;
  const map = new RigidMap(place.centre, Float64Array.from(place.rotation), place.scale);
  const field = carry({ map, place, radius, gas: () => 1, stars: () => 0 }, 64, 0);
  expect(field?.given).toBeCloseTo(Math.PI * radius * radius, 8);
  expect(field?.kept).toBeGreaterThan(0);
});

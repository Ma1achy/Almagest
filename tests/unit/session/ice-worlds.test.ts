import { expect, it } from 'vitest';
import { listOf, world } from '../../../src/makers/land/planet-sites/land/ground/relief';
import { samplePatch } from '../../../src/kinds/land/planet/land/ground/patch';
import { holdsSea, wet } from '../../../src/makers/land/planet-sites/wet';
import { isSmallBody } from '../../../src/makers/cosmos/small-bodies/population';
import { datedSurface, surfaceOf } from '../../../src/session/deep-field/dated-surface';
import { makeSystem } from '../../../src/universe/systems/make';

it('makes the ground of ice wherever the inside has ice on top and no open sea', () => {
  let bound = 0, drawn = 0, frozen = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const system = makeSystem({ seed, mass: 0.9, age: 4.5, metals: 0 });
    for (const body of system.bodies) {
      if (body.kind === 'star' || isSmallBody(body)) continue;
      const dated = datedSurface(system, body, 0n);
      if (!dated.ok || !dated.value.recipe?.planet || dated.value.inside.zones.at(-1)?.matter !== 'ice-ih') continue;
      const { land, planet } = dated.value.recipe, at = `${seed} ${body.id} ${body.make}`, sphere = surfaceOf(system, body, 0n);
      expect(wet(planet!), at + ': ice inside under an open sea').toBe(false);
      // source: planet-sites/living/crust.ts iceBound, a frozen ocean keeps its water, and its lands and sea floor lie under ice at sea level
      if (holdsSea(planet!)) { frozen++; expect(land.made, at).toBeUndefined(); expect(land.planet, at).toBe(planet); continue; }
      bound++;
      expect(land.made, at).toMatchObject({ grown: 'ice' });
      expect(sphere.land, at).toBe(land);
      expect(sphere.planet, at).toBeUndefined();
      if (body.make === 'ice' || drawn++ > 1) continue;
      const ground = world(land, sphere.radiusM), patch = samplePatch(ground, { face: 0, level: 0, i: 0, j: 0 }, 8);
      expect(patch.names, at).toEqual([...listOf(ground)]);
      expect(patch.heightM.every(Number.isFinite), at).toBe(true);
    }
  }
  expect(bound).toBeGreaterThan(20);
  expect(drawn).toBeGreaterThan(0);
  expect(frozen).toBeGreaterThan(0);
}, 300_000);

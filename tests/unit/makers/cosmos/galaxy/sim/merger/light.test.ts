import { expect, it } from 'vitest';
import { findScenario } from '../../../../../../../src/makers/cosmos/galaxy/presets/index';
import { generateGalaxySplats } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/emission';
import { buildGalaxyScene } from '../../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { generateProceduralSplats } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { composedStarCatalogue } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/catalogue';
import { galaxyLight } from '../../scene/light';

const scene = buildGalaxyScene({ ...findScenario('Merger: long tails').params, nStellar: 2400, nDustEmit: 480 });
const params = scene.galaxies[0]!.spec.params;
const budget = params.intrinsicLum1e6LsunR;

function light(dustBudget?: number) {
  const made = generateGalaxySplats(params, undefined, { exactBudgetMode: false, starburstGain: 1, dustBudget });
  return galaxyLight(made);
}

it('uses the same gas and ionising population with a placed dust budget', () => {
  const placed = light(params.nDustEmit);
  const alone = light();
  expect(alone.lines).toBeGreaterThan(0);
  expect(placed).toEqual(alone);
});

it('uses that equilibrium context in the placed resolved-star catalogue', () => {
  const { contexts } = composedStarCatalogue(scene, 0);
  expect(contexts).toHaveLength(scene.galaxies.length);
  for (const ctx of contexts) {
    expect(ctx.gas?.tables.mH2).toBeGreaterThan(0);
  }
});

it('gives a placed progenitor its budget of light', () => {
  const placed = light(params.nDustEmit);
  expect(placed.clusters).toBeGreaterThan(0);
  expect(Math.abs((placed.all - placed.lines) / budget - 1), JSON.stringify({ budget, ...placed })).toBeLessThan(2e-5);
});

it('adds the lines of a galaxy’s mapped regions when it is made alone', () => {
  const alone = light();
  expect(alone.lines).toBeGreaterThan(0);
  expect(alone.all).toBeGreaterThan(budget);
  expect(Math.abs(alone.all - budget - alone.lines) / budget).toBeLessThan(2e-5);
  expect(alone.all / budget - 1).toBeLessThan(.005);
});

it('draws a merger starburst’s brighter clusters from its stellar luminosity budget', () => {
  const params = { ...findScenario('antennae_merger').params, nStellar: 2800, nDustEmit: 600, mTime: 10 };
  expect(buildGalaxyScene(params).starburstGain).toBeGreaterThan(1);
  const { all, lines, clusters } = galaxyLight(generateProceduralSplats(params));
  expect(clusters).toBeGreaterThan(0);
  expect(Math.abs((all - lines) / params.intrinsicLum1e6LsunR - 1)).toBeLessThan(2e-5);
});

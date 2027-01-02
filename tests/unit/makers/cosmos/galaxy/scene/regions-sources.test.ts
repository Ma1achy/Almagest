import { expect, it, vi } from 'vitest';
import { sceneDust } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/birthplace';
import * as clouds from '../../../../../../src/makers/cosmos/galaxy/physics/gas/clouds';
import { PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { galaxySteps } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/population';
import { hiiClusters, hiiClustersSteps } from '../../../../../../src/makers/cosmos/galaxy/scene/regions/hii-clusters';
import { PLACES, starPlaces } from '../../../../../../src/makers/cosmos/galaxy/scene/regions/neighbours';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';

it('draws each birth once for both the cloud and its ionising sources', () => {
  const ctx = buildGalaxyStructureContext(PRESETS.spiral);
  const random = vi.spyOn(clouds, 'random');
  try {
    const census = hiiClusters(ctx.gas!, sceneDust(ctx), [{
      id: { candidateIndex: 0, generation: 0, modelSeed: ctx.params.seed, family: 'ob-root', sceneRevision: 'test' },
      positionHr: [.5, 0, 0], movedHr: [0, 0, 0], ageMyr: 4, birthMsun: 1e5, logZSolar: 0,
      luminosity1e6LsunR: 1, logAgeYr: Math.log10(4e6), macroIndex: 0,
    }]);
    expect(census.clusters.length).toBeGreaterThan(0);
    expect(random.mock.calls.filter(([, index, lane]) => index === 1e6 && lane === 0)).toHaveLength(1);
  } finally {
    random.mockRestore();
  }
});

it('prunes starPlaces to the exact top candidates and yields slices in hiiClustersSteps and galaxySteps', () => {
  const cloud = { at: [0.5, 0, 0] as const, pull: 12, reach: 60, mass: 1e5, radius: 25, column: 60, from: 40 };
  let fullCalls = 0, prunedCalls = 0;
  const field = (p: readonly [number, number, number]) => {
    const r = Math.hypot(p[0] - 0.5, p[1], p[2]);
    return 1 + 4 * Math.exp(-r * r * 1e4);
  };
  const all = starPlaces(cloud, 7, 1234, 1 / 4000, 4, (p) => { fullCalls++; return field(p); }, PLACES);
  const top = starPlaces(cloud, 7, 1234, 1 / 4000, 4, (p, _w, minNeeded = 0) => {
    if (minNeeded > 5.01) return 0;
    prunedCalls++;
    return field(p);
  }, 8);
  expect(top).toEqual(all.slice(0, 8));
  expect(fullCalls).toBe(PLACES);
  expect(prunedCalls).toBeLessThan(fullCalls / 10);

  const ctx = buildGalaxyStructureContext(PRESETS.spiral);
  const donor = [{
    id: { candidateIndex: 0, generation: 0, modelSeed: ctx.params.seed, family: 'ob-root' as const, sceneRevision: 'test' },
    positionHr: [0.5, 0, 0] as const, movedHr: [0, 0, 0] as const, ageMyr: 4, birthMsun: 1e5, logZSolar: 0,
    luminosity1e6LsunR: 1, logAgeYr: Math.log10(4e6), macroIndex: 0,
  }];
  const dust = sceneDust(ctx);
  const direct = hiiClusters(ctx.gas!, dust, donor);
  const steps = hiiClustersSteps(ctx.gas!, dust, donor);
  let yields = 0;
  let step = steps.next();
  while (!step.done) { yields++; step = steps.next(); }
  expect(yields).toBeGreaterThan(0);
  expect(step.value).toEqual(direct);

  const gen = galaxySteps({ ...PRESETS.spiral, smallNebulae: false, enableFractalDust: false, nDustEmit: 0 }, undefined, {}, undefined, true);
  let slices = 0;
  let gStep = gen.next();
  while (!gStep.done) { slices++; gStep = gen.next(null); }
  expect(slices).toBeGreaterThan(0);
  expect(gStep.value.foreground).toBeUndefined();
});

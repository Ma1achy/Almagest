import { expect, it } from 'vitest';
import { ALL_SCENARIOS } from '../../../../src/makers/galaxy/presets/index';
import { generateProceduralSplats } from '../../../../src/makers/galaxy/presets/procedural/index';
import { stellarPattern } from '../../../../src/makers/galaxy/subsystems/stars/stellar-pattern';
import { starLayerFace } from '../../../../src/makers/galaxy/physics/stellar/layers';
import { NearGroups } from '../../../../src/makers/galaxy/subsystems/near/groups';

// The frame works on contexts a worker sent: plain data, no methods. One throw there drops the graphics device.
it.each(['star_bright', 'artefact_trail', 'gz2_merger', 'layered_lensed_merger', 'deep_field', 'jellyfish_rps'])('draws %s from the worker\'s copy', (id) => {
  const scene = generateProceduralSplats(ALL_SCENARIOS.find(s => s.id === id)!.params);
  for (const ctx of [scene.structureCtx, ...(scene.galaxies ?? []).map(g => g.ctx)]) {
    const copy = structuredClone(ctx);
    expect(stellarPattern(copy, 4)).toEqual(stellarPattern(ctx, 4));
    expect(starLayerFace(copy, 4)).toEqual(starLayerFace(ctx, 4));
    new NearGroups(copy);
  }
}, 60000);

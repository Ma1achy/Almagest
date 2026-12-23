import { expect, it } from 'vitest';
import { ALL_SCENARIOS } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { stellarPattern } from '../../src/photometric/stellar-volume';
import { starLayerFace } from '../../src/photometric/physics/stellar-layers';
import { NearGroups } from '../../src/photometric/subsystems/near-groups';

// The frame works on contexts a worker sent: plain data, no methods. One throw there drops the graphics device.
it.each(['rosse_star_bright', 'rosse_artefact_trail', 'gz2_merger', 'rosse_layered_lensed_merger', 'rosse_deep_field', 'jellyfish_rps'])('draws %s from the worker\'s copy', (id) => {
  const scene = generateProceduralSplats(ALL_SCENARIOS.find(s => s.id === id)!.params);
  for (const ctx of [scene.structureCtx, ...(scene.galaxies ?? []).map(g => g.ctx)]) {
    const copy = structuredClone(ctx);
    expect(stellarPattern(copy, 4)).toEqual(stellarPattern(ctx, 4));
    expect(starLayerFace(copy, 4)).toEqual(starLayerFace(ctx, 4));
    new NearGroups(copy);
  }
}, 60000);

import { it, expect } from 'vitest';
import { generateGalaxyScene, PRESETS } from '../../src/makers/galaxy/procedural';
import { sourceSeedIndex } from '../../src/makers/galaxy/subsystems/points';
import { SourceArchetype, Word, SOURCE_FLOATS, metaArchetype } from '../../src/generated/abi';
import { points } from '../../src/engine/drawn/anchors';

it('preserves the seeds of later galaxies and the light sampled by illustrations', () => {
  const params = { ...PRESETS.barred, nStellar: 1200, nDustEmit: 120, agnStrength: 1, jetStrength: 1,
    placements: [-1, 1].map(x => ({ centre: [x, 0, 0] as [number, number, number], angleDeg: 90 * x, scale: .4 })) };
  const original = generateGalaxyScene(params, { sampleColumns: true });
  const drawn = generateGalaxyScene(params, { outflows: true });
  const live = generateGalaxyScene(params);
  expect(drawn.count).toBeLessThan(original.count);
  expect(live.count).toBeLessThan(drawn.count);
  expect(points(params, drawn, 1024, params.seed)).toEqual(points(params, original, 1024, params.seed));
  const words = new Uint32Array(original.sources.buffer);
  const kept: number[] = [];
  for (let i = 0; i < original.count; i++) {
    const o = i * SOURCE_FLOATS;
    const kind = metaArchetype(words[o + Word.meta]!);
    if (kind === SourceArchetype.FRACTAL_DUST || kind === SourceArchetype.AGN_OUTFLOW) continue;
    expect(sourceSeedIndex(kept.length / SOURCE_FLOATS, live.seedOffsets)).toBe(i);
    kept.push(...words.subarray(o, o + SOURCE_FLOATS));
  }
  expect(new Uint32Array(live.sources.buffer)).toEqual(Uint32Array.from(kept));
});

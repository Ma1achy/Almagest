import { expect } from 'vitest';
import { metaArchetype, SplatArchetype, VolumeKind, withArchetype, Word } from '../../../../src/makers/galaxy/types';

// Compare every pre-migration byte except the two repurposed catalogue
// tags. Fail if a legacy diffuse record escapes the procedural writer.
export function legacyCatalogueBytes(data: Float32Array): Float32Array {
  const copy = new Uint32Array(data.buffer, data.byteOffset, data.length).slice();
  const legacy = [SplatArchetype.DIFFUSE_STELLAR, SplatArchetype.STAR_CLUSTER];
  let oldTags = 0, volume = 0;
  for (let i = Word.meta; i < copy.length; i += 16) {
    const a = metaArchetype(copy[i]!);
    if (a === SplatArchetype.DIFFUSE_STELLAR || a === SplatArchetype.STAR_CLUSTER) oldTags++;
    if (a === VolumeKind.STELLAR || a === VolumeKind.CLUSTER) {
      copy[i] = withArchetype(copy[i]!, legacy[a - VolumeKind.STELLAR]!);
      volume++;
    }
  }
  expect(oldTags).toBe(0);
  expect(volume).toBeGreaterThan(0);
  return new Float32Array(copy.buffer);
}

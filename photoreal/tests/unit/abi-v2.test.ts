import { legacyCatalogueBytes } from './volume-catalogue';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../src/photometric/procedural';
import { deformSplatRange } from '../../src/photometric/scene/deformation';
import { SplatBufferWriter } from '../../src/photometric/subsystems/writer';
import {
  Word, copySplatRecords, metaLevel, metaFrame, withFrame, withLevelAndProvenance,
  metaProvenance, withComponent, withArchetype,
} from '../../src/photometric/types';

// These pre-G2 byte/height oracles describe the explicit g2=0 control.
vi.mock('../../src/photometric/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../src/photometric/physics/galaxy-model')>(), USE_GAS_FIELD: false,
}));

describe('ABI v2', () => {
  // Independent v1 decode of the mass-conserving stellar catalogue. All 15 non-population words in order,
  // then class, component, provenance, flags, archetype and level as little-endian u32s.
  it.each([
    ['spiral', 8860, 'f6e7bbd7a6e54fdb82383838c1c1e965d922d8db0b9d991bb5d800de13a9dd3c'],
    ['barred', 9708, 'e0fdcbc12d386b821d93e8b65db1bae8773986473e10827a520302b12e3ab945'],
    ['elliptical', 782, '1bc81db5f5581e096151888ad6cdd23b505d7a0ff96defbd27bb3093e2b95866'],
    ['antennae_merger', 8918, 'b22d689d4e10322a9c4217d1541d98b56da37cc6f524d75b5a31d6d745b1f1ae'],
  ] as const)('preserves every decoded %s field', (name, n, hash) => {
    const { splats: records, count } = generateProceduralSplats(PRESETS[name]);
    const splats = legacyCatalogueBytes(records);
    expect(count).toBe(n);
    const words = new Uint32Array(splats.buffer, splats.byteOffset, count * 16);
    const fields = new Uint32Array(count * 21);
    for (let i = 0; i < count; i++) {
      const o = i * 16;
      const m = words[o + 3]!;
      fields.set(words.subarray(o, o + 3), 21 * i);
      fields.set(words.subarray(o + 4, o + 16), 21 * i + 3);
      fields.set([m & 255, (m >>> 8) & 15, (m >>> 12) & 3, (m >>> 14) & 7, (m >>> 20) & 7, (m >>> 17) & 7], 21 * i + 15);
      if ((m >>> 23) !== ((m >>> 14) & 1)) throw Error('Unexpected family or frame at ' + i);
    }
    expect(createHash('sha256').update(fields).digest('hex')).toBe(hash);
  });

  it('matches the Python binary witness, including an all-ones meta and signalling NaN seed', () => {
    expect(Word).toEqual({ pos: 0, meta: 3, scale: 4, dust_or_neb: 7, quat: 8, log_amp: 12, spec01: 13, spec23: 14, seed_id: 15 });
    const writer = new SplatBufferWriter(2);
    writer.emit({
      x: 1, y: 2, z: 3, sx: 4, sy: 5, sz: 6, dustOrNeb: 7, qx: 0, qy: 0, qz: 0, qw: 1,
      lum1e6Lsun: 32, u0: 1, u1: -2, tauV0: 3, microDetail: 4, seedId: 0x7f800001,
      clsId: 255, component: 15, provenance: 3, archetype: 7, hierarchyLevel: 7,
      isDustEmission: true, isDustExtinction: true, isForegroundStar: true, frameId: 63, emitterFamily: 7,
    });
    expect(Buffer.from(writer.buf.buffer, 0, 64).toString('hex')).toBe(
      '0000803f0000004000004040ffffffff000080400000a0400000c0400000e0400000000000000000000000000000803f00000042003c00c0004200440100807f',
    );
    const dst = new Float32Array(49);
    copySplatRecords(dst.subarray(1), 1, writer.buf, 1);
    copySplatRecords(writer.buf, 1, dst.subarray(17), 1);
    expect(writer.words.slice(16)).toEqual(writer.words.slice(0, 16));
    const m = withArchetype(withComponent(0xffffffff, 4), 0);
    writer.words[3] = m;
    deformSplatRange(writer.buf, writer.words, 0, 1, {
      kind: 'tidal', scale: 1, tailAgeYr: 0,
      map(x, y, z, _hot, out) {
        out.J.set([1,0,0,0,1,0,0,0,1]);
        out.x = [x, y, z];
        out.unbound = true;
      },
    });
    expect(writer.words[3]).toBe(withComponent(m, 9));
    expect(writer.words[15]).toBe(0x7f800001);
  });

  it('replaces only the assigned bits at every hierarchy level', () => {
    for (const frame of [0, 1, 63]) {
      for (let level = 0; level <= 7; level++) {
        const m = withLevelAndProvenance(withFrame(0xffffffff, frame), level, level % 4);
        expect([metaLevel(m), metaProvenance(m), metaFrame(m)]).toEqual([level, level % 4, frame]);
        expect(m & 0x03f1cfff).toBe(0x03f1cfff);
      }
    }
    expect(() => withFrame(0, 64)).toThrow(RangeError);
  });
});

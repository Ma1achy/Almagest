import { stellarView } from '../../../../../../src/engine/render/camera/flight/stellar';
import { describe, expect, it } from 'vitest';
import { makeGalaxyPopulation, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { CameraStarfieldRefiner } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { StellarPointWriter, type EmitPrimitiveArgs } from '../../../../../../src/makers/cosmos/galaxy/subsystems/writer';
import { STELLAR_POINT_FLOATS, SourceShape, GalacticComponent } from '../../../../../../src/makers/cosmos/galaxy/types';
import { sunPose } from '../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { defaultCamera, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';

const seedWitnesses = [0, 0x80000000, 0x7f800000, 0xff800000, 0x7f800001, 0xff802342, 0x7fc08302];
const stride = STELLAR_POINT_FLOATS;
const primitive: EmitPrimitiveArgs = {
  x: 0.5, y: -0.3, z: 0.1,
  sx: 0.12, sy: 0.12, sz: 0.12,
  qx: 0, qy: 0, qz: 0, qw: 1,
  lum1e6Lsun: 1, u0: 8, u1: -0.5, tauV0: 0, microDetail: 0.25, dustOrNeb: 0,
  clsId: 9, component: GalacticComponent.DISC, archetype: SourceShape.DIFFUSE_STELLAR,
  seedId: 7,
};

describe('64-byte stellar point integer carriers', () => {
  it('writes sign, payload and binary16 lane order without crossing a floating Number', () => {
    const writer = new StellarPointWriter(seedWitnesses.length);
    for (const seedId of seedWitnesses) {
      writer.emit({ ...primitive, seedId, u0: -0, u1: 0.124999, tauV0: Infinity, microDetail: NaN });
    }
    expect(writer.buf.byteLength).toBe(64 * seedWitnesses.length);
    expect(writer.words.buffer).toBe(writer.buf.buffer);
    for (const [i, seed] of seedWitnesses.entries()) {
      const off = i * stride;
      expect(writer.words[off + 3]).toBe(0x409);
      expect(writer.words[off + 13]).toBe(0x30008000);
      expect(writer.words[off + 14]).toBe(0x7e007c00);
      expect(writer.words[off + 15]).toBe(seed);
    }
  });

  it('carries seed bytes through cell prefetch copies, worker transfer and upload staging', () => {
    const scene = makeGalaxyPopulation({
      ...PRESETS.spiral, qualityTier: 'laptop_32k', nStellar: 2400, nDustEmit: 600,
    });
    const camera: CameraState = {
      ...defaultCamera(512, 512), ...sunPose(0, 0, 60), flyPos: [.94, .38, .008], nearClip: .00015,
    };
    const worker = new CameraStarfieldRefiner();
    worker.setWorkerContext('word-witness', scene.structureCtx);
    const blockFor = (key: number) => worker['cellCache'].get(key)!.block;
    const generated = worker.generatePrefetchCellsForPoses([stellarView(camera)], new Set(), 120);
    const nonempty = generated.filter(({ key53 }) => blockFor(key53).length >= stride);
    expect(nonempty.length).toBeGreaterThan(0);

    for (const { key53 } of nonempty) {
      const cached = blockFor(key53);
      const words = new Uint32Array(cached.buffer, cached.byteOffset, cached.length);
      words[15] = 0x7f800001;
      if (words.length >= 2 * stride) words[stride + 15] = 0xff802342;
    }
    const prefetched = worker.generatePrefetchCellsForPoses([stellarView(camera)], new Set(), 120);
    const delivered = structuredClone(prefetched, { transfer: prefetched.map(({ buffer }) => buffer) });
    expect(prefetched.every(({ buffer }) => buffer.byteLength === 0)).toBe(true);
    expect(delivered.some(({ buffer }) => buffer.byteLength >= 2 * stride * 4 &&
      new Uint32Array(buffer)[stride + 15] === 0xff802342)).toBe(true);

    const main = new CameraStarfieldRefiner();
    main.setModel('word-witness', scene.structureCtx, scene.resolvedStarLum1e6LsunR);
    expect(main.ingestPrefetchedCells('word-witness', delivered)).toBe(delivered.length);
    const staging = new Float32Array(12000 * stride);
    const weights = new Float32Array(12000);
    for (const pose of [camera, { ...camera, flyPos: [.945, .38, .008] as [number, number, number] }, camera]) {
      const { dynamicPrimCount } = main.updateDynamicOctree(stellarView(pose), staging, weights, 0, 12000);
      const upload = new Uint32Array(staging.buffer, staging.byteOffset, dynamicPrimCount * stride);
      const ids = new Set<number>();
      for (let off = 15; off < upload.length; off += stride) ids.add(upload[off]!);
      expect(ids.has(0x7f800001)).toBe(true);
      expect(ids.has(0xff802342)).toBe(true);
    }
  });
});

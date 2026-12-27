import { expect, it } from 'vitest';
import { EditCache } from '../../../../../../src/makers/galaxy/scene/edit-cache';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/galaxy/presets/procedural/index';
import { CameraStarfieldRefiner, generateBaseStars, regionStars } from '../../../../../../src/makers/galaxy/subsystems/stars/camera-starfield';

it('evicts by bytes and recency, including when replacing entries', () => {
  const cache = new EditCache<number>(10, 2);
  cache.put('a', 1, 3);
  cache.put('b', 2, 4);
  expect(cache.get('a')).toBe(1);
  cache.put('c', 3, 3);
  expect(cache.get('b')).toBeUndefined();
  cache.put('a', 4, 8);
  expect(cache.get('c')).toBeUndefined();
  cache.put('a', 5, 11);
  expect(cache.get('a')).toBeUndefined();
});

it('reuses stellar records across foreground edits and matches a fresh draw byte for byte', () => {
  const field = new CameraStarfieldRefiner();
  const draw = (nFgStars: number, seed: number, refiner = field) => {
    const model = generateProceduralSplats({...PRESETS.barred, nFgStars, seed});
    return refiner.setModel(JSON.stringify([nFgStars, seed]), model.structureCtx,
      model.resolvedStarLum1e6LsunR).baseStars;
  };
  const first = draw(10, 1300);
  expect(first.length).toBeGreaterThan(0);
  expect(draw(80, 1300) === first).toBe(true);
  expect(Buffer.from(first.buffer).equals(Buffer.from(draw(80, 1300, new CameraStarfieldRefiner()).buffer))).toBe(true);
  expect(draw(80, 1301) === first).toBe(false);
  expect(draw(10, 1300) === first).toBe(true);
});

it('replays the isolated base catalogue from the pre-dust worker snapshot', () => {
  let parallel: Float32Array | undefined;
  const data = generateProceduralSplats(PRESETS.spiral, {
    onBirthsReady(ctx, resolved) {
      const anchors = ctx.anchors.filter(a => a.kind === 1);
      const copy = structuredClone({...ctx, gas: null, anchors, superbubbles: []});
      parallel = generateBaseStars(copy, resolved, copy.params.nStellar, 1, copy.anchors).buf;
    },
  });
  const serial = new CameraStarfieldRefiner(false, 0, 0)
    .setModel('base', data.structureCtx, data.resolvedStarLum1e6LsunR).baseStars;
  expect(serial.length).toBeGreaterThan(0);
  // The stars of nebulae follow once the gas is known.
  expect(Buffer.from(serial.buffer, 0, parallel!.byteLength).equals(Buffer.from(parallel!.buffer))).toBe(true);
  expect(serial.length - parallel!.length).toBe(regionStars(data.structureCtx).buf.length);
});

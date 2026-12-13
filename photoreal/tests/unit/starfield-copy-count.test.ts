import { expect, it } from 'vitest';
import type { CameraState } from '../../src/rosse-core/camera';
import { generateProceduralSplats, PRESETS } from '../../src/photometric/procedural';
import { CameraStarfieldRefiner } from '../../src/photometric/subsystems/camera-starfield';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../src/photometric/types';

it('marks a changed partial cell prefix for reupload and reuses identical prefixes', () => {
  const model = generateProceduralSplats({ ...PRESETS.spiral, seed: 628, nFgStars: 0, gcSwarm: 0.8 });
  const target = model.structureCtx.anchors.find(anchor =>
    anchor.kind === 1 && anchor.lum1e6Lsun > 2 && anchor.x > 0.5,
  )!;
  const camera: CameraState = {
    mode: 'orbit', inclDeg: 22, azDeg: 0, paDeg: 0, winding: 1,
    zoom: 36, width: 1280, height: 1280, baseScale256: 58.32701158731756,
    panGal: [target.x, target.y, target.z],
  };
  const donor = new CameraStarfieldRefiner();
  const refiner = new CameraStarfieldRefiner();
  for (const starfield of [donor, refiner]) {
    starfield.setModel('partial-copy', model.structureCtx, model.resolvedStarLum1e6LsunR);
  }

  const cell = donor.generatePrefetchCellsForPoses([camera], new Set(), 1500).find(
    entry => entry.buffer.byteLength > 0,
  )!;
  const stride = RADIATIVE_SPLAT_3D_FLOATS;
  const pattern = new Float32Array(cell.buffer);
  // A synthetic oversized cell exercises truncation after the normal level headroom check.
  const initialCount = 76000;
  const oversized = new Float32Array((initialCount + 17) * stride);
  for (let i = 0; i < oversized.length; i += pattern.length) {
    oversized.set(pattern.subarray(0, Math.min(pattern.length, oversized.length - i)), i);
  }
  expect(refiner.ingestPrefetchedCells('partial-copy', [{ key53: cell.key53, buffer: oversized.buffer }])).toBe(1);

  const packed = new Float32Array((initialCount + 1) * stride);
  const weights = new Float32Array(initialCount + 1);
  const capture = (count: number) => refiner.updateDynamicOctree(camera, packed, weights, 0, count);
  expect(capture(initialCount)).toMatchObject({ dynamicPrimCount: initialCount, splatsChanged: true });
  const end = initialCount * stride;
  expect(Array.from(packed.subarray(end))).toEqual(new Array(stride).fill(0));
  expect(capture(initialCount + 1)).toMatchObject({ dynamicPrimCount: initialCount + 1, splatsChanged: true });
  expect(packed.subarray(end)).toEqual(oversized.subarray(end, end + stride));
  expect(capture(initialCount + 1).splatsChanged).toBe(false);
  expect(capture(initialCount)).toMatchObject({ dynamicPrimCount: initialCount, splatsChanged: true });
});

it('reuses only seed variates across tier, population and geometry edits', () => {
  const refiner = new CameraStarfieldRefiner();
  function render(seed: number, bar: number, tier: 'desktop_96k' | 'laptop_32k') {
    const model = generateProceduralSplats({
      ...PRESETS.barred, seed, bar, qualityTier: tier, knots: .3 + .5 * bar,
    });
    const {baseStars} = refiner.setModel(JSON.stringify([seed, bar, tier]),
      model.structureCtx, model.resolvedStarLum1e6LsunR);
    return Buffer.from(baseStars.buffer, baseStars.byteOffset, baseStars.byteLength);
  }
  const small = render(1749, .3, 'laptop_32k');
  const large = render(1749, .8, 'desktop_96k');
  expect(large.length).toBeGreaterThan(small.length);
  expect(small.equals(render(1749, .3, 'laptop_32k'))).toBe(true);
  const edited = render(1749, .3, 'desktop_96k');
  expect(large.equals(edited)).toBe(false);
  // Evict both cached seeds, then compare the cold draw byte for byte.
  render(1750, .3, 'laptop_32k');
  render(1751, .3, 'laptop_32k');
  expect(large.equals(render(1749, .8, 'desktop_96k'))).toBe(true);
});

import { keepPlaces } from '../../../../../src/makers/cosmos/galaxy/physics/gas/flow/place-disc';
import { expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../../../../src/makers/cosmos/galaxy/types';
import { CameraStarfieldRefiner, joinStars, regionStars } from '../../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';

it.each(['spiral', 'barred', 'elliptical'] as const)(
  'matches serial %s stars word for word at the worker handoff', preset => {
    let early: Float32Array | undefined;
    const data = generateProceduralSplats(PRESETS[preset], {
      onBirthsReady(ctx, resolved) {
        early = new CameraStarfieldRefiner().setModel('fork', { ...structuredClone(ctx), hii: undefined }, resolved).baseStars;
      },
    });
    const late = new CameraStarfieldRefiner().setModel(
      'serial', data.structureCtx, data.resolvedStarLum1e6LsunR,
    ).baseStars;
    expect(early).toBeDefined();
    early = joinStars([{ buf: early! as Float32Array<ArrayBuffer>, count: early!.length / RADIATIVE_SPLAT_3D_FLOATS }, regionStars(data.structureCtx)], false);
    expect(Buffer.from(early!.buffer).equals(Buffer.from(late.buffer))).toBe(true);
  },
);

it.each([PRESETS.barred, PRESETS.edge_on, {...PRESETS.spiral, nStellar: 1200},
  {...PRESETS.spiral, gasFraction: 0}])('preserves packed order and donor joins for $seed', p => {
  const opts = {obRootDonorSceneRevision: 'placement'};
  const serial = generateProceduralSplats(p, opts);
  const fork = generateProceduralSplats(p, {...opts, onBirthsReady() {}});
  expect(fork.count).toBe(serial.count);
  for (const key of ['splats', 'residuals'] as const)
    expect(Buffer.from(fork[key].buffer).equals(Buffer.from(serial[key].buffer))).toBe(true);
  expect(fork.obRootDonors).toEqual(serial.obRootDonors);
  expect(fork.structureCtx.anchors).toEqual(serial.structureCtx.anchors);
});

it('moves the resolved outer layer continuously as thickness and warp change', () => {
  const p = {...PRESETS.edge_on!, stellarMixing: 1};
  keepPlaces(p);
  const layer = (step: number) => {
    const data = generateProceduralSplats({...p, thick: p.thick + .004 * step,
      warpAngleDeg: 18 + step, warpStrength: .48 + .01 * step});
    return { stars: new CameraStarfieldRefiner().setModel('edge', data.structureCtx, data.resolvedStarLum1e6LsunR).baseStars, regions: 16 * regionStars(data.structureCtx).count };
  };
  const ref = layer(0);
  function shift(step: number) {
    const { stars, regions } = layer(step);
    expect(stars.length).toBe(ref.stars.length); expect(regions).toBe(ref.regions); expect(regions).toBeGreaterThan(0);
    let total = 0;
    for (let i = 0; i < ref.stars.length - regions; i += 16) {
      if (Math.hypot(ref.stars[i]!, ref.stars[i+1]!) > 1.65) total += Math.abs(stars[i+2]! - ref.stars[i+2]!);
    }
    return total;
  }
  const full = shift(1);
  expect(full).toBeGreaterThan(0);
  expect(shift(.25) / full).toBeCloseTo(.25, 2);
});

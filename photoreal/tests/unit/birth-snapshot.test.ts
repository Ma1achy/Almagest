import { expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../src/photometric/procedural';
import { CameraStarfieldRefiner } from '../../src/photometric/subsystems/camera-starfield';

it.each(['spiral', 'barred', 'elliptical'] as const)(
  'matches serial %s stars word for word at the worker handoff', preset => {
    let early: Float32Array | undefined;
    const data = generateProceduralSplats(PRESETS[preset], {
      onBirthsReady(ctx, resolved) {
        early = new CameraStarfieldRefiner().setModel('fork', structuredClone(ctx), resolved).baseStars;
      },
    });
    const late = new CameraStarfieldRefiner().setModel(
      'serial', data.structureCtx, data.resolvedStarLum1e6LsunR,
    ).baseStars;
    expect(early).toBeDefined();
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
  const p = {...PRESETS.edge_on, stellarMixing: 1};
  const layer = (step: number) => {
    const data = generateProceduralSplats({...p, thick: p.thick + .004 * step,
      warpAngleDeg: 18 + step, warpStrength: .48 + .01 * step});
    return new CameraStarfieldRefiner().setModel('edge', data.structureCtx, data.resolvedStarLum1e6LsunR).baseStars;
  };
  const ref = layer(0);
  function shift(step: number) {
    const stars = layer(step);
    expect(stars.length).toBe(ref.length);
    let total = 0;
    for (let i = 0; i < ref.length; i += 16) {
      if (Math.hypot(ref[i]!, ref[i+1]!) > 1.65) total += Math.abs(stars[i+2]! - ref[i+2]!);
    }
    return total;
  }
  const full = shift(1);
  expect(full).toBeGreaterThan(0);
  expect(shift(.25) / full).toBeCloseTo(.25, 2);
});

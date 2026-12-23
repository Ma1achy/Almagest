import { expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../src/photometric/procedural';
import { buildGalaxyScene } from '../../src/photometric/scene/galaxy-spec';
import { deformSplatRange, placeBaseCatalogue, TidalMap } from '../../src/photometric/scene/deformation';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../src/photometric/types';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { CameraStarfieldRefiner, joinStars, placedStars, regionStars } from '../../src/photometric/subsystems/camera-starfield';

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
    // As the worker does: the regions' own stars join once their light is known.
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
  const p = {...PRESETS.edge_on, stellarMixing: 1};
  const layer = (step: number) => {
    const data = generateProceduralSplats({...p, thick: p.thick + .004 * step,
      warpAngleDeg: 18 + step, warpStrength: .48 + .01 * step});
    return new CameraStarfieldRefiner().setModel('edge', data.structureCtx, data.resolvedStarLum1e6LsunR).baseStars;
  };
  const ref = layer(0);
  const outer = (stars: Float32Array) => {
    expect(stars.length).toBe(ref.length);
    const moved: number[] = [];
    for (let i = 0; i < ref.length; i += 16)
      if (Math.hypot(ref[i]!, ref[i+1]!) > 1.65) moved.push(Math.abs(stars[i+2]! - ref[i+2]!));
    return moved;
  };
  const part = outer(layer(.25)), full = outer(layer(1));
  // Clusters are born in the densest knot of the drawn dust near their site. The dust field stands still in space, so as
  // the disc moves through it a few sites find another knot, and their stars go there at once. No other star may jump.
  const jumped = (i: number) => Math.abs(part[i]! - .25 * full[i]!) > .002;
  let some = 0, all = 0, jumps = 0;
  for (let i = 0; i < full.length; i++) if (jumped(i)) jumps++; else { some += part[i]!; all += full[i]!; }
  expect(all).toBeGreaterThan(0);
  expect(some / all).toBeCloseTo(.25, 2);
  expect(jumps / full.length).toBeLessThan(.005);
});

it('preserves every packed point-star word when sharing the rigid shape transform', () => {
  const p = PRESETS.antennae_merger;
  const scene = buildGalaxyScene(p);
  expect(scene.galaxies).toHaveLength(2);
  for (const {spec, map} of scene.galaxies) {
    expect(map).toBeInstanceOf(TidalMap);
    const ctx = buildGalaxyStructureContext(spec.params, false);
    const {buf, count} = placedStars(ctx, null, p.nStellar);
    expect(count).toBeGreaterThan(1);
    const serial = new Float32Array(buf.buffer.slice(0));
    deformSplatRange(serial, new Uint32Array(serial.buffer), 0, count, map!);
    placeBaseCatalogue(buf, count, map!);
    expect(Buffer.from(buf.buffer).equals(Buffer.from(serial.buffer))).toBe(true);
  }
});

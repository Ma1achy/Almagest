import { keepPlaces } from '../../../../src/makers/galaxy/physics/gas/flow/place-disc';
import { expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../../../src/makers/galaxy/presets/procedural/index';
import { buildGalaxyScene } from '../../../../src/makers/galaxy/scene/galaxy-spec';
import { deformSplatRange, placeBaseCatalogue, TidalMap } from '../../../../src/makers/galaxy/scene/deformation';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../../../src/makers/galaxy/types';
import { buildGalaxyStructureContext } from '../../../../src/makers/galaxy/subsystems/galaxy-field';
import { CameraStarfieldRefiner, joinStars, placedStars, regionStars } from '../../../../src/makers/galaxy/subsystems/stars/camera-starfield';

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
  // An edit, as the page makes it: young clusters keep the places they had (place-disc.ts).
  const p = {...PRESETS.edge_on!, stellarMixing: 1};
  keepPlaces(p);
  const layer = (step: number) => {
    const data = generateProceduralSplats({...p, thick: p.thick + .004 * step,
      warpAngleDeg: 18 + step, warpStrength: .48 + .01 * step});
    // The stars of mapped regions come last and go with their clusters (steady-places.test.ts): their number is held here.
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

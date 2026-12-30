import { stellarView } from '../../../../src/engine/render/camera/flight/stellar';
import { valueOf } from '../../names/value';
import { expect, it } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { FlatStars } from '../../../../src/engine/render/debug-picture/points/stars';
import { madeGalaxy } from '../../../../src/engine/render/web/galaxy-work';
import { pointRows } from '../../../../src/engine/render/light/lens/sky/points';
import { makeGalaxyPopulation } from '../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { resolvedStarFracOf } from '../../../../src/makers/cosmos/galaxy/scene/stellar/populations';
import { CameraStarfieldRefiner } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { STELLAR_POINT_FLOATS, Word } from '../../../../src/makers/cosmos/galaxy/types';
import { openAddress } from '../../../../src/session/workers/address';

it('makes the same stars for the bare picture without making the dust and nebulae', async () => {
  const { opened: { params, frames } } = valueOf(await openAddress({ seed: 1, at: null }));
  let start = performance.now();
  const full = makeGalaxyPopulation(params);
  const fullBase = new CameraStarfieldRefiner().setModel('0', full.structureCtx, full.resolvedStarLum1e6LsunR);
  const fullMs = performance.now() - start;
  start = performance.now();
  const bare = new FlatStars(frames.scene, madeGalaxy(params));
  console.log('galaxy made in full', Math.round(fullMs), 'ms; for the bare picture', Math.round(performance.now() - start), 'ms');
  expect(bare.data.structureCtx.params.warpStrength).toBe(full.structureCtx.params.warpStrength);
  expect(bare.data.structureCtx.remnants).toBeUndefined();
  expect(bare.data.dustColumnBudget).toBe(0);
  expect(bare.base.baseCount).toBe(fullBase.baseCount);
  expect(bare.base.baseStars.slice(0, fullBase.baseCount * STELLAR_POINT_FLOATS))
    .toEqual(fullBase.baseStars.slice(0, fullBase.baseCount * STELLAR_POINT_FLOATS));
  const points = ({ foreground }: { foreground?: Float32Array }) => foreground && Array.from(pointRows(foreground, foreground.length / STELLAR_POINT_FLOATS), i => {
    const o = i * STELLAR_POINT_FLOATS;
    return [...foreground.subarray(o + Word.pos, o + Word.pos + 3), ...foreground.subarray(o + Word.quat, o + Word.quat + 4)];
  });
  expect(points(bare.data)).toEqual(points(full));
  const camera = { ...defaultCamera(320, 240), mode: 'fly' as const, flyPos: [.3, .1, .005] as [number, number, number], flyQuat: [0, 0, 0, 1] as [number, number, number, number] };
  const near = (refiner: CameraStarfieldRefiner) => {
    const room = 20_000, rows = new Float32Array(room * STELLAR_POINT_FLOATS), weights = new Float32Array(room);
    const { dynamicPrimCount } = refiner.updateDynamicOctree(stellarView(camera), rows, weights, 0, room, false);
    return rows.slice(0, dynamicPrimCount * STELLAR_POINT_FLOATS);
  };
  const fullStars = new CameraStarfieldRefiner();
  fullStars.setModel('0', full.structureCtx, full.resolvedStarLum1e6LsunR);
  const expected = near(fullStars);
  expect(expected.length).toBeGreaterThan(0);
  expect(near(bare.stars)).toEqual(expected);
  expect(resolvedStarFracOf(params, bare.data.structureCtx)).toBe(resolvedStarFracOf(params, full.structureCtx));
});

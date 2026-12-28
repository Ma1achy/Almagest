import { stellarView } from '../../../../src/engine/render/camera/flight/stellar';
import { valueOf } from '../../names/value';
import { expect, it } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { FlatStars } from '../../../../src/engine/render/debug-picture/stars';
import { madeGalaxy } from '../../../../src/engine/render/web/galaxy-work';
import { pointRows } from '../../../../src/engine/render/light/lens/sky/points';
import { generateProceduralSplats } from '../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { resolvedStarFracOf } from '../../../../src/makers/cosmos/galaxy/scene/stellar/populations';
import { CameraStarfieldRefiner } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../../../../src/makers/cosmos/galaxy/types';
import { openAddress } from '../../../../src/session/workers/address';

it('makes the same stars for the bare picture without making the dust and nebulae', async () => {
  const { opened: { params, frames } } = valueOf(await openAddress({ seed: 1, at: null }));
  let start = performance.now();
  const full = generateProceduralSplats(params);
  const fullBase = new CameraStarfieldRefiner().setModel('0', full.structureCtx, full.resolvedStarLum1e6LsunR);
  const fullMs = performance.now() - start;
  start = performance.now();
  const bare = new FlatStars(frames.scene, madeGalaxy(params));
  console.log('galaxy made in full', Math.round(fullMs), 'ms; for the bare picture', Math.round(performance.now() - start), 'ms');
  expect(bare.base.baseCount).toBe(fullBase.baseCount);
  expect(bare.base.baseStars.slice(0, fullBase.baseCount * RADIATIVE_SPLAT_3D_FLOATS))
    .toEqual(fullBase.baseStars.slice(0, fullBase.baseCount * RADIATIVE_SPLAT_3D_FLOATS));
  const points = ({ splats, count }: { splats: Float32Array; count: number }) => Array.from(pointRows(splats, count), i => {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS;
    return [...splats.subarray(o + Word.pos, o + Word.pos + 3), ...splats.subarray(o + Word.quat, o + Word.quat + 4)];
  });
  expect(points(bare.data)).toEqual(points(full));
  const camera = { ...defaultCamera(320, 240), mode: 'fly' as const, flyPos: [.3, .1, .005] as [number, number, number], flyQuat: [0, 0, 0, 1] as [number, number, number, number] };
  const near = (refiner: CameraStarfieldRefiner) => {
    const room = 20_000, rows = new Float32Array(room * RADIATIVE_SPLAT_3D_FLOATS), weights = new Float32Array(room);
    const { dynamicPrimCount } = refiner.updateDynamicOctree(stellarView(camera), rows, weights, 0, room, false);
    return rows.slice(0, dynamicPrimCount * RADIATIVE_SPLAT_3D_FLOATS);
  };
  const fullStars = new CameraStarfieldRefiner();
  fullStars.setModel('0', full.structureCtx, full.resolvedStarLum1e6LsunR);
  const expected = near(fullStars);
  expect(expected.length).toBeGreaterThan(0);
  expect(near(bare.stars)).toEqual(expected);
  expect(resolvedStarFracOf(params, bare.data.structureCtx)).toBe(resolvedStarFracOf(params, full.structureCtx));
}, 300000);

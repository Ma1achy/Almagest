import { expect, it, vi } from 'vitest';
import { scale, type Vector3 } from '../../../../../../src/core/math/vec';
import { visibleBands } from '../../../../../../src/core/physics/matter/substances/paint';
import { succeeded } from '../../../../../../src/core/result';
import { channelsOf } from '../../../../../../src/engine/render/picture/bands';
import { LightScene, type PackedFramePointBatch } from '../../../../../../src/engine/render/picture/contract';
import { galaxyScene, type MarchFrom } from '../../../../../../src/engine/render/picture/galaxy';
import { GalaxyMatters } from '../../../../../../src/engine/render/volume/scene/matters';
import { ARRIVES_S, isUnderWay, Passing } from '../../../../../../src/engine/run/level/passing';
import type { GalaxyLight } from '../../../../../../src/engine/render/volume/scene/radiance';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';

const WATTS: Vector3 = [3, 4, 5], DOT: Vector3 = [2, 3, 4], REGIONS: Vector3 = [.3, .2, .1], PER_SR = 1 / (4 * Math.PI);

function lightOf(own: number, map: boolean, stars: Vector3 = [0, 0, 0]) {
  const scene = new LightScene({ width: 32, height: 32, focalPx: 32 }, visibleBands, valueOf(channelsOf(visibleBands)));
  const block = (key: string) => ({ key, revision: 0, data: new Float32Array(8) });
  const march = { observed: {}, colours: { of: () => block('colour'), knotsOf: () => undefined }, shelf: { get: block } } as unknown as MarchFrom;
  const points: PackedFramePointBatch = { count: 1, data: Float32Array.of(0, 0, 0, 0, ...REGIONS, 0, 0, 0, 0, 1), hasOpaque: false, generalCandidates: 1 };
  const field = { address: 'here', watts: WATTS, own, dotW: DOT, regions: { takenW: REGIONS }, parts: map ? [{ matter: 'map', tree: 'tree', frame: 0, unitPc: 1, radius: 1, lum: 1 }] : [] } as unknown as GalaxyLight;
  valueOf(galaxyScene(scene, field, 1, 0, stars, march, points));
  const sum: Vector3 = [...stars];
  for (const { powerW } of scene.framePoints) powerW.forEach((w, c) => { sum[c]! += w; });
  for (const { data } of scene.framePointBatches) for (let c = 0; c < 3; c++) sum[c]! += data[4 + c]! * data[11]!;
  for (const { params, more, unitM } of scene.customVolumes) for (let c = 0; c < 3; c++) sum[c]! += (params[c]! - more![c]!) * unitM * unitM / PER_SR;
  return { sum, dot: scene.framePoints.length };
}

it('opens a galaxy out of its own dot: the dot shines alone until the map has come, then gives its light over, and no frame is darker than both or brighter than both', async () => {
  const clock = new Passing();
  let come = (_: unknown) => {};
  const wake = vi.fn(), queue = { request: () => new Promise(resolve => { come = resolve; }), peek: () => undefined };
  const matters = new GalaxyMatters({ seed: 1, how: NONE } as never, wake, () => 0, queue as never);
  const sums: Vector3[] = [], owns: number[] = [];
  for (let frame = 0; frame < 90; frame++) {
    const radiusPx = 8 * 1.01 ** frame, kept = matters.prepare('here', 0n, radiusPx);
    if (frame === 20) { come({ result: succeeded([{ side: 64 }]) }); await vi.waitFor(() => expect(kept.parts).toHaveLength(1)); }
    const own = matters.ownShare('here', radiusPx, clock.frame(frame / 60)), { sum, dot } = lightOf(own, kept.parts.length > 0);
    if (frame < 20) { expect(own).toBe(0); expect(sum).toEqual(DOT); }
    expect(dot).toBe(own < 1 ? 1 : 0);
    owns.push(own);
    sums.push(sum);
  }
  expect(owns.at(-1)).toBe(1);
  sums.at(-1)!.forEach((w, c) => expect(w).toBeCloseTo(WATTS[c]!, 5));
  for (let i = 1; i < sums.length; i++) {
    expect(owns[i]!).toBeGreaterThanOrEqual(owns[i - 1]!);
    for (let c = 0; c < 3; c++) {
      expect(sums[i]![c]! - sums[i - 1]![c]!).toBeGreaterThanOrEqual(-1e-6);
      expect(sums[i]![c]! - sums[i - 1]![c]!).toBeLessThan(.03 / ARRIVES_S * (WATTS[c]! - DOT[c]!));
    }
  }
  expect(isUnderWay(clock)).toBe(false);
  expect(matters.ownShare('here', 8, clock)).toBe(0);
});

it('takes the light of stars that come before the map from the dot', () => {
  const stars = scale(WATTS, .1);
  lightOf(0, false, stars).sum.forEach((w, c) => expect(w).toBeCloseTo(DOT[c]!, 6));
  lightOf(.5, true, stars).sum.forEach((w, c) => expect(w).toBeCloseTo((DOT[c]! + WATTS[c]!) / 2, 5));
});

it('shows a galaxy whose map cannot be made in full, as before', async () => {
  const wake = vi.fn(), queue = { request: () => Promise.reject(new Error('no')), peek: () => undefined };
  const matters = new GalaxyMatters({ seed: 1, how: NONE } as never, wake, () => 0, queue as never);
  matters.prepare('here', 0n, 10);
  await vi.waitFor(() => expect(wake).toHaveBeenCalled());
  expect(matters.ownShare('here', 10, new Passing())).toBe(1);
  lightOf(1, false).sum.forEach((w, c) => expect(w).toBeCloseTo(WATTS[c]!, 6));
});

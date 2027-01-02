import { expect, it } from 'vitest';
import { PC_PER_KM } from '../../../../../src/core/physics/frames/coordinates';
import { litBall } from '../../../../../src/core/physics/light/ball/lambert';
import { standAsBalls } from '../../../../../src/engine/render/balls/rows';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { createSurfaceHitGrid, LightScene, writeSurfaceHit } from '../../../../../src/engine/render/picture/contract';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { runGpuBinnedPicture } from '../picture/wgsl-run';

// source: the page opened without an address (2 January 2027, 55b5043d41), Earth from 2.3662 of its radii, and a sea bed that lies under the radius of the far ball
const SIDE = 48, R = 1000, AWAY = 2.3662 * R, BED = .995 * R, RADIUS_PX = 20;
const FOCAL_PX = RADIUS_PX / Math.tan(Math.asin(R / AWAY)), SENDS = 5, POINT = 40;

interface Shown { readonly address: string; readonly at: readonly [number, number, number]; readonly radiusM: number }
function drawn(worlds: readonly Shown[], solid: ReadonlySet<string>, ground = BED) {
  const frames = flightFrames(1), camera = { ...defaultCamera(SIDE, SIDE), mode: 'fly' as const, flyPos: [0, 0, 0] as [number, number, number], flyQuat: [0, 0, 0, 1] as [number, number, number, number] };
  const flat = new FlatScene(), view = new FlatView();
  flat.space(frames.scene);
  view.update(camera, frames, flat.spaces);
  const scene = new LightScene({ width: SIDE, height: SIDE, focalPx: FOCAL_PX }, visibleBands, valueOf(channelsOf(visibleBands)));
  for (const { address, at, radiusM } of worlds) {
    const watts = POINT * Math.PI * radiusM ** 2 * 4 * Math.PI, emitterId = scene.emitterId(address);
    scene.add({ kind: 'frame-point', address, emitterId, frame: 0, position: [...at], unitM: 1, radiusM, powerW: [watts, watts, watts] });
    if (solid.has(address)) scene.solidEmitters.add(emitterId);
  }
  const hits = createSurfaceHitGrid(SIDE, SIDE), met = new Set<number>(), awayM = -worlds[0]!.at[2];
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const way = [x + .5 - SIDE / 2, y + .5 - SIDE / 2, FOCAL_PX], size = Math.hypot(...way), along = awayM * way[2]! / size, under = ground ** 2 - (awayM ** 2 - along ** 2);
    if (under < 0) continue;
    met.add(y * SIDE + x);
    writeSurfaceHit(hits, x, y, { distanceM: along - Math.sqrt(under), normal: [0, 0, -1], emitterId: 0, emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [SENDS, SENDS, SENDS], transmission: [0, 0, 0] });
  }
  scene.surfaceHits = hits;
  const { radianceWm2Sr } = runGpuBinnedPicture(scene, { view });
  return { met, green: Array.from({ length: SIDE * SIDE }, (_, i) => radianceWm2Sr[3 * i + 1]!) };
}
const seen = ({ stands, awayM = AWAY, ground }: { stands: boolean; awayM?: number; ground?: number }) =>
  drawn([{ address: 'Earth', at: [0, 0, -awayM], radiusM: R }], new Set(stands ? ['Earth'] : []), ground);

it('never lays the far disc of a world over the ground that stands for it, nor round its rim', () => {
  const { met, green } = seen({ stands: true });
  expect(met.size).toBeGreaterThan(1000);
  green.forEach((sent, i) => { expect(sent).toBeCloseTo(met.has(i) ? SENDS : 0, 4); });
});

it('leaves the disc to a world that no solid stands for, and to one that is smaller than a pixel', () => {
  const alone = seen({ stands: false, ground: 0 });
  expect(alone.green[SIDE * SIDE / 2 + SIDE / 2]).toBeGreaterThan(POINT / 2);
  const far = seen({ stands: true, awayM: AWAY * 100, ground: 0 });
  expect(far.green.reduce((sum, sent) => sum + sent, 0)).toBeGreaterThan(0);
});

it('takes the point of each world that stands as a ball, and leaves it to the ninth in view', () => {
  const spaces = [{ frame: { unitPc: 1 / PC_PER_KM / 1000 }, emitters: Array.from({ length: 9 }, (_, k) => ({ address: 'world ' + k, positionM: [0, 0, 0], radiusM: k ? 10 - k / 2 : R, light: litBall([0, 0, 0], [1, 1, 1], R, [{ toward: [0, 0, -1], share: 1 }], [0, 0, -1]) })) }];
  const floats = Object.assign(new Float32Array(20), { 8: 1, 13: 1, 18: -1 }), view = { rows: { stride: 20, floats }, eye: () => [0, 0, -AWAY] };
  const seen = [{ scene: { spaces }, camera: { ...defaultCamera(SIDE, SIDE) } }, view] as unknown as Parameters<typeof standAsBalls>;
  expect(standAsBalls(...seen)).toEqual(Array.from({ length: 8 }, (_, k) => 'world ' + k));
  const near = drawn(Array.from({ length: 9 }, (_, k) => k ? { address: 'world ' + k, at: [(k - 4.5) * 400, -2200, -5000] as const, radiusM: 150 } : { address: 'world 0', at: [0, 0, -AWAY] as const, radiusM: R }), new Set(standAsBalls(...seen)));
  const { met, green } = near, beside = green.flatMap((sent, i) => met.has(i) || !(sent > 0) ? [] : [i]);
  for (const i of met) expect(green[i]).toBeCloseTo(SENDS, 4);
  expect(beside.length).toBeGreaterThan(0);
  // MEASURED here, a scene seen without a turn of the camera stands half a turn round on the screen
  const ninth = SIDE / 2 - FOCAL_PX * 3.5 * 400 / 5000;
  for (const i of beside) expect(Math.abs(i % SIDE + .5 - ninth)).toBeLessThan(2.5);
});

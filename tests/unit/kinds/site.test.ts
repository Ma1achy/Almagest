// The scene tool's site (tools/kinds/site.ts): the first sun stands where a scene asks, and the eye looks where it asks.
import { afterEach, expect, it, vi } from 'vitest';
import { hold } from '../../../src/photometric/body/living/relief';
import { defaultCamera, type CameraState } from '../../../src/core/camera';
import { bodyFrame } from '../../../src/photometric/body/frame';
import { systemFrames, twoSuns } from '../../../src/photometric/body/scene';
import { livingScene } from '../../../src/photometric/body/living/scenes';
import { flightFrames } from '../../../src/photometric/scene/frames';
import { FramesNow, seen } from '../../../src/engine/items';
import { onSite, type KindScene } from '../../../src/engine/scene';
import { worldOf } from '../../../src/engine/surface/frame';
import { Things } from '../../../src/engine/things';
import { greyBall, template } from '../../../src/kinds/template/index';
import { onWorld } from '../../../tools/kinds/site';
import { spotOn } from '../../../tools/ground/spots';
import { direction, finestLevel } from '../../../src/photometric/body/land/cube';
import { groundHeight, world } from '../../../src/photometric/body/land/relief';

it.each([[35, 250], [10, 40], [80, 180]])('sun %i degrees high, at %i', (heightDeg, azimuthDeg) => {
  const s: KindScene = { name: 'x', items: [onSite(0, [0, 0, 1], greyBall(1)), onSite(1, [2, 0, 1], greyBall(1)), onSite(2, [0, 0, 3], greyBall(1))], eye: [0, -8, 1], to: [0, 0, 1], fovDeg: 40, sun: { heightDeg, azimuthDeg } };
  const scene = twoSuns(), things = new Things(), camera = { ...defaultCamera(900, 600), focalLength_mm: undefined, ...onWorld(scene, 10, template, s, things) } as CameraState, frames = flightFrames(10, systemFrames(scene)), f = bodyFrame(scene, camera, frames, { channels: [[[.6, 1]], [[.5, 1]], [[.4, 1]]], z: 0 });
  const [a, east, high] = [...things.index.all()].map(e => seen(e, new FramesNow(camera, frames))!) as [ReturnType<typeof seen> & object, ReturnType<typeof seen> & object, ReturnType<typeof seen> & object];
  [0, 0, -8].forEach((x, i) => expect(a.at[i]).toBeCloseTo(x, 4)); [2, 0, -8].forEach((x, i) => expect(east.at[i]).toBeCloseTo(x, 4)); [0, -2, -8].forEach((x, i) => expect(high.at[i]).toBeCloseTo(x, 4));
  const row = worldOf(a, scene, f), n = f.order.length, sun = f.order.findIndex(b => b.id === 'sun a'), to = [0, 1, 2].map(i => f.pairs[(row * n + sun) * 4 + i]!), l = Math.hypot(...to), on = a.axes.map(e => e.reduce((q, x, i) => q + x * to[i]! / l, 0));
  expect(Math.asin(on[2]!) * 180 / Math.PI).toBeCloseTo(heightDeg, 2); expect((Math.atan2(on[0]!, on[1]!) * 180 / Math.PI + 360) % 360).toBeCloseTo(azimuthDeg, 2);
});
it('a scene says where its moon stands, and by night it lights the ground there', () => {
  const s = { name: 'x', items: [onSite(0, [0, 0, 1], greyBall(1))], eye: [0, -8, 1], to: [0, 0, 1], fovDeg: 40, sun: { heightDeg: -20, azimuthDeg: 218 }, moon: { heightDeg: 12.5, azimuthDeg: 38 } } as unknown as KindScene & { moon: { heightDeg: number; azimuthDeg: number } };
  const scene = livingScene('wet'), things = new Things(), camera = { ...defaultCamera(900, 600), focalLength_mm: undefined, ...onWorld(scene, 10, template, s, things) } as CameraState, frames = flightFrames(10, systemFrames(scene)), f = bodyFrame(scene, camera, frames, { channels: [[[0.6, 1]], [[0.55, 1]], [[0.45, 1]]], z: 0 });
  const a = seen([...things.index.all()][0]!, new FramesNow(camera, frames))!, eye = f.eyeKm[f.order.findIndex(b => b.id === 'moon')]!, l = Math.hypot(...eye), on = a.axes.map(e => e.reduce((q, x, i) => q + x * eye[i]! / l, 0));
  expect(Math.asin(on[2]!) * 180 / Math.PI).toBeCloseTo(12.5, 2); expect(Math.atan2(on[0]!, on[1]!) * 180 / Math.PI).toBeCloseTo(38, 2);
  expect(f.sourceRow.map(r => f.order[r]!.id)).toEqual(['moon', 'sun a']);
});
it('stands on dry, level ground where there is a sea, and says so when a spot named by hand lies under it', () => {
  const s = (more: object) => ({ name: 'x', items: [], eye: [0, -8, 1], to: [0, 0, 1], fovDeg: 40, sun: { heightDeg: 30, azimuthDeg: 218 }, maker: 'meadow', ...more }) as unknown as KindScene, scene = livingScene('wet');
  onWorld(scene, 10, template, s({}), new Things()); const { land, radiusM } = scene.spheres.find(x => x.id === 'world')!, { place, ...bare } = land!, high = groundHeight(world(bare, radiusM), finestLevel(radiusM))(direction(...place!.at)); expect(high).toBeGreaterThan(50); expect(high).toBeLessThan(700);
  expect(() => onWorld(livingScene('wet'), 10, template, s({ site: [0, 0.31, 0.27] }), new Things())).toThrow(/under the sea/); expect(() => onWorld(livingScene('wet'), 10, template, s({ site: [0, 0.31, 0.27], underWater: true }), new Things())).not.toThrow();
  expect(() => spotOn(bare, radiusM, true, [[0, 0, 1]])).toThrow(/No dry, level ground/);
}, 120000);
afterEach(() => { vi.unstubAllGlobals(); });
it('puts the eye at the same height whether the planet\'s map has come or not', () => {
  const s = { name: 'x', items: [], eye: [0, 0, 1.148], to: [20.3, 45.6, -1.5], fovDeg: 39.9, sun: { heightDeg: -20, azimuthDeg: 218 }, maker: 'bog', site: [4, 0.815677, -0.731512] } as unknown as KindScene;
  const far = () => Math.hypot(...onWorld(livingScene('wet'), 10, template, s, new Things()).place!.at.offset), there = far();
  // As in a browser, where a worker makes the map: two other planets push it out of what is held.
  for (const k of ['other', 'another']) hold(k, null as never); vi.stubGlobal('Worker', class {}); const waits = systemFrames(livingScene('wet')).solid.find(x => x.ground.id.endsWith('/world/ground'))!; expect(waits.height).toBeUndefined();
  const late = far(); console.log('eye over the globe', (there - waits.radius).toFixed(3), 'and without its map', (late - waits.radius).toFixed(3)); expect(late).toBe(there); expect(there - waits.radius).toBeGreaterThan(300);
}, 120000);

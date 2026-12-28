import { afterEach, expect, it, vi } from 'vitest';
import { hold } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { livingScene } from '../../../../../../src/kinds/land/planet/living/example';
import { defaultCamera, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import { systemFrames, twoSuns } from '../../../../../../src/engine/simulate/worlds/scene';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';
import { FramesNow } from '../../../../../../src/engine/render/camera/flight/frames-now';
import { seen } from '../../../../../../src/engine/run/things/items';
import { onSite, type KindScene } from '../../../../../../src/engine/run/things/scene';
import { Things } from '../../../../../../src/engine/run/things/index';
import { greyBall, template } from '../../../../../../src/kinds/shared/template/world';
import { onWorld } from '../../../../../../tools/measure/kinds/site';
import { spotOn } from '../../../../../../tools/studies/ground/spots';
import { direction, finestLevel } from '../../../../../../src/core/math/cube';
import { groundHeight, world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';


it.each([[35, 250], [10, 40], [80, 180]])('sun %i degrees high, at %i', (heightDeg, azimuthDeg) => {
  const s: KindScene = { name: 'x', items: [onSite(0, [0, 0, 1], greyBall(1)), onSite(1, [2, 0, 1], greyBall(1)), onSite(2, [0, 0, 3], greyBall(1))], eye: [0, -8, 1], to: [0, 0, 1], fovDeg: 40, sun: { heightDeg, azimuthDeg } };
  const scene = twoSuns(), things = new Things(), camera = { ...defaultCamera(900, 600), focalLength_mm: undefined, ...onWorld(scene, 10, template, s, things) } as CameraState, frames = flightFrames(10, systemFrames(scene));
  const [a, east, high] = [...things.index.all()].map(e => seen(e, new FramesNow(camera, frames))!) as [ReturnType<typeof seen> & object, ReturnType<typeof seen> & object, ReturnType<typeof seen> & object];
  [0, 0, -8].forEach((x, i) => expect(a.at[i]).toBeCloseTo(x, 4)); [2, 0, -8].forEach((x, i) => expect(east.at[i]).toBeCloseTo(x, 4)); [0, -2, -8].forEach((x, i) => expect(high.at[i]).toBeCloseTo(x, 4));
});
type SiteAsk = Parameters<typeof onWorld>[3];
it('stands on dry, level ground where there is a sea, and says so when a spot named by hand lies under it', () => {
  const s = (more: Partial<SiteAsk>): SiteAsk => ({ name: 'x', items: [], eye: [0, -8, 1], to: [0, 0, 1], fovDeg: 40, sun: { heightDeg: 30, azimuthDeg: 218 }, maker: 'meadow', ...more }), scene = livingScene('wet');
  onWorld(scene, 10, template, s({}), new Things()); const { land, radiusM } = scene.spheres.find(x => x.id === 'world')!, { place, ...bare } = land!, high = groundHeight(world(bare, radiusM), finestLevel(radiusM))(direction(...place!.at)); expect(high).toBeGreaterThan(50); expect(high).toBeLessThan(700);
  expect(() => onWorld(livingScene('wet'), 10, template, s({ site: [0, 0.31, 0.27] }), new Things())).toThrow(/under the sea/); expect(() => onWorld(livingScene('wet'), 10, template, s({ site: [0, 0.31, 0.27], underWater: true }), new Things())).not.toThrow();
  expect(() => spotOn(bare, radiusM, true, [[0, 0, 1]])).toThrow(/No dry, level ground/);
}, 120000);
afterEach(() => { vi.unstubAllGlobals(); });
it('puts the eye at the same height whether the planet\'s map has come or not', () => {
  const s: SiteAsk = { name: 'x', items: [], eye: [0, 0, 1.148], to: [20.3, 45.6, -1.5], fovDeg: 39.9, sun: { heightDeg: -20, azimuthDeg: 218 }, maker: 'bog', site: [4, 0.815677, -0.731512] };
  const far = () => Math.hypot(...onWorld(livingScene('wet'), 10, template, s, new Things()).place!.at.offset), there = far();
  for (const k of ['other', 'another']) hold(k, null as never); vi.stubGlobal('Worker', class {}); const waits = systemFrames(livingScene('wet')).solid.find(x => x.ground.id.endsWith('/world/ground'))!; expect(waits.height).toBeUndefined();
  const late = far(); console.log('eye over the globe', (there - waits.radius).toFixed(3), 'and without its map', (late - waits.radius).toFixed(3)); expect(late).toBe(there); expect(there - waits.radius).toBeGreaterThan(300);
}, 120000);

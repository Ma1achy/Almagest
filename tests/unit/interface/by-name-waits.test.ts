/**
 * Opening a place as a browser does it: there a planet's map comes from a worker, and only for a planet that is shown (living.ts `choose`). Until then its ground has no height. The other
 * tests have no Worker, so nothing ever waits in them.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keptOf } from '../../../src/makers/ground/kept';
import type { Maker } from '../../../src/makers/ground/makers';
import { hold, keyOf, waitsForMap } from '../../../src/kinds/planet/living/relief';
import { globe } from '../../../src/kinds/planet/living/globe';
import { systemFrames } from '../../../src/engine/body/scene';
import { namedPlace } from '../../../src/ui/by-name';
import { pagesCome } from './by-name';
import { rig } from './rig';

// Two maps are kept, and living places share one: two others push it out, so that each place waits for its own.
beforeEach(() => { vi.stubGlobal('Worker', class {}); for (const k of ['other', 'another']) hold(k, null as never); }); afterEach(() => { vi.unstubAllGlobals(); });
/** Over the land as the page knows it, m. */
function overLand(engine: ReturnType<typeof rig>['engine']): number {
  const at = engine.session.camera.place!.at, g = systemFrames(engine.system!).solid.find(x => x.ground.id.endsWith('/world/ground'))!; if (at.frame.id !== g.ground.id) return NaN;
  const l = Math.hypot(...at.offset); return l - g.radius - (g.height?.(at.offset.map(x => x / l) as [number, number, number]) ?? NaN);
}
it.each([['place-l-meadow', 'l-meadow'], ['place-mangrove', 'mangrove'], ['ground-valley', 'valley']] as const)('shows the world of %s first, and stands on its land when the map has come', async (id, maker: Maker) => {
  const { m, engine, run } = rig(720, 450); m.attach(engine); let there: boolean | undefined; void engine.openNamed(namedPlace(id)!).then(x => { there = x; });
  await vi.waitFor(() => expect(engine.system?.frame.id).toBe(id)); run(.2); await Promise.resolve();
  const w = engine.system!.spheres.find(s => s.id === 'world')!; expect(waitsForMap(w.land!, w.radiusM)).toBe(true); expect(there).toBeUndefined();
  // Shown, from high over it: the renderer asks for the map of what it draws.
  expect(engine.over(engine.sphere('world')!).height).toBeGreaterThan(2e4); expect(engine.over(engine.sphere('world')!).height).toBeLessThan(4e4);
  hold(keyOf(w.land!.planet!, w.radiusM), globe(w.land!.planet!, w.radiusM)); run(.2); await Promise.resolve(); expect(there).toBeUndefined();
  // Then come the pages of its ground, which alone say its heights.
  pagesCome(id); run(.2); await vi.waitFor(() => expect(there).toBe(true));
  // The eye of the old picture, over the level of the place: these pages are flat.
  expect(overLand(engine)).toBeCloseTo(keptOf(maker).eye[2], 1);
}, 200000);
it('gives the place up when another scene is opened while its ground is coming', async () => {
  const { m, engine, run } = rig(720, 450); m.attach(engine); let there: boolean | undefined; void engine.openNamed(namedPlace('place-p-oakwood')!).then(x => { there = x; });
  await vi.waitFor(() => expect(engine.system?.frame.id).toBe('place-p-oakwood')); engine.loadScene('two-suns'); run(.2); await vi.waitFor(() => expect(there).toBe(false)); expect(engine.system!.frame.id).toBe('two-suns');
});

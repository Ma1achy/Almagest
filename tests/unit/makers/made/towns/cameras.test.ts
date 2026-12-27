/**
 * The cameras of the old places as the page itself puts them, which knows no height of the land before its map has come: each must stand over the land that the makers then raise there.
 * A few by default; OLD_CAMERAS=1 for every building, street and imagined place, some minutes.
 */
import { afterEach, expect, it, vi } from 'vitest';
import type { V3 } from '../../../../../src/core/light/sunlight';
import { ALIENS, alienSoon, oldView, type AlienId } from '../../../../../src/makers/alien/places/index';
import { deepAt } from '../../../../../src/makers/ground/makers';
import '../../../../../src/makers/alien/ossar/code';
import { alienCamera, alienWorld } from '../../../../../src/makers/alien/places/worlds';
import { AGE_CASTS, ELSE_CASTS, ageCamera, ageWorld } from '../../../../../src/makers/fauna/cast/worlds';
import { WORKS, type WorkId } from '../../../../../src/makers/made/works/index';
import { workNamed, workStage } from '../../../../../src/makers/made/works/stage';
import { finestLevel } from '../../../../../src/core/math/cube';
import { groundHeight, world } from '../../../../../src/kinds/planet/land/ground/relief';
import { livingSphere, systemFrames, type BodyScene } from '../../../../../src/engine/worlds/scene';
import { convertVector } from '../../../../../src/core/camera/frames';

const ALL = !!process.env.OLD_CAMERAS, page = <T>(f: () => T): T => { vi.stubGlobal('Worker', class {}); try { return f(); } finally { vi.unstubAllGlobals(); } };
afterEach(() => { vi.unstubAllGlobals(); });
/** How far over the land a point is, m; `at`: from the world's middle, on the axes that turn with it. */
function over(scene: BodyScene, at: V3): number {
  const ball = scene.spheres.find(s => s.id === 'world')!, l = Math.hypot(...at);
  return l - ball.radiusM - (ball.land ? groundHeight(world(ball.land, ball.radiusM), finestLevel(ball.radiusM))(at.map(x => x / l) as V3) : 0);
}
it('buildings and streets', () => {
  for (const id of ALL ? WORKS : ['b-cottage', 'b-light', 'a-village'] as WorkId[]) {
    const scene = page(() => workStage(workNamed(`work ${id}`)!, livingSphere)), ball = scene.spheres.find(s => s.id === 'world')!, g = systemFrames(scene).solid.find(s => s.ground.id.endsWith('/world/ground'))!;
    const h = over(scene, [...convertVector(scene.look!.eye.map((x, i) => x - ball.position[i]!) as V3, scene.frame, g.ground)] as V3);
    // A shop's camera may stand on a stair or in a boat, none in the air. The towns' old pictures were made from a hill or from the air, the highest from 590 m.
    expect(h, id).toBeGreaterThan(0.2); expect(h, id).toBeLessThan(id.startsWith('t-') ? 600 : 60);
  }
}, 1_800_000);
it('imagined places', async () => {
  for (const id of ALL ? ALIENS : ['slake', 'latch-door', 'folk-seat', 'folk-swing', 'isle-below', 'isle-air'] as AlienId[]) {
    await alienSoon(id);
    const [scene, c] = page(() => { const s = alienWorld({ id }); return [s, alienCamera(s, { id })] as const; });
    const h = over(scene, [...c.place!.at.offset] as V3), [x, y, z] = oldView({ id }).eye, deep = h > 0 ? 0 : deepAt(id, [x, y])?.[0] ?? 0;
    // Its maker put this eye 0.05 m over the sea where its own land is 0.33 m high. No picture of it was kept.
    if (id === 'isle-line') { expect(z).toBeCloseTo(0.05, 3); expect(h).toBeCloseTo(-0.284, 2); continue; }
    // Under water where its picture is: over the bed. The land counts water as its surface.
    if (h <= 0) expect(z, id).toBeLessThan(0); expect(h + deep, id).toBeGreaterThan(0);
  }
}, 7_200_000);
it('places of the old ages', () => {
  for (const c of ALL ? [...AGE_CASTS, ...ELSE_CASTS] : ['hell-creek', 'jehol-lake'] as const) { const [scene, seen] = page(() => { const s = ageWorld(c); return [s, ageCamera(s, c)] as const; }); expect(over(scene, [...seen.place!.at.offset] as V3), c).toBeGreaterThan(0); }
}, 1_800_000);

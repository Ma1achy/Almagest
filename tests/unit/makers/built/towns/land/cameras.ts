import { casesInPart } from '../../../cases';
import { valueOf } from '../../../../names/value';
import { afterEach, expect, it, vi } from 'vitest';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';
import { ALIENS, alienSoon, oldView } from '../../../../../../src/makers/life/alien/sites/index';
import { deepAt } from '../../../../../../src/makers/land/local-ground/makers';
import '../../../../../../src/makers/life/alien/ossar/code';
import { alienCamera, alienWorld } from '../../../../../../src/session/worlds/design/alien-worlds';
import { AGE_CASTS, ELSE_CASTS, ageCamera, ageWorld } from '../../../../../../src/ui/search/cast-worlds';
import { WORKS } from '../../../../../../src/makers/built/towns/scenes/index';
import { workNamed, workStage } from '../../../../../../src/session/worlds/works-stage';
import { finestLevel } from '../../../../../../src/core/math/geometry/cube';
import { groundHeight, world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { livingSphere, systemFrames, type BodyScene } from '../../../../../../src/engine/simulate/worlds/scene';
import { convertVector } from '../../../../../../src/core/physics/frames/coordinates';

const ALL = !!process.env.OLD_CAMERAS, page = <T>(f: () => T): T => { vi.stubGlobal('Worker', class {}); try { return f(); } finally { vi.unstubAllGlobals(); } };
afterEach(() => { vi.unstubAllGlobals(); });
function over(scene: BodyScene, at: Vector3): number {
  const ball = scene.spheres.find(s => s.id === 'world')!, l = Math.hypot(...at);
  return l - ball.radiusM - (ball.land ? groundHeight(world(ball.land, ball.radiusM), finestLevel(ball.radiusM))(at.map(x => x / l) as Vector3) : 0);
}

export function workCameras(url: string): void {
  const files = import.meta.glob('./parts/cameras/works/*.test.ts');
  for (const id of casesInPart(WORKS, files, url)) {
    const quick = ['b-cottage', 'b-light', 'a-village'].includes(id);
    it.runIf(ALL || quick)(`buildings and streets > ${id}`, () => {
      const scene = page(() => workStage(workNamed(`work ${id}`)!, livingSphere)), ball = scene.spheres.find(s => s.id === 'world')!, g = systemFrames(scene).solid.find(s => s.ground.id.endsWith('/world/ground'))!;
      const h = over(scene, [...convertVector(scene.look!.eye.map((x, i) => x - ball.position[i]!) as Vector3, scene.frame, g.ground)] as Vector3);
      // source: cloud/architecture. A shop's camera may stand on a stair or in a boat, none in the air. The towns' old pictures were made from a hill or from the air, the highest from 590 m.
      expect(h, id).toBeGreaterThan(0.2); expect(h, id).toBeLessThan(id.startsWith('t-') ? 600 : 60);
    }, 1_800_000);
  }
}

export function imaginedCameras(url: string): void {
  const files = import.meta.glob('./parts/cameras/places/*.test.ts');
  for (const id of casesInPart(ALIENS, files, url)) {
    const quick = ['slake', 'latch-door', 'folk-seat', 'folk-swing', 'isle-below', 'isle-air'].includes(id);
    it.runIf(ALL || quick)(`imagined places > ${id}`, async () => {
      valueOf(await alienSoon(id));
      const [scene, c] = page(() => { const s = alienWorld({ id }); return [s, alienCamera(s, { id })] as const; });
      const h = over(scene, [...c.place!.at.offset] as Vector3), [x, y, z] = oldView({ id }).eye, deep = h > 0 ? 0 : deepAt(id, [x, y])?.[0] ?? 0;
      // source: isle-line. Its maker put this eye 0.05 m over the sea beside a 0.31 m ledge; DEEPEST = 25 (commits bb6e62562, 79cf5bd42) samples at 6.43 mm texels. No picture of it was kept.
      if (id === 'isle-line') { expect(z).toBeCloseTo(0.05, 3); expect(h).toBeCloseTo(-0.261, 2); return; }
      if (h <= 0) expect(z, id).toBeLessThan(0); expect(h + deep, id).toBeGreaterThan(0);
    }, 7_200_000);
  }
}

export function ageCameras(): void {
  const ages = ALL ? [...AGE_CASTS, ...ELSE_CASTS] : ['hell-creek', 'jehol-lake'] as const;
  it.each(ages)('places of the old ages > %s', age => {
    const [scene, seen] = page(() => {
      const scene = valueOf(ageWorld(age));
      return [scene, ageCamera(scene, age)] as const;
    });
    expect(over(scene, [...seen.place!.at.offset] as Vector3), age).toBeGreaterThan(0);
  }, 1_800_000);
}

import { add, scale, type Vector3 } from '../../../core/math/vec';
import type { OpenWorld, WorldAsk } from '../../../engine/render/level/open-world';
import { sunsOver, sunWm2 } from '../../../engine/render/level/suns';
import { isSystemStar } from '../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import type { BodyScene, Sphere } from '../../../engine/simulate/worlds/scene';
import { steadyBlocks } from '../../../engine/render/picture/steady-blocks';
import { SEEN } from '../../../makers/built/made/bright';
import type { RingWorldSpace } from './part';
import { ringWorldRows } from './rows';

interface RingWorldCell extends Cell { readonly scene: BodyScene; readonly sphere: Sphere }

export function ringWorlds(): OpenWorld {
  const steady = steadyBlocks();
  return {
    roots: ['ring-world'],
    levels({ request }: WorldAsk): Record<string, WorldLevel<Cell>> {
      if (!request.pictureBands) return {};
      const whole: WorldLevel<RingWorldCell> = {
        *here(star) {
          const scene = isSystemStar(star) ? star.materialize()?.scene : undefined;
          for (const sphere of scene?.spheres ?? []) if (sphere.ringWorld) yield { address: [star.address, sphere.id, 'ring-world'].join('/'), scene: scene!, sphere };
        },
        size: ({ sphere }) => ({ distanceM: 0, radiusM: sphere.ringWorld!.radiusM, errorM: 0 }),
        children: () => [],
        flat({ address, scene, sphere }, _, out) {
          const ring = sphere.ringWorld!;
          const suns = sunsOver(scene, scene.frame, scene.frame).map(sun => ({ way: sun.way, wm2: sunWm2(sun, SEEN, [1, 1, 1]) }));
          const { data, points, light } = ringWorldRows(ring, suns), [x, y, z] = ring.middle;
          const middle = add(add(scale(ring.axes[0], x), scale(ring.axes[1], y)), scale(ring.axes[2], z)) as Vector3;
          const seen = { address, middle, reachM: Math.hypot(ring.radiusM, 0.5 * ring.wideM), rows: { ...steady(address + '/rows', data), points, light } };
          const space = out.spaces[out.space(scene.frame)]! as Partial<RingWorldSpace>;
          if (space.ringWorlds) space.ringWorlds.push(seen);
          else Object.assign(space, { ringWorlds: [seen] });
        },
      };
      return { 'ring-world': whole };
    },
  };
}

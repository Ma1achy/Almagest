import { scale, unit, type Vector3 } from '../../../core/math/vec';
import type { OpenWorld, WorldAsk } from '../../../engine/render/level/open-world';
import { isSystemStar } from '../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import type { BodyScene, Sphere } from '../../../engine/simulate/worlds/scene';
import { steadyBlocks } from '../../../engine/render/picture/steady-blocks';
import { studioWall } from '../../../makers/built/made/bright';
import type { StudioSpace } from './part';
import { WALL_M } from './wall';

interface StudioCell extends Cell { readonly scene: BodyScene; readonly sphere: Sphere }

export function studios(): OpenWorld {
  const steady = steadyBlocks();
  return {
    roots: ['studio'],
    levels({ request }: WorldAsk): Record<string, WorldLevel<Cell>> {
      const bands = request.pictureBands;
      if (!bands) return {};
      const walls: WorldLevel<StudioCell> = {
        *here(star) {
          const scene = isSystemStar(star) ? star.materialize()?.scene : undefined;
          for (const sphere of scene?.spheres ?? []) if (sphere.studio) yield { address: [star.address, sphere.id, 'studio'].join('/'), scene: scene!, sphere };
        },
        size: () => ({ distanceM: 0, radiusM: WALL_M, errorM: 0 }),
        children: () => [],
        flat({ address, scene, sphere }, _, out) {
          const up = unit(scale(sphere.position, -1) as Vector3), data = Float32Array.from([...studioWall(sphere.studio!, bands), 0, ...up, 0]);
          const seen = { address, rows: { ...steady(address + '/rows', data), points: [], light: [0] } };
          const space = out.spaces[out.space(scene.frame)]! as Partial<StudioSpace>;
          if (space.studios) space.studios.push(seen);
          else Object.assign(space, { studios: [seen] });
        },
      };
      return { studio: walls };
    },
  };
}

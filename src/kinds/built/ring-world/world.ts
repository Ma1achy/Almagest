import { add, scale, type Vector3 } from '../../../core/math/vec';
import type { OpenWorld, WorldAsk } from '../../../engine/render/level/open-world';
import { sunsOver, sunWm2 } from '../../../engine/render/level/suns';
import type { GroundBody } from '../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import { steadyBlocks } from '../../../engine/render/picture/steady-blocks';
import type { RingWorldSpace } from './part';
import { ringWorldRows } from './rows';

interface RingWorldCell extends Cell { readonly body: GroundBody }

export function ringWorlds(): OpenWorld {
  const steady = steadyBlocks();
  return {
    roots: ['ring-world'],
    begin() {},
    news: () => false,
    late: [],
    faults: [],
    levels({ request, bodies, systems }: WorldAsk): Record<string, WorldLevel<Cell>> {
      const bands = request.pictureBands;
      if (!bands) return {};
      const whole: WorldLevel<RingWorldCell, GroundBody> = {
        *here(body) { if (body.sphere.ringWorld && !body.ring) yield { address: body.address + '/ring-world', body }; },
        size: ({ body: { sphere } }) => ({ distanceM: 0, radiusM: sphere.ringWorld!.radiusM, errorM: 0 }),
        children: () => [],
        flat({ address, body: { sphere, system } }, _, out) {
          const scene = systems?.get(system.id)?.scene ?? bodies, ring = sphere.ringWorld!;
          if (!scene) return;
          const suns = sunsOver(scene, system, system).map(sun => ({ way: sun.way, wm2: sunWm2(sun, bands, [1, 1, 1]) }));
          const { data, points, light } = ringWorldRows(ring, bands, suns), [x, y, z] = ring.middle;
          const middle = add(add(scale(ring.axes[0], x), scale(ring.axes[1], y)), scale(ring.axes[2], z)) as Vector3;
          const seen = { address, middle, reachM: Math.hypot(ring.radiusM, 0.5 * ring.wideM), rows: { ...steady(address + '/rows', data), points, light } };
          const space = out.spaces[out.space(system)]! as Partial<RingWorldSpace>;
          if (space.ringWorlds) space.ringWorlds.push(seen);
          else Object.assign(space, { ringWorlds: [seen] });
        },
      };
      return { 'ring-world': whole };
    },
  };
}

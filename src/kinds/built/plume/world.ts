import { add, scale, type Vector3 } from '../../../core/math/vec';
import type { OpenWorld, WorldAsk } from '../../../engine/render/level/open-world';
import { sunsOver, sunWm2 } from '../../../engine/render/level/suns';
import { isSystemStar } from '../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import { steadyBlocks } from '../../../engine/render/picture/steady-blocks';
import { fireFrame, type BodyScene, type Fire } from '../../../engine/simulate/worlds/scene';
import type { LampSpace, NearLamp } from '../../../engine/render/light/near-lamps';
import { glowOf } from '../../../makers/built/made/bright';
import { glowK } from '../../../makers/built/made/plumes/plume';
import type { FlameSpace } from '../../../engine/render/volume/clouds/live';
import { flameOf } from './flames';
import type { PlumeSpace, SeenPlume } from './part';
import { plumeRows } from './rows';

interface FireCell extends Cell { readonly scene: BodyScene; readonly fire: Fire }

export function plumes(): OpenWorld {
  const steady = steadyBlocks();
  return {
    roots: ['plume'],
    levels({ request }: WorldAsk): Record<string, WorldLevel<Cell>> {
      const bands = request.pictureBands;
      if (!bands) return {};
      const burning: WorldLevel<FireCell> = {
        *here(star) {
          const scene = isSystemStar(star) ? star.materialize()?.scene : undefined;
          for (const fire of scene?.fires ?? []) yield { address: [star.address, fire.on, 'plume', fire.id].join('/'), scene: scene!, fire };
        },
        size: ({ fire }) => ({ distanceM: 0, radiusM: Math.max(...fire.plumes.map(({ longM }) => longM)), errorM: 0 }),
        children: () => [],
        flat({ address, scene, fire }, _, out) {
          const frame = fireFrame(scene, fire);
          if (!frame) return;
          const suns = sunsOver(scene, scene.frame, frame).map(sun => ({ way: sun.way, wm2: sunWm2(sun, bands, [1, 1, 1]) }));
          const space = out.spaces[out.space(frame)]! as Partial<PlumeSpace & LampSpace & FlameSpace>;
          const seen = fire.plumes.map((plume, i): SeenPlume => {
            const own = `${address}/${i}`, { data, points, light } = plumeRows(plume, suns, bands);
            return { address: own, middleM: add(plume.at, scale(plume.dir, plume.longM / 2)) as Vector3, reachM: Math.hypot(plume.longM / 2, plume.wideM), rows: { ...steady(own + '/rows', data), points, light } };
          });
          const lamps = fire.plumes.filter(({ klm }) => klm > 0).map((plume): NearLamp => ({ positionM: add(plume.at, scale(plume.dir, plume.litM)) as Vector3, radiusM: plume.allM,
            nmgyAt1M: glowOf(plume.klm / (4 * Math.PI), glowK(plume), bands) }));
          const flames = fire.plumes.flatMap(plume => flameOf(plume) ?? []);
          if (space.flames) space.flames.push(...flames);
          else Object.assign(space, { flames });
          if (space.nearLamps) space.nearLamps.push(...lamps);
          else Object.assign(space, { nearLamps: lamps });
          if (space.plumes) space.plumes.push(...seen);
          else Object.assign(space, { plumes: seen });
        },
      };
      return { plume: burning };
    },
  };
}

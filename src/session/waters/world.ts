import { openWaterWorld } from '../../engine/render/waters/world';
import type { OpenWorld, WorldHost } from '../../engine/render/level/open-world';
import { Underlay } from '../../kinds/land/planet/land/ground/under';

export const waterWorld = (host: WorldHost): Promise<OpenWorld> => openWaterWorld(
  host, slots => new Underlay(slots),
  asked => import('./light').then(({ openWaterLight }) => openWaterLight(host.take, asked)),
);

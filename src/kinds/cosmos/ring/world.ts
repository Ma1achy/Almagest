import type { OpenWorld, WorldHost } from '../../../engine/render/level/open-world';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import { channelsOf } from '../../../engine/render/picture/bands';
import { pictureMode } from '../../../engine/render/picture/mode';
import { attachRingLight } from '../../../engine/render/volume/scene/bodies';
import type { AnswerFault } from '../../../universe/address/faces';
import { RingLights } from './light';

/** Gives the light picture the rings of worlds whose systems stand in it. It draws nothing of its own. */
export function ringWorld(host: WorldHost): OpenWorld {
  const lights = new RingLights(host), faults: string[] = [];
  const tell = (fault: AnswerFault) => { const said = JSON.stringify(fault); if (!faults.includes(said)) faults.push(said); };
  return {
    roots: [],
    begin() { lights.begin(); faults.length = 0; },
    get faults() { return faults; },
    levels({ request }): Record<string, WorldLevel<Cell>> {
      if (!pictureMode(request.debug.system) || !request.pictureBands) return {};
      const channels = channelsOf(request.pictureBands);
      if (!channels.ok) { tell(channels.error); return {}; }
      const none: WorldLevel<Cell> = { here: () => [], size: () => ({ radiusM: 0, distanceM: 1, errorM: 0 }), children: () => [], flat: () => {} };
      return { 'rings/light': attachRingLight(none, lights.collect(request, channels.value, tell)) };
    },
  };
}

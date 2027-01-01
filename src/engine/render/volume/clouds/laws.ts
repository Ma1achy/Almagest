import bindings from './bindings.wgsl?raw';
import configWgsl from './config.wgsl?raw';
import pagesWgsl from './pages.wgsl?raw';
import voxelsWgsl from './voxels.wgsl?raw';
import puffsWgsl from './puffs.wgsl?raw';
import reliefWgsl from './relief.wgsl?raw';
import fogWgsl from './fog.wgsl?raw';
import walkWgsl from './walk.wgsl?raw';
import sunvolWgsl from './sunvol.wgsl?raw';
import groundWgsl from './ground.wgsl?raw';
import giverWgsl from './giver.wgsl?raw';
import steamWgsl from './steam/giver.wgsl?raw';

export function cloudGiverCode(storage = bindings) {
  return [
    storage, configWgsl,
    pagesWgsl,
    voxelsWgsl,
    puffsWgsl,
    reliefWgsl,
    fogWgsl,
    walkWgsl,
    sunvolWgsl,
    groundWgsl,
    giverWgsl,
  ].join('\n');
}

export const steamGiverCode = (storage: string) => [storage, configWgsl, voxelsWgsl, puffsWgsl, walkWgsl, steamWgsl].join('\n');

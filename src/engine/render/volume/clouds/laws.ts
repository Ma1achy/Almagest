import bindings from './bindings.wgsl?raw';
import configWgsl from './config.wgsl?raw';
import pagesWgsl from './pages.wgsl?raw';
import voxelsWgsl from './voxels.wgsl?raw';
import reliefWgsl from './relief.wgsl?raw';
import fogWgsl from './fog.wgsl?raw';
import sunvolWgsl from './sunvol.wgsl?raw';
import groundWgsl from './ground.wgsl?raw';
import giverWgsl from './giver.wgsl?raw';

export function cloudGiverCode(storage = bindings) {
  return [
    storage, configWgsl,
    pagesWgsl,
    voxelsWgsl,
    reliefWgsl,
    fogWgsl,
    sunvolWgsl,
    groundWgsl,
    giverWgsl,
  ].join('\n');
}

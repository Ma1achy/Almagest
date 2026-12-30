import motionLaw from '../../../makers/shared/motion/law.wgsl?raw';
import particleLaw from '../../simulate/particles/law.wgsl?raw';
import particleHeat from '../../simulate/particles/thermal.wgsl?raw';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import deform from './deform.wgsl?raw';
import rasterRaw from './raster.wgsl?raw';
import blurRaw from './blur.wgsl?raw';

export function deformCode(): string {
  return resolveWgslModule('engine/render/motion/deform.wgsl', {
    'engine/render/motion/deform.wgsl': deform, 'makers/shared/motion/law.wgsl': motionLaw,
    'engine/simulate/particles/law.wgsl': particleLaw, 'engine/simulate/particles/thermal.wgsl': particleHeat,
  });
}

export function rasterCode(): string {
  return rasterRaw;
}

export function blurCode(): string {
  return blurRaw;
}

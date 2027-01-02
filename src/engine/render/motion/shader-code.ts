import motionLaw from '../../../makers/shared/motion/law.wgsl?raw';
import particleLaw from '../../simulate/particles/law.wgsl?raw';
import particleHeat from '../../simulate/particles/thermal.wgsl?raw';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import falloff from '../../../core/physics/light/falloff.wgsl?raw';
import deform from './mesh/deform.wgsl?raw';
import schlick from '../../../core/physics/light/schlick.wgsl?raw';
import rasterRaw from './mesh/raster.wgsl?raw';
import blurRaw from './blur.wgsl?raw';

export function deformCode(): string {
  return resolveWgslModule('engine/render/motion/mesh/deform.wgsl', {
    'engine/render/motion/mesh/deform.wgsl': deform, 'makers/shared/motion/law.wgsl': motionLaw,
    'core/physics/light/falloff.wgsl': falloff,
    'engine/simulate/particles/law.wgsl': particleLaw, 'engine/simulate/particles/thermal.wgsl': particleHeat,
  });
}

export function rasterCode(): string {
  return schlick + rasterRaw;
}

export function blurCode(): string {
  return blurRaw;
}

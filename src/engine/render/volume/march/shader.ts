import flat from '../../debug-picture/pass.wgsl?raw';
import falloff from '../../../../core/physics/light/falloff.wgsl?raw';
import phase from '../../shaders/phase.wgsl?raw';
import { airLaws } from '../air/laws';
import box from './box.wgsl?raw';
import types from './types.wgsl?raw';
import air from './air.wgsl?raw';
import { cloudInterval } from './interval';
import noise from './noise.wgsl?raw';
import unpaired from './sky-none.wgsl?raw';
import light from './light.wgsl?raw';
import march from './march.wgsl?raw';
import pass from './pass.wgsl?raw';
import sweep from './sweep.wgsl?raw';

const boundRegion = `fn cloudRegion(index: u32, eyeKm: vec3f, ray: vec3f, atKm: f32) -> CloudRegion {
  let bound = volumeBounds[index];
  let identity = mat3x3f(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0));
  var region: CloudRegion;
  region.cfg = bound.recordFirst;
  region.axes = identity;
  region.endKm = 1e30;
  region.present = (bound.flags & VOL_FLAG_PORTED_SKY) != 0u;
  return region;
}`;

const surfaceInterval = cloudInterval.map(source => source
  .replace('// #place cloud_surface', `let bound = volumeBounds[segment.bound];
  let cfg = bound.recordFirst;
  let surface = (bound.flags & VOL_FLAG_PORTED_SKY) != 0u && giverHasSurface(cfg);
  if (surface) {
    shadeGround = true;
    let relief = giverSurfaceHit(cfg, p0, d, 0.0, min(farKm, segment.limitKm - dist), pxRad);
    if (relief >= 0.0) { hitG = vec2f(1.0, relief); }
  }`)
  .replace('// #place cloud_ground', `if (surface) {
        g = ground_shade4(base, cfg, gp, d, max((dist + hitG.y) * pxRad, 0.004));
      } else`));

function volumeLaws(mediumWgsl: string, skyGiverWgsl?: string) {
  const medium = skyGiverWgsl ? [skyGiverWgsl, unpaired] : [mediumWgsl];
  return [phase, falloff, types, box, ...airLaws, noise, ...medium, light];
}

export function volumeMarchCode(mediumWgsl: string, skyGiverWgsl?: string) {
  const interval = skyGiverWgsl ? [...surfaceInterval, boundRegion] : [air];
  return [...volumeLaws(mediumWgsl, skyGiverWgsl), ...interval, march].join('\n');
}

export function volumeCode(mediumWgsl: string, skyGiverWgsl?: string) {
  return [flat, volumeMarchCode(mediumWgsl, skyGiverWgsl), pass].join('\n');
}

export function volumeSweepCode(mediumWgsl: string, skyGiverWgsl?: string) {
  return [...volumeLaws(mediumWgsl, skyGiverWgsl), sweep].join('\n');
}

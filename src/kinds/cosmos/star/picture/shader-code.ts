import erfWgsl from '../../../../core/math/integration/erf.wgsl?raw';
import rayStepWgsl from '../../../../core/math/integration/ray-step.wgsl?raw';
import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import netBuildWgsl from '../../../../engine/render/nebulae/net/build.wgsl?raw';
import netPassWgsl from '../../../../engine/render/nebulae/net/pass.wgsl?raw';
import srgbWgsl from '../../../../engine/render/shaders/srgb.wgsl?raw';
import noiseWgsl from '../../../../engine/render/shaders/star-noise.wgsl?raw';
import cellsWgsl from '../cells.wgsl?raw';
import curvesWgsl from '../corona/curves.wgsl?raw';
import coronaWgsl from '../corona/index.wgsl?raw';
import keepWgsl from '../corona/threads/keep.wgsl?raw';
import threadsWgsl from '../corona/threads/pass.wgsl?raw';
import fedStarWgsl from '../feeding/fed-star.wgsl?raw';
import feedingWgsl from '../feeding/index.wgsl?raw';
import gasWgsl from '../gas/star.wgsl?raw';
import giantWgsl from '../giant/index.wgsl?raw';
import giantRayWgsl from '../giant/ray.wgsl?raw';
import neutronWgsl from '../neutron/index.wgsl?raw';
import windWgsl from '../neutron/pulsar-wind.wgsl?raw';
import hydrogenWgsl from '../sun/hydrogen.wgsl?raw';
import sunWgsl from '../sun/index.wgsl?raw';
import surfaceWgsl from '../sun/surface.wgsl?raw';
import { RESOLVED_DISC_PX } from './pack';
import composeWgsl from './compose.wgsl?raw';
import overWgsl from './over.wgsl?raw';
import presentWgsl from './present.wgsl?raw';
import starLifeWgsl from './star-life.wgsl?raw';

const adaptCorona = (code: string): string => code
  .replace(/@group\(0\)\s*@binding\(21\)\s*var\s+hole_seen\s*:\s*texture_2d<u32>;/g, '')
  .replace(/\bco_threads\(id\)/g, 'select(vec3f(0.0), co_threads(id), sc_has_threads)');

// source: OURS, a star kernel holds the looks its stars have; every look together took over 7 GB to build in software
export function starComposeCode(looks = 0xffffffff): string {
  const adaptedSurface = surfaceWgsl.replace(/\bsun_poles\[(\w+)\]/g, 'sun_row(SUN_FIRST + $1)');
  const adaptedHydrogen = hydrogenWgsl.replace(/\bsun_proms\[i\]/g, 'sun_prom(i)');
  return [
    latticeWgsl,
    erfWgsl,
    rayStepWgsl,
    srgbWgsl,
    noiseWgsl,
    cellsWgsl,
    `const SC_DISC_PX: f32 = ${RESOLVED_DISC_PX};`,
    `const SC_LOOKS: u32 = ${looks >>> 0}u;`,
    composeWgsl,
    starLifeWgsl,
    adaptedSurface,
    adaptedHydrogen,
    sunWgsl,
    adaptCorona(coronaWgsl),
    giantRayWgsl,
    giantWgsl,
    gasWgsl,
    neutronWgsl,
    windWgsl,
    feedingWgsl,
    fedStarWgsl,
    netPassWgsl,
  ].join('\n');
}

export function starThreadCode(): string {
  return [erfWgsl, curvesWgsl, threadsWgsl].join('\n');
}

export function starKeepCode(): string {
  return keepWgsl;
}

export function starOverCode(): string {
  return overWgsl;
}

export function starNetBuildCode(): string {
  return netBuildWgsl;
}

export function starPresentCode(): string {
  return [srgbWgsl, presentWgsl].join('\n');
}

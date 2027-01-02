import { broken } from '../../../../../src/core/result';
import { resolveWgslImports } from '../../../../../src/engine/render/gpu/wgsl-imports.mjs';
import latticeWgsl from '../../../../../src/core/random/lattice.wgsl?raw';
import hapkeWgsl from '../../../../../src/core/physics/matter/hapke.wgsl?raw';
import fresnelWgsl from '../../../../../src/core/physics/light/fresnel.wgsl?raw';
import phaseWgsl from '../../../../../src/engine/render/shaders/phase.wgsl?raw';
import srgbWgsl from '../../../../../src/engine/render/shaders/srgb.wgsl?raw';
import noiseWgsl from './noise.wgsl?raw';
import photoLawsWgsl from './photo-laws.wgsl?raw';
import atlasWgsl from './atlas.wgsl?raw';
import reliefWgsl from './relief.wgsl?raw';
import cliffWgsl from './cliff.wgsl?raw';
import wallWgsl from './wall.wgsl?raw';
import stonesWgsl from './stones.wgsl?raw';
import coverWgsl from './cover.wgsl?raw';
import coreWgsl from './core.wgsl?raw';
import coneWgsl from './cone.wgsl?raw';
import traceWgsl from './trace.wgsl?raw';
import blitWgsl from './blit.wgsl?raw';

const GROUND_WGSL_SOURCES: Readonly<Record<string, string>> = {
  'src/core/random/lattice.wgsl': latticeWgsl,
  'src/core/physics/matter/hapke.wgsl': hapkeWgsl,
  'src/core/physics/light/fresnel.wgsl': fresnelWgsl,
  'src/engine/render/shaders/phase.wgsl': phaseWgsl,
  'src/engine/render/shaders/srgb.wgsl': srgbWgsl,
  'src/engine/render/ground/noise.wgsl': noiseWgsl,
  'src/engine/render/ground/photo-laws.wgsl': photoLawsWgsl,
  'src/engine/render/ground/atlas.wgsl': atlasWgsl,
  'src/engine/render/ground/relief.wgsl': reliefWgsl,
  'src/engine/render/ground/cliff.wgsl': cliffWgsl,
  'src/engine/render/ground/wall.wgsl': wallWgsl,
  'src/engine/render/ground/stones.wgsl': stonesWgsl,
  'src/engine/render/ground/cover.wgsl': coverWgsl,
  'src/engine/render/ground/core.wgsl': coreWgsl,
  'src/engine/render/ground/cone.wgsl': coneWgsl,
  'src/engine/render/ground/trace.wgsl': traceWgsl,
  'src/engine/render/ground/blit.wgsl': blitWgsl,
};

function readGroundWgsl(path: string): string {
  const source = GROUND_WGSL_SOURCES[path];
  if (source === undefined) return broken(`Missing ground WGSL module ${path}`);
  return source;
}

export const groundConeCode = (): string => resolveWgslImports('src/engine/render/ground/cone.wgsl', readGroundWgsl);
export const groundTraceCode = (): string => resolveWgslImports('src/engine/render/ground/trace.wgsl', readGroundWgsl);
export const groundBlitCode = (): string => resolveWgslImports('src/engine/render/ground/blit.wgsl', readGroundWgsl);

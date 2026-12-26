import fieldTiles from './points/shaders/field-tiles.wgsl?raw';
import { gasShader } from '../makers/galaxy/physics/gas/shader';
import { USE_GAS_FIELD } from '../makers/galaxy/physics/galaxy-model';
import rngWgsl from '../core/rng.wgsl?raw';
import noiseWgsl from '../core/noise.wgsl?raw';
import meterBinsWgsl from './camera/shaders/meter-bins.wgsl?raw';
import lightReadingWgsl from './camera/shaders/light-reading.wgsl?raw';
import dustKnotsWgsl from './volume/shaders/dust-knots.wgsl?raw';
import dustVolumeCommonWgsl from './volume/shaders/dust-volume-common.wgsl?raw';
import dustVolumeJitterWgsl from './volume/shaders/dust-volume-jitter.wgsl?raw';
import dustVolumeIntegrateWgsl from './volume/shaders/dust-volume-integrate.wgsl?raw';
import stellarFieldWgsl from './volume/shaders/stellar-field.wgsl?raw';
import dustReadsWgsl from './volume/shaders/dust-reads.wgsl?raw';
import dustClosureWgsl from './volume/shaders/dust-closure.wgsl?raw';
import farSkyWgsl from './volume/shaders/far-sky.wgsl?raw';
import farSkyLightWgsl from './volume/shaders/far-sky-light.wgsl?raw';
import dustFieldWgsl from './volume/shaders/dust-field.wgsl?raw';
import { SKY_AND_LENSING_SOURCES } from './light/sky/sky-and-lensing-shader';
import { plainWgsl, resolveWgslModule } from './gpu/wgsl-modules';
import tileSortWgsl from './points/shaders/tile-sort.wgsl?raw';
import tileSlotWgsl from './points/shaders/tile-slot.wgsl?raw';

/** A pass's shader with every file it imports. `at` is the shader's own file, from which its imports count. A new import needs its entry here (renderer-shaders.test.ts).
 * The names of its parts stand in it still (`wgslPart`), for a shader that is made from this one. */
export function markedShader(src: string, at: string): string {
  return resolveWgslModule(at, {
    ...SKY_AND_LENSING_SOURCES,
    'engine/points/shaders/field-tiles.wgsl': fieldTiles,
    'engine/camera/shaders/meter-bins.wgsl': meterBinsWgsl,
    'engine/camera/shaders/light-reading.wgsl': lightReadingWgsl,
    'engine/points/shaders/tile-sort.wgsl': tileSortWgsl,
    'engine/points/shaders/tile-slot.wgsl': tileSlotWgsl,
    'engine/volume/shaders/dust-volume-common.wgsl': dustVolumeCommonWgsl,
    'engine/volume/shaders/dust-reads.wgsl': dustReadsWgsl,
    'engine/volume/shaders/dust-volume-jitter.wgsl': dustVolumeJitterWgsl,
    'engine/volume/shaders/dust-knots.wgsl': dustKnotsWgsl,
    'engine/volume/shaders/dust-closure.wgsl': dustClosureWgsl,
    'engine/volume/shaders/far-sky.wgsl': farSkyWgsl,
    'engine/volume/shaders/far-sky-light.wgsl': farSkyLightWgsl,
    'engine/volume/shaders/dust-volume-integrate.wgsl': dustVolumeIntegrateWgsl,
    'engine/volume/shaders/stellar-field.wgsl': stellarFieldWgsl,
    'engine/volume/shaders/dust-field.wgsl': dustFieldWgsl,
    'core/rng.wgsl': rngWgsl,
    'core/noise.wgsl': noiseWgsl,
    [at]: gasShader(src, USE_GAS_FIELD),
  });
}
/** The same as the device compiles it. */
export const resolveShaderImports = (src: string, at: string): string => plainWgsl(markedShader(src, at));

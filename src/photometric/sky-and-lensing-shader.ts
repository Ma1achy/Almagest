import constantsWgsl from '../shaders/photometric/generated/constants.wgsl?raw';
import abiWgsl from '../shaders/photometric/generated/abi.wgsl?raw';
import skyAndLensingWgsl from '../shaders/photometric/sky-and-lensing.wgsl?raw';
import bindingsWgsl from '../shaders/photometric/sky-and-lensing/bindings.wgsl?raw';
import detectorWgsl from '../shaders/photometric/sky-and-lensing/detector.wgsl?raw';
import acesWgsl from '../shaders/photometric/sky-and-lensing/aces.wgsl?raw';
import filmsWgsl from '../shaders/photometric/sky-and-lensing/films.wgsl?raw';
import lookWgsl from '../shaders/photometric/sky-and-lensing/look.wgsl?raw';
import lookCommonWgsl from '../shaders/photometric/look-common.wgsl?raw';
import pressWgsl from '../shaders/photometric/sky-and-lensing/press.wgsl?raw';
import displayWgsl from '../shaders/photometric/sky-and-lensing/display.wgsl?raw';
import hashWgsl from '../shaders/photometric/sky-and-lensing/hash.wgsl?raw';
import lensModelWgsl from '../shaders/photometric/sky-and-lensing/lens-model.wgsl?raw';
import lensedSourcesWgsl from '../shaders/photometric/sky-and-lensing/lensed-sources.wgsl?raw';
import opticsWgsl from '../shaders/photometric/sky-and-lensing/optics.wgsl?raw';
import sceneLightWgsl from '../shaders/photometric/sky-and-lensing/scene-light.wgsl?raw';
import skyGeometryWgsl from '../shaders/photometric/sky-and-lensing/sky-geometry.wgsl?raw';
import skyLayersWgsl from '../shaders/photometric/sky-and-lensing/sky-layers.wgsl?raw';
import spectraWgsl from '../shaders/photometric/sky-and-lensing/spectra.wgsl?raw';
import splatTypesWgsl from '../shaders/photometric/splat-types.wgsl?raw';
import packedLightWgsl from '../shaders/photometric/packed-light.wgsl?raw';
import { resolveWgslModule } from './gpu/wgsl-modules';

/** Entry file of the sky/compose shader, relative to src/shaders/photometric. */
export const SKY_AND_LENSING_ENTRY = 'sky-and-lensing.wgsl';

/**
 * Every file the sky/compose shader imports, keyed by path relative to src/shaders/photometric.
 * The modules under sky-and-lensing/ are cut along the observation-stack seams (scene layers,
 * lens model, optics, detector, display) so track O can lift each into its own stage pass.
 */
export const SKY_AND_LENSING_SOURCES: Readonly<Record<string, string>> = {
  [SKY_AND_LENSING_ENTRY]: skyAndLensingWgsl,
  'sky-and-lensing/bindings.wgsl': bindingsWgsl,
  'sky-and-lensing/detector.wgsl': detectorWgsl,
  'sky-and-lensing/aces.wgsl': acesWgsl,
  'sky-and-lensing/display.wgsl': displayWgsl,
  'sky-and-lensing/films.wgsl': filmsWgsl,
  'sky-and-lensing/look.wgsl': lookWgsl,
  'sky-and-lensing/press.wgsl': pressWgsl,
  'sky-and-lensing/hash.wgsl': hashWgsl,
  'sky-and-lensing/lens-model.wgsl': lensModelWgsl,
  'sky-and-lensing/lensed-sources.wgsl': lensedSourcesWgsl,
  'sky-and-lensing/optics.wgsl': opticsWgsl,
  'sky-and-lensing/scene-light.wgsl': sceneLightWgsl,
  'sky-and-lensing/sky-geometry.wgsl': skyGeometryWgsl,
  'sky-and-lensing/sky-layers.wgsl': skyLayersWgsl,
  'sky-and-lensing/spectra.wgsl': spectraWgsl,
  'generated/constants.wgsl': constantsWgsl,
  'generated/abi.wgsl': abiWgsl,
  'look-common.wgsl': lookCommonWgsl,
  'splat-types.wgsl': splatTypesWgsl,
  'packed-light.wgsl': packedLightWgsl,
};

/** The sky/compose shader with its imports resolved include-once, as the validator assembles it. */
export function skyAndLensingShaderCode(): string {
  return resolveWgslModule(SKY_AND_LENSING_ENTRY, SKY_AND_LENSING_SOURCES);
}

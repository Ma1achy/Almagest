import constantsWgsl from '../../../generated/shaders/constants.wgsl?raw';
import abiWgsl from '../../../generated/shaders/abi.wgsl?raw';
import skyAndLensingWgsl from './sky-and-lensing.wgsl?raw';
import bindingsWgsl from './bindings.wgsl?raw';
import detectorWgsl from './detector.wgsl?raw';
import acesWgsl from './aces.wgsl?raw';
import lookWgsl from './look.wgsl?raw';
import lookCommonWgsl from '../../camera/shaders/look-common.wgsl?raw';
import pressWgsl from './press.wgsl?raw';
import displayWgsl from './display.wgsl?raw';
import hashWgsl from './hash.wgsl?raw';
import lensModelWgsl from './lens-model.wgsl?raw';
import lensedSourcesWgsl from './lensed-sources.wgsl?raw';
import opticsWgsl from './optics.wgsl?raw';
import sceneLightWgsl from './scene-light.wgsl?raw';
import skyGeometryWgsl from './sky-geometry.wgsl?raw';
import skyLayersWgsl from './sky-layers.wgsl?raw';
import spectraWgsl from './spectra.wgsl?raw';
import splatTypesWgsl from '../../points/shaders/splat-types.wgsl?raw';
import packedLightWgsl from '../../volume/shaders/packed-light.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';

/** Entry file of the sky/compose shader, relative to src/shaders/photometric. */
export const SKY_AND_LENSING_ENTRY = 'engine/light/sky/sky-and-lensing.wgsl';

/**
 * Every file the sky/compose shader imports, keyed by path relative to src/shaders/photometric.
 * The modules under sky-and-lensing/ are cut along the observation-stack seams (scene layers,
 * lens model, optics, detector, display) so track O can lift each into its own stage pass.
 */
export const SKY_AND_LENSING_SOURCES: Readonly<Record<string, string>> = {
  [SKY_AND_LENSING_ENTRY]: skyAndLensingWgsl,
  'engine/light/sky/bindings.wgsl': bindingsWgsl,
  'engine/light/sky/detector.wgsl': detectorWgsl,
  'engine/light/sky/aces.wgsl': acesWgsl,
  'engine/light/sky/display.wgsl': displayWgsl,
  'engine/light/sky/look.wgsl': lookWgsl,
  'engine/light/sky/press.wgsl': pressWgsl,
  'engine/light/sky/hash.wgsl': hashWgsl,
  'engine/light/sky/lens-model.wgsl': lensModelWgsl,
  'engine/light/sky/lensed-sources.wgsl': lensedSourcesWgsl,
  'engine/light/sky/optics.wgsl': opticsWgsl,
  'engine/light/sky/scene-light.wgsl': sceneLightWgsl,
  'engine/light/sky/sky-geometry.wgsl': skyGeometryWgsl,
  'engine/light/sky/sky-layers.wgsl': skyLayersWgsl,
  'engine/light/sky/spectra.wgsl': spectraWgsl,
  'generated/shaders/constants.wgsl': constantsWgsl,
  'generated/shaders/abi.wgsl': abiWgsl,
  'engine/camera/shaders/look-common.wgsl': lookCommonWgsl,
  'engine/points/shaders/splat-types.wgsl': splatTypesWgsl,
  'engine/volume/shaders/packed-light.wgsl': packedLightWgsl,
};

/** The sky/compose shader with its imports resolved include-once, as the validator assembles it. */
export function skyAndLensingShaderCode(): string {
  return resolveWgslModule(SKY_AND_LENSING_ENTRY, SKY_AND_LENSING_SOURCES);
}

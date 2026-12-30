import gradientWgsl from '../../../../core/random/gradient.wgsl?raw';
import { resolveWgslModule } from '../../../../engine/render/gpu/wgsl-modules';
import displayResponseWgsl from '../../../../engine/render/camera/shaders/display-response.wgsl?raw';
import srgbWgsl from '../../../../engine/render/shaders/srgb.wgsl?raw';
import earlyNoiseWgsl from './early-noise.wgsl?raw';
import developWgsl from './develop.wgsl?raw';
import presentWgsl from './present.wgsl?raw';
import foregroundWgsl from '../background/foreground.wgsl?raw';
import slabWgsl from '../background/slab.wgsl?raw';
import cloudsWgsl from '../gas/clouds.wgsl?raw';
import youngMarchWgsl from '../gas/young/march.wgsl?raw';

const WGSL_SOURCES: Readonly<Record<string, string>> = {
  'core/random/gradient.wgsl': gradientWgsl,
  'engine/render/camera/shaders/display-response.wgsl': displayResponseWgsl,
  'engine/render/shaders/srgb.wgsl': srgbWgsl,
  'kinds/cosmos/primordial/shaders/early-noise.wgsl': earlyNoiseWgsl,
  'kinds/cosmos/primordial/shaders/develop.wgsl': developWgsl,
  'kinds/cosmos/primordial/shaders/present.wgsl': presentWgsl,
  'kinds/cosmos/primordial/background/foreground.wgsl': foregroundWgsl,
  'kinds/cosmos/primordial/background/slab.wgsl': slabWgsl,
  'kinds/cosmos/primordial/gas/clouds.wgsl': cloudsWgsl,
  'kinds/cosmos/primordial/gas/young/march.wgsl': youngMarchWgsl,
};

export const earlyNoiseCode = () => resolveWgslModule('kinds/cosmos/primordial/shaders/early-noise.wgsl', WGSL_SOURCES);
export const youngGalaxyShaderCode = () => resolveWgslModule('kinds/cosmos/primordial/gas/young/march.wgsl', WGSL_SOURCES);
export const gasCloudsShaderCode = () => resolveWgslModule('kinds/cosmos/primordial/gas/clouds.wgsl', WGSL_SOURCES);
export const foregroundShaderCode = () => resolveWgslModule('kinds/cosmos/primordial/background/foreground.wgsl', WGSL_SOURCES);
export const slabShaderCode = () => resolveWgslModule('kinds/cosmos/primordial/background/slab.wgsl', WGSL_SOURCES);
export const developShaderCode = () => resolveWgslModule('kinds/cosmos/primordial/shaders/develop.wgsl', WGSL_SOURCES);
export const presentShaderCode = () => resolveWgslModule('kinds/cosmos/primordial/shaders/present.wgsl', WGSL_SOURCES);

import common from '../paint/shaders/common.wgsl?raw';
import srgbWgsl from '../../shaders/srgb.wgsl?raw';
import wet from '../paint/shaders/wet.wgsl?raw';
import washWgsl from '../paint/shaders/wash.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';

export const washShader = () => resolveWgslModule('engine/render/drawn/paint/shaders/wash.wgsl', { 'engine/render/shaders/srgb.wgsl': srgbWgsl, 'engine/render/drawn/paint/shaders/common.wgsl': common, 'engine/render/drawn/paint/shaders/wet.wgsl': wet, 'engine/render/drawn/paint/shaders/wash.wgsl': washWgsl });
export const SOFT = 3, RUN = 22;

import common from '../paint/common.wgsl?raw';
import wet from '../paint/wet.wgsl?raw';
import washWgsl from '../paint/wash.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';

export const washShader = () => resolveWgslModule('wash.wgsl', { 'common.wgsl': common, 'wet.wgsl': wet, 'wash.wgsl': washWgsl });
export const SOFT = 3, RUN = 22;

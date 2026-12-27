import common from '../paint/common.wgsl?raw';
import wet from '../paint/wet.wgsl?raw';
import washWgsl from '../paint/wash.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';

export const washShader = () => resolveWgslModule('wash.wgsl', { 'common.wgsl': common, 'wet.wgsl': wet, 'wash.wgsl': washWgsl });
/** Pixels at 560 lines: how far light is softened before its edge is drawn, and how far colours run into each other. */
export const SOFT = 3, RUN = 22;

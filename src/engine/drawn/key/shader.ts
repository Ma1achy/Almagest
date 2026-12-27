import keyWgsl from './pass.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';

export const keyShader = () => resolveWgslModule('pass.wgsl', { 'pass.wgsl': keyWgsl });
/** Pixels at 560 lines: an arm's own light, and its surroundings. */
export const NEAR = 3, AROUND = 14;

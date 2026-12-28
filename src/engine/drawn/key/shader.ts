import keyWgsl from './pass.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';

export const keyShader = () => resolveWgslModule('pass.wgsl', { 'pass.wgsl': keyWgsl });
export const NEAR = 3, AROUND = 14;

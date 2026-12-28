import common from '../paint/shaders/common.wgsl?raw';
import thingsWgsl from './things.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';

export const thingsShader = () => resolveWgslModule('engine/render/drawn/marks/things.wgsl', { 'engine/render/drawn/paint/shaders/common.wgsl': common, 'engine/render/drawn/marks/things.wgsl': thingsWgsl });
export const SQUARE = 10;

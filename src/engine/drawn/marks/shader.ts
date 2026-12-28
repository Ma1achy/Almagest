import common from '../paint/common.wgsl?raw';
import thingsWgsl from './things.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';

export const thingsShader = () => resolveWgslModule('engine/drawn/marks/things.wgsl', { 'engine/drawn/paint/common.wgsl': common, 'engine/drawn/marks/things.wgsl': thingsWgsl });
export const SQUARE = 10;

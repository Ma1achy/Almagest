import common from '../paint/common.wgsl?raw';
import thingsWgsl from './things.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';

export const thingsShader = () => resolveWgslModule('engine/drawn/marks/things.wgsl', { 'engine/drawn/paint/common.wgsl': common, 'engine/drawn/marks/things.wgsl': thingsWgsl });
/** Side of a square of the page that holds at most one, in stroke units. */
export const SQUARE = 10;

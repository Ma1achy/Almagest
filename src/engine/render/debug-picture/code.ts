import { solarVisualMagnitude } from '../../../core/physics/constants';
import apart from '../../../core/physics/frames/apart.wgsl?raw';
import pass from './pass.wgsl?raw';

export const flat = `${apart}
const SUN_MAG: f32 = ${solarVisualMagnitude};
${pass}`;

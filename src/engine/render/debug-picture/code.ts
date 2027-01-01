import apart from '../../../core/physics/frames/apart.wgsl?raw';
import passing from '../crowds/passing.wgsl?raw';
import pass from './pass.wgsl?raw';

export const flat = [apart, passing, pass].join('\n');

import compact from './visibility/compact.wgsl?raw';
import cull from './visibility/cull.wgsl?raw';
import draw from './draw.wgsl?raw';
import hiz from './visibility/hiz.wgsl?raw';
import thin from './thin.wgsl?raw';
import share from '../../run/level/share.wgsl?raw';
import passing from './passing.wgsl?raw';
import apart from '../../../core/physics/frames/apart.wgsl?raw';

export const hizCode = () => hiz;
export const cullCode = () => [apart, thin, share, passing, cull].join('\n');
export const compactCode = () => passing + compact;
export const crowdDrawCode = () => apart + '\n' + draw;

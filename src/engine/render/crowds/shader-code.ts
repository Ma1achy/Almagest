import compact from './visibility/compact.wgsl?raw';
import cull from './visibility/cull.wgsl?raw';
import draw from './draw.wgsl?raw';
import hiz from './visibility/hiz.wgsl?raw';
import thin from './thin.wgsl?raw';

export const hizCode = () => hiz;
export const cullCode = () => thin + '\n' + cull;
export const compactCode = () => compact;
export const crowdDrawCode = () => draw;

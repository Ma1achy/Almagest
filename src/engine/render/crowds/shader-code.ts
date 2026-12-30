import compact from './compact.wgsl?raw';
import cull from './cull.wgsl?raw';
import draw from './draw.wgsl?raw';
import hiz from './hiz.wgsl?raw';

export const hizCode = () => hiz;
export const cullCode = () => cull;
export const compactCode = () => compact;
export const crowdDrawCode = () => draw;

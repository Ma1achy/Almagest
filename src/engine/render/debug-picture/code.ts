import apart from '../gpu/apart.wgsl?raw';
import pass from './pass.wgsl?raw';

export const flat = apart + '\n' + pass;

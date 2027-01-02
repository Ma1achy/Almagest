import type { Vec3 } from '../../universe/interface';
import type { Start } from './start';

export interface GalaxyWish { readonly start: Start; readonly fromMpc: Vec3 }
export const wishName = ({ start, fromMpc }: GalaxyWish) => start + ' galaxy near ' + fromMpc.map(x => x.toFixed(1)).join(' ') + ' Mpc';

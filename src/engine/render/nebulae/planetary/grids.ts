import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import hostSrc from '../host.wgsl?raw';
import gasSrc from './gas.wgsl?raw';
import buildSrc from './build.wgsl?raw';

export const PLANETARY_GRIDS = [[512, 256], [384, 192], [256, 128]] as const;
export const gridBytes = (n: number, m: number) => 4 * (n + 2) ** 2 * (2 * m + 1);
export const planetaryGrid = (room: number, buffer: number): readonly [n: number, m: number] => PLANETARY_GRIDS.find(([n, m]) => planetaryBytes(n, m) <= room && gridBytes(n, m) <= buffer) ?? PLANETARY_GRIDS.at(-1)!;
export const planetaryBytes = (n: number, m: number) => 2 * 2 * n * n * m + gridBytes(n, m);
export const PLANETARY_BUILD_WGSL = `${hostSrc}\n${latticeWgsl}${gasSrc}\n${buildSrc}`;

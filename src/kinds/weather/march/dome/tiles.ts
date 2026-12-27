import { DOME } from './index';

/** Texels across a tile: low rays through a whole sky of cloud are the longest there are. */
export const DOME_TILE = 16;
export const domeTiles = (): [number, number][] => { const o: [number, number][] = []; for (let y = 0; y < DOME[1]; y += DOME_TILE) for (let x = 0; x < DOME[0]; x += DOME_TILE) o.push([x, y]); return o; };

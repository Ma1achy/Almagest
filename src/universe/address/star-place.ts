import { CLIPMAP_DEPTH } from '../web/clipmap';

export type StarPlace = readonly [level: number, x: number, y: number, z: number, n: number];
export const LOOSE = 3;
export const isPlace = (p: unknown): p is StarPlace => Array.isArray(p) && p.length === 5 && p.every(Number.isSafeInteger) && p[0] >= 0 && p[0] <= CLIPMAP_DEPTH && p[4] >= 0 && p[4] < 4294967296 && (p[0] > 0 || p[1] >= 0 && p[1] <= LOOSE && p[2] >= 0 && p[2] < 256 && p[3] === 0);

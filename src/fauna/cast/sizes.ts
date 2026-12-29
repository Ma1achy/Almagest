/** Of each animal of each cast: its room, m; the finest cut of its skin, m, that leaves it about a million triangles; triangles at that cut; mean colour. Made by tools/fauna/sizes.ts. */
export interface Size { lo: readonly [number, number, number]; hi: readonly [number, number, number]; px: number; triangles: number; mean: readonly [number, number, number]; kg: number; /** At its finest here. */ hairs?: number }
export const SIZES: Readonly<Record<string, Size>> = {};
/** Cameras of the casts that aim at one of their animals: from and to. */
export const VIEWS: Readonly<Record<string, readonly [readonly number[], readonly number[]]>> = {};

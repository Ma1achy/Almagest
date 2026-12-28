import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { Rand, add, cross, hash4, len, noise as own, scale, unit } from '../../../land/terrain/noise';
export { type Vector3, Rand, add, cross, hash4, len, scale, unit };
export const noise = (x: number, y: number, z: number, seed?: number): number => own(x, y, z, seed as number);
export { sub, dot, add as mad, clamp } from '../../../../core/math/vec';
export { sat, mix, smooth } from '../../../land/terrain/noise';
export { basis } from '../../../land/surfaces/core';

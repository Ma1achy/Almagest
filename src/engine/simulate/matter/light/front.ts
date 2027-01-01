import { WATER_VAPOUR } from '../../../../core/physics/matter/vapour';
import { normalShare } from './front.twin';

export const mirrorFront = (index: number): number => normalShare(Math.fround(index));

const WATER_INDEX = WATER_VAPOUR.refractiveIndex;
export const optics = { WATER_INDEX, WATER_FRONT: mirrorFront(WATER_INDEX), LEAST_ROUGH: 0.02 } as const;

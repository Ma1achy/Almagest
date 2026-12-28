import { normalShare } from './front.twin';

export const mirrorFront = (index: number): number => normalShare(Math.fround(index));

const water = { index: 1.33 } as const;
export const optics = { WATER_INDEX: water.index, WATER_FRONT: mirrorFront(water.index), LEAST_ROUGH: 0.02 } as const;

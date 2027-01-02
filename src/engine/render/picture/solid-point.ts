import type { LightScene } from './contract';

export const SOLID_POINT_FLAG = 64;
// source: OURS, a narrower body is a point of the same light
export const SOLID_LEAST_PX = 1;
export const standsSolid = ({ solidEmitters, view }: Pick<LightScene, 'solidEmitters' | 'view'>, emitterId: number | undefined, radiusM: number, awayM: number): boolean =>
  emitterId !== undefined && solidEmitters.has(emitterId) && radiusM * view.focalPx >= SOLID_LEAST_PX * awayM;

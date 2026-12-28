import type { RegionLight } from './hii-light';
type V3 = [number, number, number];

export const fineCentre = (c: V3): number[][] => [c.map(x => x - Math.fround(x)), [0, 0, 0], [0, 0, 0]];
export interface VtPrimSource { kind: number; centre: V3; rows?: number[][]; params?: number[]; params2?: number[]; lo: V3; hi: V3;

  sum?: RegionLight;

  pad?: number }

import { Air } from './ball-air';

// source: OURS, air is followed up to ten scale heights, where one part in 20000 of it is left
const TOP_SCALES = 10;
// source: planet-surfaces air.ts, ESTIMATE of the share that the ground of a dry world sends back into its sky
const GROUND_SENDS = 0.2;

export interface SkyAsk { readonly radiusM: number; readonly scaleM: number; readonly g: number; readonly lossPerM: readonly number[]; readonly spreads: readonly number[] }
export type SkyTable = Float64Array;
export type SkySoon = (ask: SkyAsk) => SkyTable | 'coming';
export function skyTable({ radiusM, scaleM, g, lossPerM, spreads }: SkyAsk): SkyTable {
  const n = lossPerM.length, kind = { top: TOP_SCALES * scaleM, ray: 0, hr: scaleM, mie: 0, hm: scaleM, mieSlope: 0, ssa: () => 1, g, ozone: 0, ground: GROUND_SENDS };
  return new Air(kind, radiusM, lossPerM.map(() => 1), { br: new Float64Array(n), bm: Float64Array.from(lossPerM), am: Float64Array.from(spreads), bo: new Float64Array(n) }).E;
}

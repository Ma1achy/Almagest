import { smooth } from '../terrain/noise';

// source: waters/sample.ts, Earth surface ocean reference pH
export const SURFACE_OCEAN_PH = 8.1;

// source: alien-seas planet-ocean/src/alien/plan.rs Sea::new calcite lysocline
export function calciteAtDepth(depthM: number, surfacePh = SURFACE_OCEAN_PH): number {
  return smooth(7.3, SURFACE_OCEAN_PH, surfacePh) * (1 - 0.75 * smooth(500, 3500, depthM))
    + 0.6 * smooth(8.6, 10, surfacePh);
}

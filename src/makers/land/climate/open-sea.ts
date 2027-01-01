import { log10 } from '../../../core/math/det';
import { pureWaterCanBeLiquid } from '../../../core/physics/matter/water-phase';
import type { Gases } from '../../../universe/systems/air/sea';
import { FREEZES_K, warmthAcross, warmthFromAfar } from './from-afar';
import { EARTH_PRESSURE_PA } from './math';
import { climateRecordFromPlanet } from './record';

export interface SeaClimate {
  readonly warmthK: number;
  readonly pressurePa: number;
  readonly spinS: number;
  readonly tiltRad: number;
  readonly locked: boolean;
  readonly lightWm2: number;
  readonly starK: number;
  readonly gases: Gases;
}

// source: ESTIMATE, too little air for a standing sea
const THIN_PA = 1000;
// source: ESTIMATE, the warm limit of a sea by the weight of its air
const boilsAwayK = (pressurePa: number) => 372 + 28 * log10(pressurePa / EARTH_PRESSURE_PA);
// source: ESTIMATE, a mean so warm leaves open water in every balance of belts
const SURELY_OPEN_K = 280;
const STEPS = 200;
const flows = (kelvin: number, pressurePa: number) => pureWaterCanBeLiquid(kelvin + 273.15 - FREEZES_K, pressurePa);

export function openSeaShare({ warmthK, pressurePa, spinS, tiltRad, locked, lightWm2, starK, gases }: SeaClimate): number {
  if (!(pressurePa > THIN_PA) || !(warmthK < boilsAwayK(pressurePa))) return 0;
  const record = climateRecordFromPlanet({ gravity: 1, warmth: warmthK, pressure: pressurePa, gases, day: spinS, tilt: tiltRad, still: locked,
    past: { star: starK, light: lightWm2 / 1361 } }, 1, { lapseKM: 0, hasWater: true });
  const belts = warmthFromAfar(record, warmthK);
  let open = 0;
  for (let i = 0; i < STEPS; i++) if (flows(warmthAcross(belts, (2 * i + 1) / STEPS - 1), pressurePa)) open++;
  return open / STEPS;
}

export const seaStandsOpen = (c: SeaClimate): boolean =>
  c.warmthK >= SURELY_OPEN_K ? c.pressurePa > THIN_PA && c.warmthK < boilsAwayK(c.pressurePa) : openSeaShare(c) > 0;

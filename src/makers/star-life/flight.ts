import { ASTROPHAGE_CELL, DRIVE_GRIP, PHYSICS, cellMassKg, coatMassKg, type CellKind } from './constants';
import { expExact, lnExact, sqrtExact } from './random';

// source: free: the port's push, over and above the star's pull. Four times it halves the days under way, a hundredth part of a round
export const CRUISE_PUSH_MPS2 = 10;
// source: design, the novel: some 37 million km straight up from the Sun's pole before they turn; elsewhere where the star's light is as strong
const TURNS_AT_M = 3.7e10;
export const turnHeightM = (starLuminosityW: number): number => TURNS_AT_M * sqrtExact(starLuminosityW / 3.828e26);

export interface Leg { readonly durationS: number; readonly peakSpeedMps: number; readonly spentJ: number; readonly fullnessLeft: number }
export interface LegAsk { readonly fullness: number; readonly stretchesM: readonly number[]; readonly starMassKg: number; readonly starRadiusM: number }

export function legInSystem({ fullness, stretchesM, starMassKg, starRadiusM }: LegAsk, cell: CellKind = ASTROPHAGE_CELL): Leg {
  const gains = stretchesM.map(m => 2 * sqrtExact(m * CRUISE_PUSH_MPS2));
  // source: the integral of GM / (R + a t^2 / 2)^2 over all t: what holding up against the star's pull costs a climb at a steady push
  const againstPullMps = PHYSICS.gravitationM3KgS2 * starMassKg * Math.PI / (4 * starRadiusM * sqrtExact(starRadiusM) * sqrtExact(CRUISE_PUSH_MPS2 / 2));
  const massKg = cellMassKg(fullness, cell), changeMps = againstPullMps + gains.reduce((sum, v) => sum + v, 0);
  // source: Tsiolkovsky's law for light sent out by one face: the momentum of what is spent is grip E / c
  const spentKg = massKg * (1 - expExact(-changeMps / (DRIVE_GRIP * PHYSICS.speedOfLightMps))), spentJ = spentKg * PHYSICS.speedOfLightMps ** 2;
  return { durationS: gains.reduce((sum, v) => sum + v / CRUISE_PUSH_MPS2, 0), peakSpeedMps: Math.max(...gains) / 2, spentJ, fullnessLeft: Math.max(0, fullness - spentJ / cell.storeJ) };
}
export function wayOutM(starLuminosityW: number, orbitM: number): readonly [up: number, across: number] {
  const up = turnHeightM(starLuminosityW);
  return [up, sqrtExact(up * up + orbitM * orbitM)];
}

export interface Voyage { readonly cruiseOverC: number; readonly peakRapidity: number; readonly durationS: number; readonly warmedJ: number }
const cosh = (x: number): number => (expExact(x) + expExact(-x)) / 2, sinh = (x: number): number => (expExact(x) - expExact(-x)) / 2;
// source: the relativistic rocket law: a change of rapidity is grip ln(mass before / mass after), half of it to speed up and half to brake
export function rapidityOf(cell: CellKind = ASTROPHAGE_CELL): number {
  return DRIVE_GRIP * lnExact(cellMassKg(1, cell) / cellMassKg(cell.leastStoreShare, cell)) / 2;
}
export function voyage(distanceM: number, cell: CellKind = ASTROPHAGE_CELL): Voyage {
  const c = PHYSICS.speedOfLightMps, rapidity = rapidityOf(cell), pushedM = 2 * c * c / CRUISE_PUSH_MPS2 * (cosh(rapidity) - 1);
  const short = distanceM < pushedM, peak = short ? lnExact(1 + distanceM * CRUISE_PUSH_MPS2 / (2 * c * c) + sqrtExact((1 + distanceM * CRUISE_PUSH_MPS2 / (2 * c * c)) ** 2 - 1)) : rapidity;
  const cruise = sinh(peak) / cosh(peak), coastM = short ? 0 : distanceM - pushedM, durationS = 2 * c / CRUISE_PUSH_MPS2 * sinh(peak) + coastM / (cruise * c);
  return { cruiseOverC: cruise, peakRapidity: peak, durationS, warmedJ: 4 * Math.PI * cell.radiusM ** 2 * PHYSICS.stefanBoltzmannWm2K4 * cell.shellTemperatureK ** 4 * durationS };
}
export const shellShareOfFull = (cell: CellKind = ASTROPHAGE_CELL): number => coatMassKg(cell) / cellMassKg(1, cell);

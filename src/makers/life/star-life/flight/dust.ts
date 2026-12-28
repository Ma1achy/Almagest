import { avogadroPerMol } from '../../../../core/physics/constants';
import { ASTROPHAGE_CELL, PHYSICS, cellShadowM2, type CellKind } from '../constants';
import { rapidityOf } from './index';
import { expExact, lnExact, sqrtExact } from '../random';

// source: Linsky and Wood 1996, ApJ 463:254: some 4e17 atoms of hydrogen a cm2 on the 4.3 light years to alpha Centauri
export const GAS_AT_SUN_PER_CM3 = 0.1;
// source: Mathis, Rumpl and Nordsieck 1977, ApJ 217:425, sizes as a^-3.5 from 5 to 250 nm; Draine and Lee 1984, ApJ 285:89, amounts, cm^2.5 for each hydrogen; `pull`: sum of Z^2 over sum of A, for MgFeSiO4 and for carbon
const GRAINS = [{ amount: 7.762e-26, gCm3: 3.3, pull: 1272 / 172 }, { amount: 7.413e-26, gCm3: 2.26, pull: 3 }] as const, LEAST_CM = 5e-7, MOST_CM = 2.5e-5;
// source: Kittel, Introduction to Solid State Physics, table 1 of chapter 3: 711 kJ take a mole of carbon apart
const APART_J_G = 711e3 / 12.011;
const AVOGADRO = avogadroPerMol, MEV_J = 1.602176634e-13, ELECTRON_EV = 0.51099895e6, PROTON_EV = 938.272e6, CARBON_HOLDS_EV = 78;
// source: Kanaya and Okayama 1972, J. Phys. D 5:43: electrons over some 1.5 keV leave 100 nm of carbon and take their heat along
const STAYS_EV = 1500;

// source: Particle Data Group, Passage of Particles through Matter: Bethe's law, restricted to what stays in the sheet, for a proton in carbon, MeV cm2 a gram
export function stoppingMevCm2G(rapidity: number): number {
  const up = expExact(rapidity), down = expExact(-rapidity), beta = (up - down) / (up + down), gamma = (up + down) / 2, bg2 = (beta * gamma) ** 2;
  const most = 2 * ELECTRON_EV * bg2 / (1 + 2 * gamma * ELECTRON_EV / PROTON_EV);
  return 0.307075 * 0.5 / beta ** 2 * (0.5 * lnExact(2 * ELECTRON_EV * bg2 * STAYS_EV / CARBON_HOLDS_EV ** 2) - beta ** 2 / 2 * (1 + STAYS_EV / most));
}
const cubeRoot = (x: number): number => expExact(lnExact(x) / 3);

// source: what a grain leaves in the sheet, sum of Z^2 S for each gram, takes so much of the sheet apart; the sheet's thickness falls out
export function grainThatOpensM(holeM: number, rapidity: number, kind: 0 | 1): number {
  const { gCm3, pull } = GRAINS[kind], leftJCm2G = pull * AVOGADRO * stoppingMevCm2G(rapidity) * MEV_J, grainG = Math.PI * (100 * holeM) ** 2 * APART_J_G / leftJCm2G;
  return cubeRoot(grainG / (4 / 3 * Math.PI * gCm3)) / 100;
}
export function meanWayM(holeM: number, gasPerCm3: number, cell: CellKind = ASTROPHAGE_CELL): number {
  const rapidity = rapidityOf(cell), over = ([0, 1] as const).reduce<number>((sum, kind) => {
    const a = Math.max(LEAST_CM, 100 * grainThatOpensM(holeM, rapidity, kind)), of = (x: number) => 1 / (x * x * sqrtExact(x));
    return sum + (a < MOST_CM ? GRAINS[kind].amount * gasPerCm3 / 2.5 * (of(a) - of(MOST_CM)) : 0);
  }, 0);
  return over ? 1 / (over * 1e6 * cellShadowM2(cell)) : Infinity;
}

// source: design, "Born in Fire" 10.1: at most 8 light years. A hole 0.976 times as wide in radius as the shell is thick gives that near the Sun; Taylor and Michael 1973, J. Fluid Mech. 58:625: a hole of about a sheet's thickness is where it no longer closes
export const DEADLY_HOLE_OVER_THICKNESS = 0.976;
export const deadlyHoleM = (cell: CellKind = ASTROPHAGE_CELL): number => DEADLY_HOLE_OVER_THICKNESS * cell.coatThicknessM;
// source: free: how many leave one star for others in all, and how many must land to found; the reach goes with the logarithm of their ratio
export const LEAVE = 1e22, FOUND = 1e9;
export const reachM = (gasPerCm3: number, cell: CellKind = ASTROPHAGE_CELL): number => meanWayM(deadlyHoleM(cell), gasPerCm3, cell) * lnExact(LEAVE / FOUND);
export const shareThatArrives = (distanceM: number, gasPerCm3: number, cell: CellKind = ASTROPHAGE_CELL): number => expExact(-distanceM / meanWayM(deadlyHoleM(cell), gasPerCm3, cell));
export const lightYears = (metres: number): number => metres / PHYSICS.lightYearM;

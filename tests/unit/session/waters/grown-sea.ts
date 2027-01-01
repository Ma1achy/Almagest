import { add, scale, unit, type Vector3 } from '../../../../src/core/math/vec';

export interface Wind { readonly eastMS: number; readonly northMS: number }
interface Sea { readonly radiusM: number; readonly gravityMS2: number; readonly levelM: number; readonly bedHeightM: (way: Vector3) => number }
export interface Reach { readonly fetchM: number; readonly depthM: number }

// source: OURS, half the way round no world blows one wind; steps of 2 km at first and a twentieth of the way after that
const MOST_FETCH_M = 1.5e6, STEP_M = 2000, SHARE = 0.05;

// source: Bart, The accuracy of the Young and Verhagen formula (TU Delft), its 95 % interval of the leading number 0.00364, which goes with the square of a height
export const LOW_SHARE = Math.sqrt(0.001939 / 0.00364), HIGH_SHARE = Math.sqrt(0.006194 / 0.00364);

export function upwindReach(way: Vector3, { eastMS, northMS }: Wind, { radiusM, levelM, bedHeightM }: Sea): Reach {
  const east = unit([-way[1], way[0], 0]), north: Vector3 = [way[1] * east[2] - way[2] * east[1], way[2] * east[0] - way[0] * east[2], way[0] * east[1] - way[1] * east[0]];
  const from = unit(add(scale(east, -eastMS), scale(north, -northMS)));
  let fetchM = 0, depths = 0, asked = 0;
  while (fetchM < MOST_FETCH_M) {
    const turn = fetchM / radiusM, depthM = levelM - bedHeightM(unit(add(scale(way, Math.cos(turn)), scale(from, Math.sin(turn)))));
    if (!(depthM > 0)) break;
    depths += depthM;
    asked++;
    fetchM += Math.max(STEP_M, SHARE * fetchM);
  }
  return { fetchM, depthM: depths / Math.max(asked, 1) };
}

// source: Coastal Engineering Manual EM 1110-2-1100 part II, equation II-2-35, the fetch that waves have crossed when they stop growing after so long a wind
export const fetchOfDurationM = (windMS: number, blownS: number, gravityMS2: number) => (blownS * windMS ** 0.34 * gravityMS2 ** 0.33 / 77.23) ** (1 / 0.67);

// source: Young and Verhagen 1996, The growth of fetch limited waves in water of finite depth, part 1, as printed by Bart (TU Delft)
export function grownHeightM(windMS: number, { fetchM, depthM }: Reach, gravityMS2: number) {
  const perSpeed = gravityMS2 / windMS ** 2, a = 0.493 * (perSpeed * depthM) ** 0.75, b = 3.13e-3 * (perSpeed * fetchM) ** 0.57;
  return 4 * Math.sqrt(3.64e-3 * (Math.tanh(a) * Math.tanh(b / Math.tanh(a))) ** 1.74) / perSpeed;
}

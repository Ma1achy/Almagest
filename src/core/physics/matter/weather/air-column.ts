// source: Robinson and Catling 2014, Nature Geoscience 7, 12 (arXiv:1312.6859), table 1: the coldest level of six thick airs lies at .16, .14, .08, .2, .11 and .1 bar; here their mean
const COLDEST_PA = 1.3e4;
// source: U.S. Standard Atmosphere 1976, where ozone takes the ultraviolet of its star the air grows warm again over 55 hPa, to 270.65 K of the 288.15 K at the ground at 1 hPa, and is at its coldest at .0037 hPa, with 186.9 K
const WARMS_FROM_PA = 5500, WARMEST_PA = 100, WARMEST = 270.65 / 288.15, MESO_PA = .37, MESO = 186.9 / 288.15;
const STEP = .1, STEPS = 320;

export interface AirLevel { readonly warmth: number; readonly pressure: number; readonly density: number }
export interface AirFall {
  // source: Poisson's law T = T0 (p / p0)^fall while the air is turned over, which it is under its coldest level
  readonly fall: number;
  // source: OURS, 1 for the ozone of the Earth, 0 for none
  readonly ozone: number;
}

function warmthAt(pressurePa: number, groundPa: number, { fall, ozone }: AirFall): number {
  const thin = Math.min(1, COLDEST_PA / groundPa), coldest = thin ** Math.max(0, fall);
  if (pressurePa > COLDEST_PA && thin < 1) return (pressurePa / groundPa) ** fall;
  if (!(ozone > 0) || pressurePa > WARMS_FROM_PA) return coldest;
  const warmest = coldest + Math.max(0, WARMEST - coldest) * ozone, way = (from: number, to: number) => Math.log(from / pressurePa) / Math.log(from / to);
  if (pressurePa > WARMEST_PA) return coldest + (warmest - coldest) * way(WARMS_FROM_PA, WARMEST_PA);
  const last = warmest + (Math.min(MESO, coldest) - warmest) * ozone;
  return pressurePa > MESO_PA ? warmest + (last - warmest) * way(WARMEST_PA, MESO_PA) : last;
}

// source: hydrostatic balance, dz = -H (T / T0) d ln p, summed from the ground up. Warmth, pressure and density are shares of their value at the ground
export function airLevels(groundPa: number, scaleM: number, law: AirFall): (overM: number) => AirLevel {
  const warm = Float64Array.from({ length: STEPS + 1 }, (_, i) => warmthAt(groundPa * Math.exp(-i * STEP), groundPa, law)), overM = new Float64Array(STEPS + 1);
  for (let i = 1; i <= STEPS; i++) overM[i] = overM[i - 1]! + scaleM * STEP * (warm[i - 1]! + warm[i]!) / 2;
  let at = 0;
  return heightM => {
    while (at < STEPS - 1 && overM[at + 1]! < heightM) at++;
    while (at > 0 && overM[at]! > heightM) at--;
    const part = (heightM - overM[at]!) / (overM[at + 1]! - overM[at]!), warmth = warm[at]! + (warm[at + 1]! - warm[at]!) * Math.max(0, Math.min(1, part));
    const pressure = Math.exp(-(at + part) * STEP);
    return { warmth, pressure, density: pressure / warmth };
  };
}

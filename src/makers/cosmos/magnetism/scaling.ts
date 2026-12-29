import { protonKg, solarLuminosityW, solarMassKg, solarRadiusM } from '../../../core/physics/constants';
// source: cloud/planet-aurora field.py and wind.py, scaling laws
import { bellDraw } from '../../../core/random/chain';

const MU0 = 4e-7 * Math.PI, PROTON_KG = protonKg, SUN_W = solarLuminosityW, SUN_KG = solarMassKg, SUN_M = solarRadiusM;

// source: Christensen, Holzwarth & Reiners 2009 Nature 457, 167, the field a convective core holds, with field.py's share of 3.5 between core and dipole
export const coreFieldT = (densityKgM3: number, fluxWm2: number): number => Math.sqrt(2 * MU0 * 0.63 * Math.cbrt(densityKgM3) * fluxWm2 ** (2 / 3)) / 3.5;

// source: field.py after Reiners & Christensen 2010 A&A 522, A13; a thin shell has .3 of it
export const giantFieldT = (massKg: number, lightW: number, radiusM: number, thinShell: boolean): number => 0.48 * (massKg / SUN_KG * (lightW / SUN_W) ** 2 / (radiusM / SUN_M) ** 7) ** (1 / 6) * (thinShell ? 0.3 : 1);

export interface DynamoPoles {
  seed: number; coreT: number; coreShare: number;
  dipoleShare: number; tilt: number; lon: number; sign: -1 | 1;
}
export function poleCoefficients({ seed, coreT, coreShare, dipoleShare, tilt, lon, sign }: DynamoPoles): { g: number[]; h: number[]; dipoleT: number } {
  const g: number[] = [], h: number[] = [];
  let dipoleT = 0;
  for (let n = 1; n <= 3; n++) {
    const rms = coreT * (n === 1 ? dipoleShare : Math.sqrt(1 - dipoleShare * dipoleShare) * 0.75 ** (n - 2) / 1.6) * coreShare ** (n + 2);
    const parts = n === 1 ? [Math.cos(tilt) * sign, Math.sin(tilt) * Math.cos(lon) * sign, Math.sin(tilt) * Math.sin(lon) * sign] : Array.from({ length: 2 * n + 1 }, (_, i) => bellDraw(seed, `field.${n}`, i));
    const length = Math.hypot(...parts), scaleNt = rms / Math.sqrt(n + 1) * 1e9 / length;
    for (let m = 0; m <= n; m++) { g.push(scaleNt * (m ? parts[2 * m - 1]! : parts[0]!)); h.push(m ? scaleNt * parts[2 * m]! : 0); }
    if (n === 1) dipoleT = scaleNt * 1e-9;
  }
  return { g, h, dipoleT };
}

// source: wind.py, how much denser and stronger a young star's wind is.
const referenceWindAgeGyr = 4.6;
const saturatedWindYouth = 60;
const windSaturationGyr = referenceWindAgeGyr / saturatedWindYouth ** (2 / 3);
export const windYouth = (starAgeGyr: number): number =>
  starAgeGyr <= windSaturationGyr ? saturatedWindYouth : (referenceWindAgeGyr / starAgeGyr) ** 1.5;

// source: integral of the saturated branch and of (reference age / t)^(3/2).
export function integratedWindYouthGyr(ageGyr: number): number {
  const saturatedGyr = Math.min(ageGyr, windSaturationGyr);
  return saturatedWindYouth * saturatedGyr
    + 2 * (saturatedGyr * windYouth(saturatedGyr) - ageGyr * windYouth(ageGyr));
}
// source: wind.py, Parker's wind at a distance; a fifth either way by chance
export const windSpeedKmS = (distanceAu: number, chance: number): number => 430 * Math.sqrt(Math.max(Math.log(Math.max(215 * distanceAu, 3) / 2), 0.3) / Math.log(107)) * (1 + 0.2 * (2 * chance - 1));
// source: wind.py, 6.5 protons per cm³ at 1 au from the Sun at 430 km/s
export const windDensityCm3 = (youth: number, starW: number, distanceAu: number, speedKmS: number): number => 6.5 * youth * starW / SUN_W / distanceAu ** 2 * 430 / speedKmS;
// source: wind.py, radial part of the wind's field at a distance, nT
export const windRadialNt = (youth: number, distanceAu: number): number => 3.5 * youth ** 0.4 / distanceAu ** 2;

// source: Chapman & Ferraro 1931 as field.py has it: where the dipole's doubled field holds the wind's push, in radii
export const reachRadii = (dipoleT: number, pushPa: number): number => (1.44 * 2 * dipoleT) ** (1 / 3) / (2 * MU0 * pushPa) ** (1 / 6);
// source: field.py, how hard the wind drives, from its speed and field
export const stormDrive = (speedKmS: number, fieldNt: number): number => (speedKmS / 400) ** (4 / 3) * (fieldNt / 5) ** (2 / 3);
// source: field.py, the last closed lines and the band the oval fills, degrees from the magnetic pole
export function ovalBand(reach: number, drive: number): { storm: number; open: number; outer: number; colat: number } {
  const storm = 9 * (1 - Math.exp(-0.28 * drive ** 0.85)), open = Math.asin(Math.min(1, Math.sqrt(1.02 / reach) * (0.92 + 0.035 * storm))) * 180 / Math.PI, outer = Math.min(90, open + 6 + 0.55 * storm);
  return { storm, open, outer, colat: Math.min(80, 0.55 * open + 0.45 * outer) };
}
// source: field.py, share of the wind's flow over the field's cross section that comes down as light
export const ovalPowerW = (reach: number, radiusM: number, densityCm3: number, speedKmS: number, drive: number): number => 0.0033 * Math.PI * (1.5 * reach * radiusM) ** 2 * 0.5 * PROTON_KG * densityCm3 * 1e6 * (speedKmS * 1e3) ** 3 * drive ** 0.9;

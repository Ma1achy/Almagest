import { jupiterMassKg } from '../../../../core/physics/constants';
import { radiusOf } from '../../../../universe/systems/bodies';
import { EARTH_KG, EARTH_M } from '../../../../universe/systems/record';
import { integrateHydrostaticGrid } from '../../../../core/physics/dynamics/hydrostatic';
import { radiogenicDecayFactor } from '../heat';
import type { BodyClass, InsideBodyInput } from '../records';

// source: Weir, Mitchell & Nellis 1996 Phys. Rev. Lett. 76, 1860 fluid hydrogen metallization at 140 GPa (1.4e11 Pa)
const METALLIC_HYDROGEN_PA = 1.4e11;
// source: Nellis et al. 1988 Science 240, 779 ionic water conductivity threshold at ~20 GPa, superionic ice >50 GPa
const SUPERIONIC_ICE_PA = 5.0e10;
// source: Spiegel, Burrows & Milsom 2011 ApJ 727, 57 deuterium burning threshold ~13 Jupiter masses (2.468e28 kg)
const DEUTERIUM_THRESHOLD_KG = 2.468e28;

export function giantStructure(input: InsideBodyInput) {
  const gasShare = Math.min(0.98, Math.max(1e-4, input.gasShare));
  const heavyShare = 1 - gasShare;
  const ironShare = Math.min(0.9, Math.max(0.05, input.ironShare));
  const waterShare = Math.min(0.95 - ironShare, Math.max(0, input.waterShare));
  const massEarth = input.massKg / EARTH_KG;
  const fluxEarth = Math.max(1e-4, input.insolationWm2 / 1361);
  const meanRadiusM = input.radiusM
    ?? radiusOf(massEarth, ironShare, waterShare, gasShare, fluxEarth, Math.max(30, input.surfaceWarmthK), Math.max(0.01, input.ageGyr)) * EARTH_M;

  const isBrownDwarf = input.massKg >= DEUTERIUM_THRESHOLD_KG;
  const isGasGiant = !isBrownDwarf && gasShare >= 0.35;
  const bodyClass: BodyClass = isBrownDwarf ? 'brown-dwarf' : isGasGiant ? 'gas-giant' : 'sub-neptune';

  const rockIronMassShare = heavyShare * (1 - waterShare);
  const iceMassShare = heavyShare * waterShare;

  // source: core and ice-mantle radial boundaries matched to heavy-element mass shares with Hubbard 1984 n=1 H/He polytrope
  const rCoreShare = Math.min(0.42, Math.cbrt(Math.max(0.001, rockIronMassShare * (isGasGiant || isBrownDwarf ? 0.16 : 0.28))));
  const rIceTopShare = iceMassShare > 0.02
    ? Math.min(0.82, Math.cbrt(rCoreShare ** 3 + iceMassShare * (isGasGiant || isBrownDwarf ? 0.25 : 0.72)))
    : rCoreShare;

  // source: integral of 3 * u^2 * sinc(pi * u) over [a, 1] equals (3 / pi^2) * (sin(pi*a)/pi - a*cos(pi*a) + 1/pi ...); normalized per zone so each shell holds its exact mass share
  const sincIntegralFrom = (a: number): number => {
    let sum = 0;
    const stepsN = 32;
    const du = (1 - a) / stepsN;
    for (let k = 0; k < stepsN; k++) {
      const uMid = a + (k + 0.5) * du;
      const arg = Math.PI * uMid;
      const sinc = arg > 1e-5 ? Math.sin(arg) / arg : 1;
      sum += 3 * uMid * uMid * sinc * du;
    }
    return Math.max(1e-4, sum);
  };
  const envIntegral = sincIntegralFrom(rIceTopShare);
  const coreWeight = rockIronMassShare / Math.max(1e-5, rCoreShare ** 3);
  const iceSpanVol = Math.max(1e-5, rIceTopShare ** 3 - rCoreShare ** 3);
  const iceWeight = iceMassShare / iceSpanVol;
  const envPeakWeight = gasShare / envIntegral;

  const topPressurePa = Math.max(1e5, input.surfacePressurePa > 0 ? input.surfacePressurePa : 1e5);
  const { grid, shape } = integrateHydrostaticGrid({
    massKg: input.massKg,
    meanRadiusM,
    spinPeriodS: input.spinPeriodS,
    surfacePressurePa: topPressurePa,
    yieldStrengthPa: 0,
    relaxationIterations: 2,
    sampleAt(u) {
      if (u <= rCoreShare) {
        const coreTaper = 1.15 - 0.30 * ((u / Math.max(1e-3, rCoreShare)) ** 2);
        return { zeroPressureDensityKgM3: 1000 * coreWeight * coreTaper, bulkModulusPa: 0, polytropicExponent: 1, zoneIndex: 0 };
      }
      if (u <= rIceTopShare) {
        const iceU = (u - rCoreShare) / Math.max(1e-3, rIceTopShare - rCoreShare);
        const iceTaper = 1.45 - 0.90 * iceU;
        return { zeroPressureDensityKgM3: 1000 * iceWeight * iceTaper, bulkModulusPa: 0, polytropicExponent: 1, zoneIndex: 1 };
      }
      // source: Hubbard 1984 Planetary Interiors n=1 polytrope profile sinc(pi*u) for H/He giants (gives C/MR^2 ~ 0.25-0.26 on Jupiter, ~0.22 on Saturn)
      const arg = Math.PI * Math.min(0.996, u);
      const sinc = arg > 1e-5 ? Math.sin(arg) / arg : 1;
      return {
        zeroPressureDensityKgM3: Math.max(0.05, 1000 * envPeakWeight * sinc),
        bulkModulusPa: 0,
        polytropicExponent: 1,
        zoneIndex: 2,
      };
    },
  });

  // source: Burrows et al. 1997 ApJ 491, 856 giant & brown dwarf Kelvin-Helmholtz cooling L ~ 3.35e17 W * (M/M_J)^1.64 * (4.5/t)^1.2
  const ageClampedGyr = Math.max(0.02, input.ageGyr);
  const khCoolingW = 3.35e17
    * ((input.massKg / jupiterMassKg) ** 1.64)
    * ((4.5 / ageClampedGyr) ** 1.2)
    * (isGasGiant || isBrownDwarf ? 1 : 0.16);
  const radiogenicW = input.massKg * rockIronMassShare * 3.5e-12 * radiogenicDecayFactor(input.ageGyr);
  const deuteriumW = isBrownDwarf && input.ageGyr < 0.15
    ? 1.5e22 * ((input.massKg / DEUTERIUM_THRESHOLD_KG) ** 2.2) * Math.exp(-input.ageGyr / 0.035)
    : 0;
  const tidalW = input.tidalPowerW ?? 0;
  const surfaceOutflowW = radiogenicW + khCoolingW + tidalW + deuteriumW;
  const areaM2 = 4 * Math.PI * meanRadiusM * meanRadiusM;
  const surfaceFluxWm2 = surfaceOutflowW / areaM2;

  const coreR = rCoreShare * meanRadiusM;
  const iceTopR = rIceTopShare * meanRadiusM;
  let metallicTopR = 0;
  let superionicTopR = coreR;
  let weatherDeckBottomR = meanRadiusM * 0.985;

  for (let i = 0; i < grid.count; i++) {
    const r = grid.radiusM[i]!;
    const p = grid.pressurePa[i]!;
    if (r > iceTopR && p >= METALLIC_HYDROGEN_PA) metallicTopR = r;
    if (r > coreR && r <= iceTopR && p >= SUPERIONIC_ICE_PA) superionicTopR = r;
    if (p >= 1e7) weatherDeckBottomR = r;
  }
  weatherDeckBottomR = Math.min(meanRadiusM - 2000, Math.max(iceTopR + 1000, weatherDeckBottomR));
  return {
    meanRadiusM, isBrownDwarf, bodyClass, topPressurePa, grid, shape, khCoolingW,
    radiogenicW, deuteriumW, tidalW, surfaceOutflowW, surfaceFluxWm2, coreR,
    iceTopR, metallicTopR, superionicTopR, weatherDeckBottomR
  };
}

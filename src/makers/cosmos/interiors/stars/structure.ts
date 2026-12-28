import { luminosityW } from '../../../../core/physics/light/stellar';
import { enrich, inventory, totalMass, type Inventory } from '../../../../universe/elements';
import { solar } from '../../../../universe/time/solar';
import { dwarf, life } from '../../../../universe/systems/bodies';
import { gravityM3KgS2 as G } from '../../../../core/physics/orbits/period';
import { SUN_K, SUN_KG, SUN_M } from '../../../../universe/systems/record';
import { integrateHydrostaticGrid, shellMetricsOf } from '../../../../core/physics/dynamics/hydrostatic';
import type { BodyClass, InsideBodyInput } from '../records';

function birthStarInventory(input: InsideBodyInput): Inventory {
  if (input.elements && totalMass(input.elements) > 0) {
    const s = totalMass(input.elements);
    return inventory(e => input.elements![e] / s);
  }
  const base = enrich(solar, input.metallicityDex ?? 0);
  const s = totalMass(base);
  return inventory(e => base[e] / s);
}

export function stellarStructure(input: InsideBodyInput) {
  const massSun = Math.max(0.075, input.massKg / SUN_KG);
  const msFit = dwarf(massSun);
  const msLifeGyr = life(massSun);
  const meanRadiusM = input.radiusM ?? msFit.radius * SUN_M;
  const radiusSun = meanRadiusM / SUN_M;
  const teffK = input.starTemperatureK && input.starTemperatureK > 0
    ? input.starTemperatureK
    : input.surfaceWarmthK > 800
      ? input.surfaceWarmthK
      : msFit.temperature;
  const lumW = luminosityW(meanRadiusM, teffK);
  const surfaceG = (G * input.massKg) / (meanRadiusM * meanRadiusM);
  // source: Gray 2005 Observation and Analysis of Stellar Photospheres ch. 9 photospheric pressure P ~ (2/3) g / kappa_R (~1e4 Pa on Sun)
  const photospherePa = Math.max(1, 1.05e4 * (surfaceG / 274) * ((SUN_K / Math.max(1500, teffK)) ** 0.65));

  const isEvolvedGiant = input.ageGyr > msLifeGyr || radiusSun > 2.4 * msFit.radius;
  const bodyClass: BodyClass = isEvolvedGiant ? 'giant-star' : 'main-sequence';
  const ageFractionMs = Math.min(1, Math.max(0, input.ageGyr / Math.max(1e-4, msLifeGyr)));
  const birthInv = birthStarInventory(input);

  // source: Chabrier & Baraffe 1997 A&A 327, 1039 full convection <0.35 M_sun; Kippenhahn et al. 2012 ch. 22 CNO convective core >1.25 M_sun
  const fullyConvective = !isEvolvedGiant && massSun < 0.35;
  const upperMainSequence = !isEvolvedGiant && massSun > 1.25;

  const { grid, shape } = integrateHydrostaticGrid({
    massKg: input.massKg,
    meanRadiusM,
    spinPeriodS: input.spinPeriodS,
    surfacePressurePa: photospherePa,
    yieldStrengthPa: 0,
    relaxationIterations: 3,
    sampleAt(u) {
      if (isEvolvedGiant) {
        const coreDrop = Math.exp(-((u / 0.04) ** 2)) * 8e4;
        const envDrop = Math.max(1e-7, (1 - u) ** 2.4) * 1.2;
        return { zeroPressureDensityKgM3: coreDrop + envDrop, bulkModulusPa: 0, polytropicExponent: 1, zoneIndex: 0 };
      }
      const exponent = fullyConvective ? 1.5 : 3.2;
      const profile = Math.max(1e-6, (1 - u * u) ** exponent);
      return { zeroPressureDensityKgM3: 1.5e5 * profile, bulkModulusPa: 0, polytropicExponent: 1, zoneIndex: 0 };
    },
  });

  const { massBetween, rhoBetween } = shellMetricsOf(grid, meanRadiusM, input.massKg);
  return {
    massSun, msFit, msLifeGyr, meanRadiusM, radiusSun, teffK, lumW, photospherePa,
    isEvolvedGiant, bodyClass, ageFractionMs, birthInv, fullyConvective,
    upperMainSequence, grid, shape, massBetween, rhoBetween
  };
}

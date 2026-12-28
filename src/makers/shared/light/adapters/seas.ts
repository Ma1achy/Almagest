import { normalShare } from '../../../../core/physics/light/front.twin';
import type { Result } from '../../../../core/result';
import { evOfNu, umOfNu } from '../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../universe/time/clock';
import { kleinNishina } from '../../../../core/physics/light/spectrum/opacity';
import {
  integrateBandMean,
  integrateBandWatts,
  planckRadianceSiWPerM2SrHz,
  type SpectralBand,
} from '../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { starSpectralShapePerHz } from '../material-law';
import { buildGivesReading, buildTakesReading, type EmissionPart, type GivesReading, type TakesReading } from '../reading';
import type { SeaColumnRecord } from '../records';

// source: Pure liquid water absorption 1/m (Pope & Fry 1997, Appl. Opt. 36, 8710; makers/land/planet-sites/living/water.ts PURE & INFRA).
const PURE_WATER_NM_ABS: readonly [number, number][] = [
  [200, 3.0], [250, 0.08], [300, 0.00467], [350, 0.00089], [400, 0.0045],
  [440, 0.00635], [480, 0.0127], [520, 0.0409], [560, 0.0619], [600, 0.2224],
  [650, 0.340], [700, 0.624], [750, 2.5], [800, 2.1], [900, 6.8], [950, 39],
  [1200, 110], [1450, 3100], [1940, 11500], [2950, 1.2e6], [6100, 2.6e5], [10000, 6.4e4],
  [20000, 2.4e5], [100000, 6.3e4], [1e6, 1.1e4],
];

function waterAbsorptionPerM(um: number, r: SeaColumnRecord): number {
  if (r.liquid === 'lava') return 1e5;
  if (r.liquid === 'methane') {
    // source: Liquid methane/ethane (Titan mares): clear in radar (2.2 cm loss tangent ~ 1e-4, Mitchell et al. 2015 GRL 42, 1340), absorbing in C-H IR bands.
    if (um > 2000) return 0.015;
    if (um > 1.1 && um < 15) return 40;
    return 0.08;
  }
  const nm = um * 1000;
  let pure = PURE_WATER_NM_ABS[PURE_WATER_NM_ABS.length - 1]![1];
  if (nm <= PURE_WATER_NM_ABS[0]![0]) {
    pure = PURE_WATER_NM_ABS[0]![1] * (PURE_WATER_NM_ABS[0]![0] / Math.max(nm, 10)) ** 2;
  } else {
    for (let i = 1; i < PURE_WATER_NM_ABS.length; i++) {
      const [x0, y0] = PURE_WATER_NM_ABS[i - 1]!;
      const [x1, y1] = PURE_WATER_NM_ABS[i]!;
      if (nm <= x1) {
        const t = Math.log(nm / x0) / Math.log(x1 / x0);
        pure = Math.exp(Math.log(y0) + t * Math.log(y1 / y0));
        break;
      }
    }
  }
  // source: Phytoplankton chlorophyll & CDOM absorption (Bricaud et al. 1995, JGR 100, 13321; makers/land/planet-sites/living/water.ts).
  const chl = Math.max(0, r.chlorophyllMgM3 ?? 0.15);
  const cdom = Math.max(0, r.cdomPerM ?? 0.01);
  const silt = Math.max(0, r.siltGM3 ?? 0.05);
  const chlAbs =
    nm >= 380 && nm <= 710
      ? 0.04 * Math.pow(chl, 0.68) * (Math.exp(-(((nm - 440) / 45) ** 2)) + 0.45 * Math.exp(-(((nm - 675) / 18) ** 2)))
      : 0;
  const cdomAbs = nm <= 800 ? (cdom + 0.012 * Math.pow(chl, 0.65)) * Math.min(20, Math.exp(-0.014 * (nm - 440))) : 0;
  const siltAbs = nm <= 1000 ? silt * 0.036 * Math.min(20, Math.exp(-0.0115 * (nm - 440))) : 0;
  return pure + chlAbs + cdomAbs + siltAbs;
}

// source: Klein & Swift 1977 (IEEE J. Ocean. Eng. OE-2, 104) seawater microwave/radio Debye permittivity + optical n = 1.334 Fresnel reflectance.
function seaSurfaceReflectance(nuHz: number, r: SeaColumnRecord): {
  readonly surfaceReflect: number;
  readonly volumeBackscatter: number;
  readonly absorptancePerM: number;
} {
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  if (eV >= 13.6) {
    const keV = eV / 1e3;
    const sigmaPe = 2.1e-22 * (7.5 / 10) ** 4 * Math.max(keV, 0.02) ** -3;
    const sigmaKn = 10 * kleinNishina(eV);
    const albedo = 0.2 * (sigmaKn / (sigmaPe + sigmaKn));
    return { surfaceReflect: albedo, volumeBackscatter: 0, absorptancePerM: 3e3 * (sigmaPe / 1e-22 + 0.02) };
  }

  if (r.liquid === 'lava') {
    return { surfaceReflect: 0.05, volumeBackscatter: 0, absorptancePerM: 1e5 };
  }

  if (r.liquid === 'methane') {
    const n = um > 1000 ? 1.72 : 1.29;
    const rFresnel = normalShare(n);
    return { surfaceReflect: rFresnel, volumeBackscatter: 0.005, absorptancePerM: waterAbsorptionPerM(um, r) };
  }

  let nEff = 1.334;
  if (um > 500) {
    // source: Debye relaxation of 285 K liquid water around 17 GHz (um ~ 1.76e4): static eps_s ~ 80 -> n ~ 8.9, plus ionic conductivity sigma ~ 4 S/m for 35 PSU seawater.
    const fGhz = nuHz / 1e9;
    const epsInf = 4.9;
    const epsStatic = 81;
    const fRelaxGhz = 17.0;
    const epsReal = epsInf + (epsStatic - epsInf) / (1 + (fGhz / fRelaxGhz) ** 2);
    const salinity = Math.max(0, r.salinityPsu ?? 35);
    const sigmaCond = (salinity / 35) * 4.2;
    const epsImag =
      ((epsStatic - epsInf) * (fGhz / fRelaxGhz)) / (1 + (fGhz / fRelaxGhz) ** 2) +
      (17.98 * sigmaCond) / Math.max(fGhz, 1e-7);
    const mag = Math.hypot(epsReal, epsImag);
    const nReal = Math.sqrt(0.5 * (mag + epsReal));
    const kImag = Math.sqrt(Math.max(0, 0.5 * (mag - epsReal)));
    const rMicrowave = ((nReal - 1) ** 2 + kImag ** 2) / ((nReal + 1) ** 2 + kImag ** 2);
    const absM = (4 * Math.PI * kImag) / (um * 1e-6);
    return { surfaceReflect: Math.min(0.995, rMicrowave), volumeBackscatter: 0, absorptancePerM: Math.max(0.5, absM) };
  }
  if (um >= 8 && um <= 14) {
    // source: Liquid water infrared refractive index minimum near 11 um gives emissivity 0.985-0.992 (Masuda et al. 1988, RSE 24, 313).
    nEff = 1.24;
  }
  const rSurf = normalShare(nEff);
  const absPerM = waterAbsorptionPerM(um, r);
  const chl = Math.max(0, r.chlorophyllMgM3 ?? 0.15);
  const silt = Math.max(0, r.siltGM3 ?? 0.05);
  const chalk = Math.max(0, r.chalkPerM ?? 0);
  const backScaPerM =
    um <= 1.2
      ? 0.5 * 1.93e-3 * (0.55 / Math.max(um, 0.2)) ** 4.32 +
        0.018 * (0.3 * Math.pow(chl, 0.62) * (0.55 / Math.max(um, 0.2)) + 0.5 * silt + chalk)
      : 0;
  const volBack = backScaPerM > 0 ? (1 - rSurf) ** 2 * (backScaPerM / (2 * (absPerM + backScaPerM))) : 0;
  return { surfaceReflect: rSurf, volumeBackscatter: Math.min(0.35, volBack), absorptancePerM: absPerM };
}

export function seaGives(
  r: SeaColumnRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const areaM2 = Math.max(0, r.areaM2);
  const depthM = Math.max(0, r.depthM);
  const parts: EmissionPart[] = [];

  const thermal = integrateBandWatts(band, nuHz => {
    const sea = seaSurfaceReflectance(nuHz, r);
    const opaqueShare = 1 - Math.exp(-Math.min(700, sea.absorptancePerM * depthM));
    const emissivity = Math.max(0, (1 - sea.surfaceReflect - sea.volumeBackscatter) * opaqueShare);
    return areaM2 * Math.PI * emissivity * planckRadianceSiWPerM2SrHz(nuHz, r.temperatureK);
  });

  if (thermal.watts > 0) {
    parts.push({
      name: `${r.liquid === 'lava' ? 'Molten lava' : r.liquid === 'methane' ? 'Hydrocarbon' : 'Ocean'} thermal surface emission`,
      family: 'seas',
      mechanism: 'Kirchhoff thermal emission modulated by Fresnel and Debye dielectric emissivity',
      direction: 'hemisphere',
      watts: thermal.watts,
      temperatureK: r.temperatureK,
      basis: 'measured',
      source: 'Masuda et al. 1988 IR sea emissivity + Klein & Swift 1977 microwave permittivity',
    });
  }

  const incidentWm2 = Math.max(0, r.incidentIrradianceWm2 ?? 0);
  if (incidentWm2 > 0) {
    const starK = r.incidentStarK ?? 5772;
    const reflected = integrateBandWatts(band, nuHz => {
      const sea = seaSurfaceReflectance(nuHz, r);
      const refl = sea.surfaceReflect + sea.volumeBackscatter * (1 - Math.exp(-Math.min(700, 2 * sea.absorptancePerM * depthM)));
      return areaM2 * incidentWm2 * starSpectralShapePerHz(nuHz, starK) * refl;
    });
    if (reflected.watts > 0) {
      parts.push({
        name: 'Sea glint and subsurface water-leaving light',
        family: 'seas',
        mechanism: 'Fresnel surface reflection plus Rayleigh/chlorophyll/silt subsurface backscatter',
        direction: 'hemisphere',
        watts: reflected.watts,
        basis: 'measured',
        source: 'Pope & Fry 1997 + Bricaud et al. 1995 (makers/land/planet-sites/living/water.ts)',
      });
    }
  }

  return buildGivesReading({
    address: r.address,
    family: 'seas',
    band,
    moment,
    areaM2,
    parts,
    darkBecause: `Dark, because ${r.liquid} sea at ${Math.round(r.temperatureK)} K without high-energy illumination emits zero photons in '${band.id}'`,
  });
}

export function seaTakes(
  r: SeaColumnRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  const depthM = Math.max(0, r.depthM);
  const meanReflect = integrateBandMean(band, nuHz => {
    const s = seaSurfaceReflectance(nuHz, r);
    return Math.min(0.999, s.surfaceReflect + s.volumeBackscatter * (1 - Math.exp(-Math.min(700, 2 * s.absorptancePerM * depthM))));
  });
  const meanTrans = integrateBandMean(band, nuHz => {
    const s = seaSurfaceReflectance(nuHz, r);
    const intoWater = Math.max(0, 1 - s.surfaceReflect - s.volumeBackscatter);
    const tau = s.absorptancePerM * depthM;
    return tau > 700 ? 0 : intoWater * Math.exp(-tau);
  });
  const meanTau = integrateBandMean(band, nuHz => Math.min(1e6, seaSurfaceReflectance(nuHz, r).absorptancePerM * depthM));
  const umMid = umOfNu(Math.sqrt(band.nuLoHz * band.nuHiHz));
  const forwardSpread = umMid >= 0.3 && umMid <= 0.8 && meanTrans > 0 ? 0.25 * meanTrans : 0;
  const directThrough = meanTrans - forwardSpread;
  const swallowed = Math.max(0, 1 - meanReflect - directThrough - forwardSpread);

  return buildTakesReading({
    address: r.address,
    family: 'seas',
    band,
    reflected: meanReflect,
    letThrough: directThrough,
    swallowed,
    spread: forwardSpread,
    opticalDepth: meanTau,
    basis: 'measured',
    source: 'makers/land/planet-sites/living/water.ts Pope & Fry 1997 + Klein & Swift 1977',
    reason:
      directThrough + forwardSpread > 0.05
        ? `Partially transparent ${r.liquid} column of depth ${depthM} m in '${band.id}'`
        : meanReflect > 0.4
          ? `Strongly Fresnel-reflective ${r.liquid} surface in '${band.id}' (R = ${(meanReflect * 100).toFixed(1)}%)`
          : `Opaque ${r.liquid} skin absorbs '${band.id}' within millimetres to metres`,
  });
}

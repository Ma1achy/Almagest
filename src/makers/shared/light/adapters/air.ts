import { AIR } from '../../../land/surfaces/air';
import { gasScaleM } from '../../../../core/physics/matter/gas-scale';
import { avogadroPerMol, lightSpeedUmS } from '../../../../core/physics/constants';
import type { Result } from '../../../../core/result';
import { evOfNu, umOfNu } from '../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../universe/time/clock';
import { plasmaFrequency } from '../../../../core/physics/light/gas/freefree';
import { gasCrossSection, kleinNishina } from '../../../../core/physics/light/spectrum/opacity';
import { integrateBandMean, integrateBandWatts, maxPlanckArgumentInBand, planckRadianceSiWPerM2SrHz } from '../../../../core/physics/light/spectrum/bands';
import type { SpectralBand, SpectralLine } from '../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import {
  buildGivesReading,
  buildTakesReading,
  partitionVolumeSlab,
  type EmissionPart,
  type GivesReading,
  type TakesReading,
} from '../reading';
import type { AirWindowsRecord } from '../records';

type DepthTable = readonly (readonly [um: number, depth: number])[];

// source: Column optical depths straight down matching makers/land/planet-sites/living/gas.ts (20 kg/m^2 H2O, 6 kg/m^2 CO2, Earth O3 & O2, 1 kg/m^2 CH4).
const VAPOUR_DEPTH: DepthTable = [
  [0.55, 1e-4], [0.68, 0.004], [0.72, 0.05], [0.76, 0.004], [0.82, 0.06], [0.87, 0.003],
  [0.94, 0.5], [1.03, 0.004], [1.13, 0.7], [1.24, 0.02], [1.38, 5], [1.55, 0.04],
  [1.65, 0.02], [1.87, 8], [2.1, 0.06], [2.22, 0.03], [2.45, 1], [2.7, 20], [3.2, 1.5],
  [3.7, 0.12], [4.0, 0.1], [4.6, 0.4], [5.2, 2.5], [6.3, 30], [7.5, 6], [8.5, 0.6],
  [10.0, 0.28], [11.0, 0.27], [12.0, 0.42], [14.0, 0.9], [18.0, 2.5], [22.0, 6],
  [30.0, 20], [60.0, 150], [200.0, 200], [330.0, 15], [450.0, 6], [870.0, 0.8],
  [1300.0, 0.25], [1640.0, 1.2], [2000.0, 0.2], [3300.0, 0.09], [9000.0, 0.02],
  [13500.0, 0.07], [2e4, 0.008], [6e4, 0.001], [1e6, 1e-6],
];

const CO2_DEPTH: DepthTable = [
  [0.75, 1e-9], [1.0, 1e-7], [1.43, 0.02], [1.6, 0.03], [2.01, 0.9], [2.7, 6],
  [3.5, 1e-3], [4.26, 80], [4.8, 0.08], [7.0, 1e-3], [9.4, 0.06], [10.4, 0.05],
  [11.5, 0.01], [13.0, 0.8], [14.0, 6], [15.0, 50], [16.0, 6], [17.2, 0.8],
  [19.0, 0.02], [30.0, 1e-4], [1e6, 1e-9],
];

const OZONE_DEPTH: DepthTable = [
  [0.20, 3], [0.255, 90], [0.29, 11], [0.31, 0.9], [0.33, 0.06], [0.35, 0.002],
  [0.45, 0.003], [0.52, 0.018], [0.60, 0.042], [0.66, 0.018], [0.75, 0.002],
  [0.85, 1e-4], [4.75, 0.03], [9.3, 0.35], [9.6, 1.1], [10.0, 0.2], [10.5, 0.002], [1e6, 1e-9],
];

const OXYGEN_DEPTH: DepthTable = [
  [0.15, 1e4], [0.18, 100], [0.20, 0.4], [0.24, 0.02], [0.688, 0.08], [0.763, 0.4],
  [1.27, 0.05], [2000, 1e-3], [2530, 1.5], [3000, 0.02], [4200, 0.2], [5000, 20],
  [6000, 0.3], [9000, 0.01], [1e5, 0.003], [1e6, 1e-5],
];

const METHANE_DEPTH: DepthTable = [
  [0.6, 1e-5], [0.73, 0.004], [0.89, 0.05], [1.17, 0.2], [1.4, 0.7], [1.7, 1.2],
  [2.3, 3], [3.3, 40], [3.8, 0.3], [5.0, 0.01], [7.6, 15], [8.5, 0.2], [10.0, 1e-3], [1e6, 1e-9],
];

function interpDepth(table: DepthTable, um: number): number {
  if (um <= table[0]![0]) return table[0]![1];
  const idx = table.findIndex(p => p[0] >= um);
  if (idx < 0) return table[table.length - 1]![1];
  const [a, b] = [table[idx - 1]!, table[idx]!];
  const x = Math.log(um / a[0]) / Math.log(b[0] / a[0]);
  return Math.exp(Math.log(a[1]) + x * Math.log(b[1] / a[1]));
}

function curveGrowth(depth: number, columnRatio: number): number {
  if (!(columnRatio > 0)) return 0;
  return depth * (depth > 0.5 ? columnRatio ** 0.6 : columnRatio ** (1 - 0.4 * Math.min(depth / 0.5, 1)));
}

function meanMolarMassKg(r: AirWindowsRecord): number {
  const g = r.gases;
  const h2 = g.h2 ?? 0;
  const he = g.he ?? 0;
  const ch4 = g.ch4 ?? 0;
  const co2 = g.co2 ?? 0;
  const o2 = g.o2 ?? 0;
  const so2 = g.so2 ?? 0;
  const n2 = Math.max(0, 1 - h2 - he - ch4 - co2 - o2 - so2);
  return 0.002 * h2 + 0.004 * he + 0.016 * ch4 + 0.044 * co2 + 0.032 * o2 + 0.064 * so2 + 0.028 * n2;
}

interface AirColumnOptics {
  readonly tauAbs: number;
  readonly tauSca: number;
  readonly ionosphereReflected: boolean;
  readonly plasmaCutoffHz: number;
}

// source: Hydrostatic gas scale height H = R*T/(M*g), ionospheric F2 layer peak (~110-300 km, Budden 1985), molecular bands + X-ray/gamma Bethell-Bergin/Compton column.
export function airScaleM(r: AirWindowsRecord, molarKg = meanMolarMassKg(r)) {
  return gasScaleM({ temperatureK: Math.max(30, r.temperatureK), molarKg }, Math.max(0.1, r.gravityMS2));
}

function airOpticsAtNu(r: AirWindowsRecord, nuHz: number): AirColumnOptics {
  if (!(r.surfacePressurePa > 0)) {
    return { tauAbs: 0, tauSca: 0, ionosphereReflected: false, plasmaCutoffHz: 0 };
  }
  const molarKg = meanMolarMassKg(r);
  const grav = Math.max(0.1, r.gravityMS2);
  const scaleHeightM = airScaleM(r, molarKg);
  const altM = Math.max(0, r.observerAltitudeM);
  const pressureAbovePa = altM > 80 * scaleHeightM ? 0 : r.surfacePressurePa * Math.exp(-altM / scaleHeightM);
  const airMassFactor = 1 / Math.max(0.05, r.zenithCosine ?? 1);
  const columnKgM2 = (pressureAbovePa / grav) * airMassFactor;

  // source: Earth F2 peak n_e ~ 1.0e6 cm^-3 by day (~9 MHz cutoff), 1.2e5 cm^-3 by night (~3.1 MHz), vanishing above ~350 km (40 scale heights).
  const belowIonosphere = altM < 32 * scaleHeightM && r.surfacePressurePa > 1;
  const ionDensityCm3 = belowIonosphere
    ? ((r.daytimeIonosphere ?? true) ? 1.0e6 : 1.2e5) * Math.min(2, Math.sqrt(r.surfacePressurePa / 101325))
    : 0;
  const plasmaCutoffHz = ionDensityCm3 > 0 ? plasmaFrequency(ionDensityCm3) : 0;
  if (plasmaCutoffHz > 0 && nuHz <= plasmaCutoffHz) {
    return { tauAbs: 0, tauSca: 0, ionosphereReflected: true, plasmaCutoffHz };
  }

  if (!(columnKgM2 > 1e-9)) {
    return { tauAbs: 0, tauSca: 0, ionosphereReflected: false, plasmaCutoffHz };
  }

  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  const moleculesPerCm2 = (columnKgM2 * 1e-4) / (molarKg / avogadroPerMol);

  if (eV >= 13.6) {
    // source: Verner et al. 1996 & NIST XCOM C/N/O L-shell (<450 eV) and K-shell (>=450 eV, 1.4e-22 cm^2 at 10 keV) photoelectric + Klein-Nishina + pair cross-sections.
    const h2Share = Math.min(1, Math.max(0, (r.gases.h2 ?? 0) + (r.gases.he ?? 0)));
    const heavyShare = Math.max(0, 1 - h2Share);
    const lightCs = gasCrossSection(nuHz, { h2: 1, hii: 0, oh: 8.69 });
    const heavyAtomsPerMol = 2.0 * heavyShare;
    const sigmaHeavyPe =
      eV < 450
        ? 1.2e-17 * Math.pow(eV / 13.6, -2.4)
        : 1.4e-22 * Math.pow(eV / 1e4, -3.1);
    const sigmaHeavyPair = eV > 1.022e6 ? 53 * lightCs.pair : 0;
    const tauPhotoAndPair =
      moleculesPerCm2 *
      (2 * h2Share * (lightCs.photo + lightCs.pair) + heavyAtomsPerMol * (sigmaHeavyPe + sigmaHeavyPair));
    const electronsPerMolecule = 2 * h2Share + 14.4 * heavyShare;
    const tauCompton = moleculesPerCm2 * electronsPerMolecule * kleinNishina(eV);
    return {
      tauAbs: tauPhotoAndPair,
      tauSca: tauCompton,
      ionosphereReflected: false,
      plasmaCutoffHz,
    };
  }

  let tauAbs = um < 0.145 ? moleculesPerCm2 * 2e-18 : 0;
  const vapourScaleM = Math.max(500, 0.25 * scaleHeightM);
  if (r.wetSurface && r.temperatureK > 220) {
    // source: Clausius-Clapeyron precipitable water column scaling around 20 kg/m^2 at 288 K.
    const surfaceVapourKgM2 = 20 * Math.min(8, Math.exp(0.065 * (r.temperatureK - 288)));
    const vapourAbove = surfaceVapourKgM2 * Math.exp(-altM / vapourScaleM) * airMassFactor;
    tauAbs += curveGrowth(interpDepth(VAPOUR_DEPTH, um), vapourAbove / 20);
  }
  if ((r.gases.co2 ?? 0) > 0) {
    const co2KgM2 = columnKgM2 * r.gases.co2! * (0.044 / molarKg);
    tauAbs += curveGrowth(interpDepth(CO2_DEPTH, um), co2KgM2 / 6);
  }
  if ((r.gases.ch4 ?? 0) > 0) {
    const ch4KgM2 = columnKgM2 * r.gases.ch4! * (0.016 / molarKg);
    tauAbs += curveGrowth(interpDepth(METHANE_DEPTH, um), ch4KgM2);
  }
  if ((r.gases.o2 ?? 0) > 0) {
    const o2Ratio = (r.gases.o2! / 0.21) * (columnKgM2 / 10330);
    tauAbs += curveGrowth(interpDepth(OXYGEN_DEPTH, um), o2Ratio);
    // source: Stratospheric ozone layer centred near 2.8 * H (22-25 km on Earth, makers/land/planet-sites/living/gas.ts).
    const ozoneAboveShare = altM < 2.1 * scaleHeightM ? 1 : altM > 4.5 * scaleHeightM ? 0 : Math.exp(-(((altM - 2.1 * scaleHeightM) / scaleHeightM) ** 2));
    const totalO2ColumnRatio = (r.gases.o2! / 0.21) * (r.surfacePressurePa / grav / 10330);
    tauAbs += interpDepth(OZONE_DEPTH, um) * Math.min(1.5, totalO2ColumnRatio ** 0.4) * ozoneAboveShare * airMassFactor;
  }

  // source: Rayleigh molecular scattering cross-section ~ 4.6e-31 m^2 at 0.55 um for N2/O2 (lambda^-4.08, makers/land/planet-sites/air.ts).
  const rayleighSigmaCm2 = 4.6e-27 * Math.min(1e6, (0.55 / Math.max(um, 0.05)) ** 4.08);
  let tauSca = um <= 10 ? moleculesPerCm2 * rayleighSigmaCm2 : 0;

  const dustV = (r.dustDepthV ?? 0) * Math.exp(-altM / scaleHeightM) * airMassFactor;
  if (dustV > 0 && um <= 40) {
    // source: planet-surfaces air.ts, grains of a micron or two hide every colour alike and send blue light back least; past two microns they hide less
    const dustExt = dustV * Math.min(1, (2 / um) ** 0.8), sent = AIR.mars!.ssa(um);
    tauSca += sent * dustExt;
    tauAbs += (1 - sent) * dustExt;
  }
  const cloudV = altM < 1.5 * scaleHeightM ? (r.cloudOpticalDepthV ?? 0) * airMassFactor : 0;
  if (cloudV > 0 && um <= 300) {
    const cloudIrAbs = um > 2.5 ? 0.48 : 0.01;
    tauSca += (1 - cloudIrAbs) * cloudV;
    tauAbs += cloudIrAbs * cloudV;
  }

  return { tauAbs, tauSca, ionosphereReflected: false, plasmaCutoffHz };
}

export function airGives(
  r: AirWindowsRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const areaM2 = Math.max(0, r.areaM2);
  if (!(r.surfacePressurePa > 0) || !(areaM2 > 0)) {
    return buildGivesReading({
      address: r.address,
      family: 'air-windows',
      band,
      moment,
      areaM2,
      parts: [],
      darkBecause: 'Dark, because an airless world (pressure = 0 Pa) has no atmospheric gas column to radiate',
    });
  }

  const effectiveAirK = Math.max(30, 0.88 * r.temperatureK);
  const thermal = maxPlanckArgumentInBand(band, effectiveAirK) <= 710
    ? integrateBandWatts(band, nuHz => {
      const opt = airOpticsAtNu(r, nuHz);
      if (opt.ionosphereReflected) return 0;
      const emissivity = 1 - (opt.tauAbs > 700 ? 0 : Math.exp(-opt.tauAbs));
      return areaM2 * Math.PI * emissivity * planckRadianceSiWPerM2SrHz(nuHz, effectiveAirK);
    })
    : { watts: 0, meanWattsPerHz: 0 };

  const parts: EmissionPart[] = [];
  if (thermal.watts > 0) {
    parts.push({
      name: 'Atmospheric molecular thermal emission',
      family: 'air-windows',
      mechanism: 'Kirchhoff thermal infrared/microwave emission of H2O, CO2, O3, O2 and CH4 bands',
      direction: 'hemisphere',
      watts: thermal.watts,
      temperatureK: effectiveAirK,
      basis: 'theory',
      source: 'makers/land/planet-sites/living/gas.ts molecular depths + core/physics/light/spectrum/domain.ts planck',
    });
  }

  // source: Mesospheric OH Meinel NIR airglow (~3e-3 W m^-2 around 1.6 um) & [O I] 557.7 nm nightglow (~250 R ~ 9e-7 W m^-2, Chamberlain 1961 Physics of the Aurora and Airglow).
  if ((r.gases.o2 ?? 0) > 0.01 && r.observerAltitudeM < 90000) {
    const airglowLines: SpectralLine[] = [
      {
        name: '[O I] 557.7 nm green nightglow',
        nuCenterHz: lightSpeedUmS / 0.5577,
        sigmaHz: 2e9,
        totalWatts: areaM2 * 9e-7,
      },
      {
        name: 'OH Meinel 1.6 um airglow band',
        nuCenterHz: lightSpeedUmS / 1.6,
        sigmaHz: 1.5e13,
        totalWatts: areaM2 * 2.5e-3,
      },
    ];
    const glow = integrateBandWatts(band, () => 0, airglowLines);
    if (glow.watts > 0) {
      parts.push({
        name: 'Upper-atmosphere airglow',
        family: 'air-windows',
        mechanism: 'Chemiluminescent [O I] 557.7 nm and OH Meinel mesospheric nightglow',
        direction: 'hemisphere',
        watts: glow.watts,
        basis: 'measured',
        source: 'Chamberlain 1961 Physics of the Aurora and Airglow',
      });
    }
  }

  const midOpt = airOpticsAtNu(r, Math.sqrt(band.nuLoHz * band.nuHiHz));
  const darkBecause = midOpt.ionosphereReflected
    ? `Dark, because waves below the ionospheric plasma frequency (${midOpt.plasmaCutoffHz.toExponential(2)} Hz) do not propagate freely`
    : `Dark, because atmospheric gas at ${Math.round(effectiveAirK)} K emits zero UV, X-ray or gamma-ray thermal photons`;

  return buildGivesReading({
    address: r.address,
    family: 'air-windows',
    band,
    moment,
    areaM2,
    parts,
    darkBecause,
  });
}

export function airTakes(
  r: AirWindowsRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  if (!(r.surfacePressurePa > 0)) {
    return buildTakesReading({
      address: r.address,
      family: 'air-windows',
      band,
      reflected: 0,
      letThrough: 1,
      swallowed: 0,
      spread: 0,
      opticalDepth: 0,
      basis: 'theory',
      source: 'Vacuum over airless surface',
      reason: 'No atmosphere present; 100% of incident radiation reaches the surface',
    });
  }

  const ionShare = integrateBandMean(band, nuHz => (airOpticsAtNu(r, nuHz).ionosphereReflected ? 1 : 0));
  if (ionShare >= 0.999) {
    const cutoff = airOpticsAtNu(r, band.nuLoHz).plasmaCutoffHz;
    return buildTakesReading({
      address: r.address,
      family: 'air-windows',
      band,
      reflected: 1,
      letThrough: 0,
      swallowed: 0,
      spread: 0,
      opticalDepth: 100,
      basis: 'theory',
      source: 'Budden 1985 ionospheric plasma cutoff + spectrum/freefree.ts plasmaFrequency',
      reason: `Reflected by ionospheric plasma below ${cutoff.toExponential(2)} Hz`,
    });
  }

  // source: Band-integrated transmission exp(-(tau_abs + tau_sca)) so narrow windows inside wide bands are preserved accurately.
  const meanLetThrough =
    (1 - ionShare) *
    integrateBandMean(band, nuHz => {
      const opt = airOpticsAtNu(r, nuHz);
      if (opt.ionosphereReflected) return 0;
      const tot = opt.tauAbs + opt.tauSca;
      return tot > 700 ? 0 : Math.exp(-tot);
    });
  const effTau = meanLetThrough > 0 ? -Math.log(Math.min(1, meanLetThrough)) : 800;
  const nuMid = Math.sqrt(band.nuLoHz * band.nuHiHz);
  const mid = airOpticsAtNu(r, nuMid);
  const totMid = mid.tauAbs + mid.tauSca;
  const singleAlbedo = totMid > 0 ? mid.tauSca / totMid : 0;
  const rawPart = partitionVolumeSlab(effTau, singleAlbedo, (r.cloudOpticalDepthV ?? 0) > 0 ? 0.7 : 0);

  const reflected = ionShare + (1 - ionShare) * rawPart.reflected;
  const letThrough = (1 - ionShare) * rawPart.letThrough;
  const swallowed = (1 - ionShare) * rawPart.swallowed;
  const spread = (1 - ionShare) * rawPart.spread;

  const reason =
    r.observerAltitudeM > 100000 && letThrough > 0.99
      ? `Observer at ${(r.observerAltitudeM / 1000).toFixed(0)} km lies above the absorbing atmosphere; full space transmission`
      : letThrough < 1e-4
        ? evOfNu(nuMid) >= 10
          ? `Blocked by atmospheric photoelectric and Compton absorption above observer (tau = ${effTau.toExponential(2)})`
          : umOfNu(nuMid) < 0.32
            ? `Blocked by stratospheric ozone Hartley and O2 Schumann-Runge absorption (tau = ${effTau.toFixed(1)})`
            : `Opaque molecular H2O/CO2 absorption wall (tau = ${effTau.toFixed(1)})`
        : letThrough > 0.5
          ? `Atmospheric transmission window in '${band.id}' (transmittance = ${(letThrough * 100).toFixed(1)}%)`
          : `Partial atmospheric window and Rayleigh/aerosol scattering in '${band.id}' (transmittance = ${(letThrough * 100).toFixed(1)}%)`;

  return buildTakesReading({
    address: r.address,
    family: 'air-windows',
    band,
    reflected,
    letThrough,
    swallowed,
    spread,
    asymmetryG: rawPart.asymmetryG,
    opticalDepth: effTau,
    basis: evOfNu(nuMid) >= 10 ? 'theory' : 'measured',
    source: 'makers/land/planet-sites/living/gas.ts + makers/land/planet-sites/air.ts + spectrum/opacity.ts + Budden 1985 ionosphere',
    reason,
  });
}

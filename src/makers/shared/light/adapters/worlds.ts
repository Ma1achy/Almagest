import { exitanceWm2, irradianceWm2, starIrradianceWm2, temperatureKFromFlux } from '../../../../core/physics/light/stellar';
import { astronomicalUnitM, lightSpeedUmS, protonKg, solarLuminosityW } from '../../../../core/physics/constants';
import type { Result } from '../../../../core/result';
import { evOfNu, umOfNu } from '../../../../core/physics/light/spectrum/domain';
import { EARTH_KG, gravity } from '../../../../universe/systems/record';
import type { Moment } from '../../../../universe/time/clock';
import type { Material } from '../../../land/surfaces/materials';
import {
  blackBodySurfaceWatts,
  integrateBandMean, integrateBandWatts,
  planckRadianceSiWPerM2SrHz,
} from '../../../../core/physics/light/spectrum/bands';
import type { SpectralBand, SpectralLine } from '../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { starSpectralShapePerHz, surfaceReflectanceAtNu } from '../material-law';
import { buildGivesReading, buildTakesReading, type EmissionPart, type GivesReading, type TakesReading } from '../reading';
import type { WorldDayNightRecord } from '../records';

const MU0 = 4e-7 * Math.PI;
const PROTON_KG = protonKg;

// source: NASA Jupiter Fact Sheet, mass in kg.
export const JUPITER_KG = 1.898e27;
const SUN_W = solarLuminosityW;
const AU_M = astronomicalUnitM;

function defaultMaterialOf(make: WorldDayNightRecord['worldMake'], warmthK: number): Material {
  switch (make) {
    case 'ice':
      return 'oldIce';
    case 'sea':
      return warmthK < 268 ? 'seaIce' : 'soil';
    case 'cloud':
    case 'giant':
    case 'neptune':
      return 'snow';
    case 'soot':
      return 'lavaRock';
    case 'rock':
      return warmthK > 1000 ? 'lavaRock' : 'basalt';
  }
}

// source: Planet wavelength-dependent geometric/spherical albedo combining surface, clouds, ocean & Rayleigh/CH4 bands.
function worldSphericalAlbedoAtNu(r: WorldDayNightRecord, nuHz: number): number {
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  if (eV >= 13.6) {
    // source: Solar-X-ray scattering & K-shell fluorescence albedo ~ 1.5e-5 on rocky regolith and planetary upper atmospheres (Schmitt et al. 1991 ROSAT Moon; Bhardwaj et al. 2007).
    return eV <= 1e4 ? 1.5e-5 : 1e-4;
  }
  if (r.worldMake === 'giant' || r.worldMake === 'neptune' || r.worldMake === 'cloud') {
    if (um < 0.35) return 0.45;
    if (um <= 0.75) return r.worldMake === 'cloud' ? 0.72 : 0.50;
    if (um <= 2.5) {
      const ch4Dip = (r.gases?.ch4 ?? (r.worldMake === 'giant' ? 0.002 : 0.02)) > 0 ? 0.45 : 0.85;
      return 0.35 * ch4Dip;
    }
    if (um <= 250) return 0.03;
    return 0.08;
  }
  const mat = r.surfaceMaterial ?? defaultMaterialOf(r.worldMake, r.warmthK);
  const surfR = surfaceReflectanceAtNu(mat, nuHz, r.worldMake === 'sea' ? 0.8 : 0, 0.35).reflectance;
  if (r.worldMake === 'sea' && um >= 0.35 && um <= 25) {
    const seaFraction = 0.7;
    const waterR = um > 2.5 ? 0.02 : um < 0.55 ? 0.08 : 0.04;
    const cloudShare = r.pressurePa > 10000 ? 0.45 : 0;
    const clearR = seaFraction * waterR + (1 - seaFraction) * surfR;
    return cloudShare * (um <= 2.5 ? 0.6 : 0.03) + (1 - cloudShare) * clearR;
  }
  return surfR;
}

// source: Giant planet Kelvin-Helmholtz internal heat flux (Jupiter ~5.4 W m^-2 at 4.5 Gyr, scaling as M^1.6 / age^1.2; kinds/cosmos/aurora/magnetism.ts).
const giantCoolingW = (r: WorldDayNightRecord) => 3.35e17 * Math.pow(r.massKg / JUPITER_KG, 1.6) * Math.pow(4.5 / Math.max(r.ageGyr, 0.1), 1.2);

// source: Day-night temperature swing adapted from kinds/land/planet/living/ground/heat.ts swing(p).
function dayNightTemperatures(r: WorldDayNightRecord, subsolarWm2: number): {
  readonly dayK: number;
  readonly nightK: number;
  readonly internalFluxWm2: number;
} {
  const grav = Math.max(0.05, gravity({ mass: r.massKg, radius: r.radiusM }));
  const giantInternalW =
    r.worldMake === 'giant' || r.worldMake === 'neptune'
      ? giantCoolingW(r)
      : 0;
  const internalFluxWm2 =
    (r.tidalHeatWm2 ?? 0) + (giantInternalW > 0 ? giantInternalW / (4 * Math.PI * r.radiusM * r.radiusM) : 0);

  const bondAlbedo = worldSphericalAlbedoAtNu(r, lightSpeedUmS / 0.55);
  const absorbedMeanWm2 = 0.25 * (1 - bondAlbedo) * subsolarWm2;
  const totalMeanWm2 = absorbedMeanWm2 + internalFluxWm2;
  const eqMeanK = totalMeanWm2 > 0 ? temperatureKFromFlux(totalMeanWm2, 0.95) : r.warmthK;
  const baseMeanK = Math.max(r.warmthK, eqMeanK);

  if (r.worldMake === 'giant' || r.worldMake === 'neptune') {
    const hotSwing = Math.min(280, 0.18 * Math.max(0, baseMeanK - 400));
    const t4 = baseMeanK ** 4;
    const dayK = baseMeanK + hotSwing;
    const nightK = Math.pow(Math.max(30 ** 4, 2 * t4 - dayK ** 4), 0.25);
    return { dayK, nightK, internalFluxWm2 };
  }

  const damp = 1 + Math.pow(r.pressurePa / grav / 80, 0.55);
  const dayFactor = Math.min(3, Math.pow(Math.max(600, r.rotationDayS) / 86400, 0.25));
  const halfSwing = Math.min(0.45 * baseMeanK, (140 / damp) * dayFactor * (r.worldMake === 'sea' ? 1.0 : 1.25));
  const nightK = Math.max(15, baseMeanK - halfSwing);
  const dayK = Math.pow(Math.max(nightK ** 4, 2 * baseMeanK ** 4 - nightK ** 4), 0.25);
  return { dayK, nightK, internalFluxWm2 };
}

// source: Planetary magnetic dynamo & solar-wind magnetospheric auroral/radio coupling (kinds/cosmos/aurora/magnetism.ts + Zarka 1998 radiometric Bode's law P_radio ~ 2e-3 P_mag).
function magnetospherePowers(r: WorldDayNightRecord, subsolarWm2: number): {
  readonly surfaceFieldT: number;
  readonly auroralUvOptW: number;
  readonly auroralXrayW: number;
  readonly cyclotronRadioW: number;
  readonly cyclotronMaxHz: number;
} {
  let surfaceFieldT = 0;
  if (r.worldMake === 'giant' || r.worldMake === 'neptune') {
    const lumIntW = giantCoolingW(r);
    surfaceFieldT =
      4.2e-4 *
      Math.pow((r.massKg / JUPITER_KG) * (lumIntW / 3.35e17) ** 2 * (7.149e7 / r.radiusM) ** 7, 1 / 6) *
      (r.worldMake === 'giant' ? 1 : 0.3);
  } else {
    const coreFlux = 0.03 * Math.sqrt(r.massKg / EARTH_KG) * Math.pow(4.5 / Math.max(r.ageGyr, 0.3), 1.2) - 0.012;
    if (coreFlux > 0 && r.rotationDayS < 60 * 86400) {
      surfaceFieldT = (Math.sqrt(2 * MU0 * 0.63 * Math.cbrt(1.1e4) * Math.pow(coreFlux, 2 / 3)) / 3.5) * 0.55;
    }
  }
  if (!(surfaceFieldT > 1e-7) || !(r.starDistanceM > 0)) {
    return { surfaceFieldT: 0, auroralUvOptW: 0, auroralXrayW: 0, cyclotronRadioW: 0, cyclotronMaxHz: 0 };
  }
  const youngWind = Math.min(60, Math.pow(4.6 / Math.max(r.starAgeGyr ?? 4.6, 0.1), 1.5));
  const vWindMS = 4.3e5;
  const nWindM3 = 6.5e6 * youngWind * subsolarWm2 / irradianceWm2(SUN_W, AU_M);
  const pWindPa = PROTON_KG * nWindM3 * vWindMS * vWindMS;
  const magnetopauseRadii = Math.pow(2.88 * surfaceFieldT, 1 / 3) / Math.pow(2 * MU0 * Math.max(pWindPa, 1e-18), 1 / 6);
  if (magnetopauseRadii <= 1.05) {
    return { surfaceFieldT: 0, auroralUvOptW: 0, auroralXrayW: 0, cyclotronRadioW: 0, cyclotronMaxHz: 0 };
  }
  const crossSectionM2 = Math.PI * (magnetopauseRadii * r.radiusM) ** 2;
  const windKineticW = 0.5 * PROTON_KG * nWindM3 * vWindMS ** 3 * crossSectionM2;
  // source: Polar electron gyrofrequency f_ce = e * B_polar / (2 * pi * m_e) = 28 GHz/T * (2 * B_eq).
  const cyclotronMaxHz = 2.799249e10 * (2 * surfaceFieldT);
  return {
    surfaceFieldT,
    auroralUvOptW: 2.5e-3 * windKineticW,
    auroralXrayW: 3e-6 * windKineticW,
    cyclotronRadioW: 2e-5 * windKineticW,
    cyclotronMaxHz,
  };
}

export function worldGives(
  r: WorldDayNightRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const hemisphereAreaM2 = 2 * Math.PI * r.radiusM * r.radiusM;
  const crossSectionM2 = Math.PI * r.radiusM * r.radiusM;
  const suns = [r, ...r.otherSuns ?? []].map(sun => ({
    temperatureK: sun.starTemperatureK,
    fluxWm2: sun.starDistanceM > 0 ? starIrradianceWm2(sun.starRadiusM, sun.starTemperatureK, sun.starDistanceM) : 0,
  }));
  const subsolarFluxWm2 = suns.reduce((sum, sun) => sum + sun.fluxWm2, 0);
  const { dayK, nightK } = dayNightTemperatures(r, subsolarFluxWm2);
  const parts: EmissionPart[] = [];

  if (!r.traceReflections && subsolarFluxWm2 > 0) {
    const reflectedDay = integrateBandWatts(band, nuHz => {
      const alb = worldSphericalAlbedoAtNu(r, nuHz);
      const fluxWm2Hz = suns.reduce((sum, sun) => sum + sun.fluxWm2 * starSpectralShapePerHz(nuHz, sun.temperatureK), 0);
      return crossSectionM2 * fluxWm2Hz * alb;
    });
    if (reflectedDay.watts > 0) {
      parts.push({
        name: 'Dayside reflected starlight',
        family: 'worlds-day-night',
        mechanism: 'Wavelength-dependent spherical albedo of clouds, air, sea and regolith',
        direction: 'dayside',
        watts: reflectedDay.watts,
        basis: 'theory',
        source: 'makers/shared/light/material-law.ts + Schmitt et al. 1991 X-ray scattering',
      });
    }
  }

  const dayThermal = integrateBandWatts(band, nuHz => {
    const eps = Math.max(0.02, 1 - worldSphericalAlbedoAtNu(r, nuHz));
    return hemisphereAreaM2 * Math.PI * eps * planckRadianceSiWPerM2SrHz(nuHz, dayK);
  });
  if (dayThermal.watts > 0) {
    parts.push({
      name: 'Dayside thermal emission',
      family: 'worlds-day-night',
      mechanism: 'Planck thermal radiation of solar-heated dayside hemisphere',
      direction: 'dayside',
      watts: dayThermal.watts,
      temperatureK: dayK,
      basis: 'theory',
      source: 'kinds/land/planet/living/ground/heat.ts + core/physics/light/spectrum/domain.ts planck',
    });
  }

  const nightThermal = integrateBandWatts(band, nuHz => {
    const eps = Math.max(0.02, 1 - worldSphericalAlbedoAtNu(r, nuHz));
    return hemisphereAreaM2 * Math.PI * eps * planckRadianceSiWPerM2SrHz(nuHz, nightK);
  });
  if (nightThermal.watts > 0) {
    parts.push({
      name: 'Nightside thermal emission',
      family: 'worlds-day-night',
      mechanism:
        r.worldMake === 'giant' || r.worldMake === 'neptune'
          ? 'Nightside thermal infrared sustained by Kelvin-Helmholtz internal heat'
          : 'Planck thermal radiation of cooling nightside hemisphere',
      direction: 'nightside',
      watts: nightThermal.watts,
      temperatureK: nightK,
      basis: 'theory',
      source: 'engine/simulate/worlds/light/heat.ts + kinds/land/planet/living/ground/heat.ts',
    });
  }

  if ((r.nightCityPowerW ?? 0) > 0) {
    const cityLamp = blackBodySurfaceWatts(
      band,
      3200,
      r.nightCityPowerW! / exitanceWm2(3200),
    );
    if (cityLamp.watts > 0) {
      parts.push({
        name: 'Nightside settlement lights',
        family: 'worlds-day-night',
        mechanism: 'Upward artificial lighting escaping nightside cities',
        direction: 'nightside',
        watts: cityLamp.watts,
        temperatureK: 3200,
        basis: 'theory',
        source: 'Nightside civilisation lamp leakage',
      });
    }
  }

  if (r.worldMake === 'giant' || r.worldMake === 'neptune' || (r.pressurePa > 20000 && r.worldMake === 'sea')) {
    // source: Convective storm lightning flashes (9500 K optical plasma, ~1e9 W global optical on Jupiter/Earth, kinds/land/planet/giants/night.ts).
    const flashOpticalW = r.worldMake === 'giant' ? 4e9 : 5e7;
    const flash = blackBodySurfaceWatts(
      band,
      9500,
      flashOpticalW / exitanceWm2(9500),
    );
    if (flash.watts > 0) {
      parts.push({
        name: 'Nightside storm lightning',
        family: 'worlds-day-night',
        mechanism: '9500 K convective storm lightning plasma flashes',
        direction: 'nightside',
        watts: flash.watts,
        temperatureK: 9500,
        basis: 'measured',
        source: 'kinds/land/planet/giants/night.ts flashOf',
      });
    }
  }

  const mag = magnetospherePowers(r, subsolarFluxWm2);
  if (mag.surfaceFieldT > 0) {
    const isH2 = r.worldMake === 'giant' || r.worldMake === 'neptune';
    const auroraLines: SpectralLine[] = isH2
      ? [
          { name: 'H2 Lyman/Werner FUV aurora', nuCenterHz: lightSpeedUmS / 0.125, sigmaHz: 2e14, totalWatts: 0.75 * mag.auroralUvOptW },
          { name: 'H-alpha auroral oval', nuCenterHz: lightSpeedUmS / 0.6563, sigmaHz: 5e11, totalWatts: 0.18 * mag.auroralUvOptW },
          { name: 'H3+ 3.4 um IR aurora', nuCenterHz: lightSpeedUmS / 3.42, sigmaHz: 4e12, totalWatts: 0.07 * mag.auroralUvOptW },
        ]
      : [
          { name: '[O I] 557.7 nm aurora', nuCenterHz: lightSpeedUmS / 0.5577, sigmaHz: 4e11, totalWatts: 0.45 * mag.auroralUvOptW },
          { name: 'N2 LBH FUV aurora', nuCenterHz: lightSpeedUmS / 0.145, sigmaHz: 1.5e14, totalWatts: 0.40 * mag.auroralUvOptW },
          { name: '[O I] 630.0 nm red aurora', nuCenterHz: lightSpeedUmS / 0.630, sigmaHz: 4e11, totalWatts: 0.15 * mag.auroralUvOptW },
        ];
    const aurUvOpt = integrateBandWatts(band, () => 0, auroraLines);
    const aurXray = integrateBandWatts(band, nuHz => {
      const eV = evOfNu(nuHz);
      if (eV < 150 || eV > 3000) return 0;
      const shape = Math.exp(-eV / 450);
      return (mag.auroralXrayW * shape) / (450 * 2.417989e14 * Math.exp(-150 / 450));
    });
    if (aurUvOpt.watts + aurXray.watts > 0) {
      parts.push({
        name: 'Auroral oval UV, optical and soft X-ray emission',
        family: 'worlds-day-night',
        mechanism: 'Magnetospheric electron precipitation and heavy-ion charge-exchange aurora',
        direction: 'beamed',
        watts: aurUvOpt.watts + aurXray.watts,
        halfAngleRad: 0.55,
        bipolar: true,
        basis: 'measured',
        source: 'kinds/cosmos/aurora/magnetism.ts ovalOf + kinds/land/planet/giants/night.ts auroraOf',
      });
    }

    const radioLoHz = Math.max(1e4, 0.01 * mag.cyclotronMaxHz);
    if (mag.cyclotronMaxHz > radioLoHz) {
      const cyc = integrateBandWatts(band, nuHz => {
        if (nuHz < radioLoHz || nuHz > mag.cyclotronMaxHz) return 0;
        return mag.cyclotronRadioW / (nuHz * Math.log(mag.cyclotronMaxHz / radioLoHz));
      });
      if (cyc.watts > 0) {
        parts.push({
          name: 'Auroral cyclotron maser radio emission',
          family: 'worlds-day-night',
          mechanism: 'Coherent electron-cyclotron maser instability up to polar gyrofrequency',
          direction: 'beamed',
          watts: cyc.watts,
          halfAngleRad: 0.65,
          bipolar: true,
          basis: 'measured',
          source: 'Zarka 1998, JGR 103, 20159 radiometric Bode law',
        });
      }
    }
  }

  if (r.cometActive && subsolarFluxWm2 > 10) {
    // source: Solar-wind heavy-ion charge-exchange soft X-rays from comet coma (Lisse et al. 1996, Science 274, 205, ~4e15 erg/s = 4e8 W at 1 AU for active comet).
    const comaXrayW = 4e8 * (subsolarFluxWm2 / 1361) * Math.min(4, (r.radiusM / 2000) ** 2);
    const comaX = integrateBandWatts(band, nuHz => {
      const eV = evOfNu(nuHz);
      if (eV < 150 || eV > 1200) return 0;
      return comaXrayW / ((1200 - 150) * 2.417989e14);
    });
    if (comaX.watts > 0) {
      parts.push({
        name: 'Coma solar-wind charge-exchange X-rays',
        family: 'worlds-day-night',
        mechanism: 'Highly ionised O7+/C6+ solar-wind charge transfer on outgassed water/CO coma',
        direction: 'isotropic',
        watts: comaX.watts,
        basis: 'measured',
        source: 'Lisse et al. 1996, Science 274, 205',
      });
    }
  }

  return buildGivesReading({
    address: r.address,
    family: 'worlds-day-night',
    band,
    moment,
    areaM2: 4 * Math.PI * r.radiusM * r.radiusM,
    parts,
    darkBecause: `Dark, because world '${r.address}' (T_day = ${Math.round(dayK)} K, T_night = ${Math.round(nightK)} K) produces no high-energy gamma-ray photons in '${band.id}'`,
  });
}

export function worldTakes(
  r: WorldDayNightRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  const reflected = integrateBandMean(band, nuHz => worldSphericalAlbedoAtNu(r, nuHz));
  return buildTakesReading({
    address: r.address,
    family: 'worlds-day-night',
    band,
    reflected,
    letThrough: 0,
    swallowed: 1 - reflected,
    spread: 0,
    opticalDepth: 1e9,
    basis: 'theory',
    source: 'Planetary cross-section spherical albedo + Kirchhoff absorption',
    reason: `Opaque planetary globe (${r.worldMake}) reflects ${(reflected * 100).toFixed(2)}% and absorbs ${((1 - reflected) * 100).toFixed(2)}% in '${band.id}'`,
  });
}

import { avogadroPerMol, lightSpeedUmS } from '../../../../core/physics/constants';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { eye as cieCurve } from '../../../../core/physics/light/colour/pigment';
import { succeeded, type Result } from '../../../../core/result';
import { restBandOf } from '../../../../core/physics/light/spectrum/shift';
import { W_M2_HZ_PER_NMGY } from '../../../../core/physics/light/planck';
import { H } from '../../../../core/physics/light/spectrum/domain';
import { steps, type Moment } from '../../../../universe/time/clock';
import { hydrogen } from '../../../../universe/time/light';
import { magnitudeOfNmgy } from '../../../../universe/units';
import { apertureFor } from '../../../cosmos/galaxy/physics/spectrum/band';
import { H21 } from '../../../../core/physics/light/gas/lines';
import {
  LIGHT_SPEED_M_S,
  TWELVE_BANDS,
  bandAroundUm,
  bandFromUm,
  bandWidthHz,
  integrateBandMean,
  planckRadianceSiWPerM2SrHz,
  type BandId12,
  type SpectralBand,
} from '../../../../core/physics/light/spectrum/bands';
import {
  directionalIntensityWPerSr,
  gives,
  type LightAddress,
  type ResolveOptions,
} from '../face';
import { aggregateChildrenGives, decomposeSystemChildren } from '../levels';
import type {
  StarCoronaRecord,
  Vec3,
} from '../records';
import { withNightCityPower, type EmitterRecord } from './emit';
import { sourcesForPlace } from '../sources/place';
import type { PlaceSourcesQuery } from '../sources/records';

// source: 1 nanomaggy = 3.631e-32 W m^-2 Hz^-1 (core/physics/light/planck.ts); 1 Jansky = 1e-26 W m^-2 Hz^-1.
const WM2_HZ_PER_JY = 1e-26;
const AVOGADRO = avogadroPerMol;

export interface FrameLight {
  readonly unitWm2SrHz: number;
  readonly whiteWm2SrHz: number;
}

export interface StarTreeFeedReading {
  readonly address: string;
  readonly bandId: string;
  readonly totalWatts: number;
  readonly intensityWPerSr: number;
  readonly irradianceWm2: number;
  readonly fluxDensityNmgy: number;
  readonly abMagnitude: number | null;
}

export interface TelescopeFeedReading {
  readonly address: string;
  readonly observedBand: SpectralBand;
  readonly restBand: SpectralBand;
  readonly redshiftZ: number;
  readonly igmTransmission: number;
  readonly fluxDensityJy: number;
  readonly fluxDensityNmgy: number;
  readonly abMagnitude: number | null;
  readonly collectedPhotonsPerS: number;
  readonly diffractionLimitArcsec: number;
}

export interface ReceptorResponse {
  readonly id: string;
  readonly umLo: number;
  readonly umHi: number;
  readonly irradianceWm2: number;
}

export interface SensesFeedReading {
  readonly photopicLux: number;
  readonly visibleIrradianceWm2: number;
  readonly thermalWarmthWm2: number;
  readonly uvHazardWm2: number;
  readonly receptors: readonly ReceptorResponse[];
}

export interface LifeWebFeedReading {
  readonly par400To700Wm2: number;
  readonly ppfdUmolM2S: number;
  readonly nirPhotosynthetic700To1100Wm2: number;
  readonly uvb280To315Wm2: number;
  readonly uvc100To280Wm2: number;
  readonly midIrThermalWm2: number;
}

export interface CivilisationObservableReading {
  readonly observerDistanceM: number;
  readonly observerMoment: Moment;
  readonly emittedMoment: Moment;
  readonly lightLagS: number;
  readonly opticalDeficitShare: number;
  readonly midIrExcessRatio: number;
  readonly nightLightsWatts: number;
  readonly radioFluxDensityJy: number;
  readonly beacon1420FluxWm2: number;
  readonly twelveBandWatts: Readonly<Record<BandId12, number>>;
}

export function frameLookFeed(
  band: SpectralBand,
  whiteReferenceTemperatureK = 5772,
): FrameLight {
  const whiteWm2SrHz = integrateBandMean(band, nuHz => planckRadianceSiWPerM2SrHz(nuHz, whiteReferenceTemperatureK));
  return {
    unitWm2SrHz: W_M2_HZ_PER_NMGY,
    whiteWm2SrHz: Math.max(W_M2_HZ_PER_NMGY, whiteWm2SrHz),
  };
}

export function starTreeFeed(
  address: LightAddress,
  distanceM: number,
  toObserverDir: Vec3,
  moment: Moment,
  band: SpectralBand,
  options: ResolveOptions = {},
): Result<StarTreeFeedReading, LightFault> {
  const gRes = gives(address, moment, band, options);
  if (!gRes.ok) return gRes;
  const g = gRes.value;
  const intensityWPerSr = directionalIntensityWPerSr(g, toObserverDir);
  const d2 = Math.max(1, distanceM * distanceM);
  const irradianceWm2 = intensityWPerSr / d2;
  const widthHz = bandWidthHz(band);
  const fNuWm2Hz = widthHz > 0 ? irradianceWm2 / widthHz : g.meanWattsPerHz / (4 * Math.PI * d2);
  const nmgy = fNuWm2Hz / W_M2_HZ_PER_NMGY;
  return succeeded({
    address: g.address,
    bandId: band.id,
    totalWatts: g.totalWatts,
    intensityWPerSr,
    irradianceWm2,
    fluxDensityNmgy: nmgy,
    abMagnitude: nmgy > 0 ? magnitudeOfNmgy(nmgy) : null,
  });
}

export function telescopeFeed(
  address: LightAddress,
  luminosityDistanceM: number,
  redshiftZ: number,
  apertureDiameterM: number,
  moment: Moment,
  observedBand: SpectralBand,
  options: ResolveOptions = {},
): Result<TelescopeFeedReading, LightFault> {
  const z = Math.max(0, redshiftZ);
  const shifted = restBandOf(observedBand, 1 + z);
  if (!shifted.ok) return shifted;
  const restBand = shifted.value;

  const gRes = gives(address, moment, restBand, options);
  if (!gRes.ok) return gRes;
  const g = gRes.value;

  const obsCenterUm = Math.sqrt(observedBand.umLo * observedBand.umHi);
  const igmTrans = z > 0 ? hydrogen(obsCenterUm, z, 0) : 1;
  const areaSphereM2 = 4 * Math.PI * Math.max(1, luminosityDistanceM) ** 2;
  const obsWidthHz = Math.max(1e-30, bandWidthHz(observedBand));
  // source: Hogg 1999, astro-ph/9905116 eq. 22: F_nu(nu_obs) = (1+z) L_nu((1+z) nu_obs) / (4 pi d_L^2), so the flux of the whole band is L of the rest band / (4 pi d_L^2).
  const observedIrradianceWm2 = (g.totalWatts * igmTrans) / areaSphereM2;
  const fNuWm2Hz = observedIrradianceWm2 / obsWidthHz;
  const jy = fNuWm2Hz / WM2_HZ_PER_JY;
  const nmgy = fNuWm2Hz / W_M2_HZ_PER_NMGY;

  const collectorAreaM2 = Math.PI * (0.5 * Math.max(1e-4, apertureDiameterM)) ** 2;
  const meanNuHz = Math.sqrt(observedBand.nuLoHz * observedBand.nuHiHz);
  const photonEnergyJ = H * 1e-7 * meanNuHz;
  const collectedPhotonsPerS = photonEnergyJ > 0 ? (observedIrradianceWm2 * collectorAreaM2) / photonEnergyJ : 0;

  // source: Diffraction limit theta = 1.22 * lambda / D in arcseconds (spectrum/band.ts apertureFor inverse).
  const oneArcsecApertureM = apertureFor(obsCenterUm, 1);
  const diffractionLimitArcsec = apertureDiameterM > 0 ? oneArcsecApertureM / apertureDiameterM : Infinity;

  return succeeded({
    address: g.address,
    observedBand,
    restBand,
    redshiftZ: z,
    igmTransmission: igmTrans,
    fluxDensityJy: jy,
    fluxDensityNmgy: nmgy,
    abMagnitude: nmgy > 0 ? magnitudeOfNmgy(nmgy) : null,
    collectedPhotonsPerS,
    diffractionLimitArcsec,
  });
}

export function sensesFeed(
  baseQuery: Omit<PlaceSourcesQuery, 'band'>,
  customReceptors: readonly { readonly id: string; readonly umLo: number; readonly umHi: number }[] = [],
): Result<SensesFeedReading, LightFault> {
  const visBand = bandFromUm(0.38, 0.75, 'visible', 'Visible');
  if (!visBand.ok) return visBand;
  const visSources = sourcesForPlace({ ...baseQuery, band: visBand.value });
  if (!visSources.ok) return visSources;

  // source: CIE 1931 photopic luminous efficacy K_m = 683 lm/W weighted across 5 visible sub-bands via core/physics/light/colour/pigment.ts Wyman-Sloan-Shirley V(lambda).
  let photopicLux = 0;
  const slices = [0.41, 0.48, 0.555, 0.62, 0.69];
  for (const um of slices) {
    const sub = bandFromUm(um - 0.035, um + 0.035, `lux-${um}`);
    if (!sub.ok) return sub;
    const subSrc = sourcesForPlace({ ...baseQuery, band: sub.value });
    if (!subSrc.ok) return subSrc;
    const vLambda = Math.max(0, cieCurve(um * 1000)[1]);
    photopicLux += 683 * vLambda * subSrc.value.totalIrradianceWm2;
  }

  const irBand = bandFromUm(0.75, 100, 'thermal-sense', 'Thermal warmth');
  if (!irBand.ok) return irBand;
  const irSources = sourcesForPlace({ ...baseQuery, band: irBand.value });
  if (!irSources.ok) return irSources;

  const uvBand = bandFromUm(0.10, 0.32, 'uv-hazard', 'Actinic UV');
  if (!uvBand.ok) return uvBand;
  const uvSources = sourcesForPlace({ ...baseQuery, band: uvBand.value });
  if (!uvSources.ok) return uvSources;

  const receptors: ReceptorResponse[] = [];
  for (const rec of customReceptors) {
    const b = bandFromUm(rec.umLo, rec.umHi, rec.id, rec.id);
    if (!b.ok) return b;
    const s = sourcesForPlace({ ...baseQuery, band: b.value });
    if (!s.ok) return s;
    receptors.push({ id: rec.id, umLo: rec.umLo, umHi: rec.umHi, irradianceWm2: s.value.totalIrradianceWm2 });
  }

  return succeeded({
    photopicLux,
    visibleIrradianceWm2: visSources.value.totalIrradianceWm2,
    thermalWarmthWm2: irSources.value.totalIrradianceWm2,
    uvHazardWm2: uvSources.value.totalIrradianceWm2,
    receptors,
  });
}

export function lifeWebFeed(
  baseQuery: Omit<PlaceSourcesQuery, 'band'>,
): Result<LifeWebFeedReading, LightFault> {
  const askBand = (loUm: number, hiUm: number, id: string): Result<number, LightFault> => {
    const b = bandFromUm(loUm, hiUm, id, id);
    if (!b.ok) return b;
    const s = sourcesForPlace({ ...baseQuery, band: b.value });
    return s.ok ? succeeded(s.value.totalIrradianceWm2) : s;
  };

  const par = askBand(0.40, 0.70, 'par');
  if (!par.ok) return par;
  const nir = askBand(0.70, 1.10, 'nir-par');
  if (!nir.ok) return nir;
  const uvb = askBand(0.28, 0.315, 'uvb');
  if (!uvb.ok) return uvb;
  const uvc = askBand(0.10, 0.28, 'uvc');
  if (!uvc.ok) return uvc;
  const midIr = askBand(2.5, 25, 'mid-ir');
  if (!midIr.ok) return midIr;

  // source: Mean PAR photon energy at 550 nm is h*c / 0.55 um = 3.61e-19 J -> 4.57 umol photons m^-2 s^-1 per W m^-2 (McCree 1972, Agric. Meteorol. 10, 443).
  const meanParPhotonJ = (H * 1e-7 * lightSpeedUmS) / 0.55;
  const ppfdUmolM2S = (par.value / meanParPhotonJ / AVOGADRO) * 1e6;

  return succeeded({
    par400To700Wm2: par.value,
    ppfdUmolM2S,
    nirPhotosynthetic700To1100Wm2: nir.value,
    uvb280To315Wm2: uvb.value,
    uvc100To280Wm2: uvc.value,
    midIrThermalWm2: midIr.value,
  });
}

export function civilisationsFeed(input: {
  readonly systemAddress: string;
  readonly star: StarCoronaRecord;
  readonly worlds: readonly EmitterRecord[];
  readonly swarm?: EmitterRecord;
  readonly towns?: readonly EmitterRecord[];
  readonly observerDistanceM: number;
  readonly observerMoment: Moment;
}): Result<CivilisationObservableReading, LightFault> {
  const lightLagS = Math.max(0, input.observerDistanceM) / LIGHT_SPEED_M_S;
  const emittedMoment = input.observerMoment - steps(lightLagS);

  const childrenWithCiv = [
    ...decomposeSystemChildren({
      star: input.star,
      worlds: input.worlds,
      swarm: input.swarm,
    }),
    ...(input.towns ?? []).map(t => ({ address: t })),
  ];
  const bareChildren = decomposeSystemChildren({
    star: input.star,
    worlds: input.worlds.map(w => withNightCityPower(w, 0)),
  });

  const twelveBandWatts = {} as Record<BandId12, number>;
  let visCivW = 0;
  let visBareW = 0;
  let midIrCivW = 0;
  let midIrBareW = 0;
  let radioCivW = 0;
  let radioWidthHz = 1;

  for (const band of TWELVE_BANDS) {
    const civRes = aggregateChildrenGives(input.systemAddress, 'stars-and-corona', childrenWithCiv, emittedMoment, band);
    if (!civRes.ok) return civRes;
    const bareRes = aggregateChildrenGives(input.systemAddress, 'stars-and-corona', bareChildren, emittedMoment, band);
    if (!bareRes.ok) return bareRes;

    twelveBandWatts[band.id] = civRes.value.totalWatts;
    if (band.id === 'visible') {
      visCivW = civRes.value.totalWatts;
      visBareW = bareRes.value.totalWatts;
    } else if (band.id === 'mid-ir') {
      midIrCivW = civRes.value.totalWatts;
      midIrBareW = bareRes.value.totalWatts;
    } else if (band.id === 'radio') {
      radioCivW = civRes.value.totalWatts;
      radioWidthHz = bandWidthHz(band);
    }
  }

  let nightLightsWatts = 0;
  for (const w of input.worlds) {
    for (const layer of w.surfaces ?? []) {
      if (layer.name === 'Nightside settlement lights') nightLightsWatts += layer.powerDrivenW ?? 0;
    }
  }
  for (const t of input.towns ?? []) {
    for (const layer of t.surfaces ?? []) {
      if (layer.name === 'Street and window lighting') nightLightsWatts += layer.powerDrivenW ?? 0;
    }
    for (const group of t.excitedGroups ?? []) {
      if (group.name === 'Street and window lighting peaks') {
        for (const band of group.bands) nightLightsWatts += band.watts ?? 0;
      }
    }
  }

  const beaconBand = bandAroundUm(lightSpeedUmS / H21.nu, 1e-4, 'water-hole-21cm');
  let beacon1420FluxWm2 = 0;
  if (beaconBand.ok) {
    const bRes = aggregateChildrenGives(input.systemAddress, 'stars-and-corona', childrenWithCiv, emittedMoment, beaconBand.value);
    if (bRes.ok) {
      beacon1420FluxWm2 = bRes.value.totalWatts / (4 * Math.PI * Math.max(1, input.observerDistanceM) ** 2);
    }
  }

  const sphereArea = 4 * Math.PI * Math.max(1, input.observerDistanceM) ** 2;
  const radioFluxDensityJy = radioCivW / sphereArea / radioWidthHz / WM2_HZ_PER_JY;

  return succeeded({
    observerDistanceM: input.observerDistanceM,
    observerMoment: input.observerMoment,
    emittedMoment,
    lightLagS,
    opticalDeficitShare: visBareW > 0 ? Math.max(0, (visBareW - visCivW) / visBareW) : 0,
    midIrExcessRatio: midIrBareW > 0 ? midIrCivW / midIrBareW : 1,
    nightLightsWatts,
    radioFluxDensityJy,
    beacon1420FluxWm2,
    twelveBandWatts,
  });
}

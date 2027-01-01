import { lightSpeedMS, planckJs } from '../core/physics/constants';
import { failed, succeeded } from '../core/result';
import type { Answer } from '../universe/address/faces';
import type { CandelaPerM2, Degrees, MagnitudesPerArcsec2, Metres, Seconds } from '../core/units';
import {
  DEFAULT_VISIBLE_BANDS,
  clampRange as clamp,
  type LightBand,
} from '../engine/render/camera/capture/input';
import { eyeLimit, seesStar, type Sight } from './eye';
import type { Gear } from './gear';
import { STEP_NM, SUNLIGHT, WAVES, blackBody, kelvinOf, luminance, ofMagnitude, surfaceMagnitude, type Spectrum } from './light';
import { faintest, pixelArcsec2, skyLimited, starSignal } from './measure';
import { airMass } from '../core/physics/light/gas/air-mass';
import { depths, seeingAt, transmission, usualHaze, usualSeeing } from './sky/air';
import { night, type Town } from './sky/night';
import { TARGETS } from './sky/targets';
import type { ObservingWeather } from './weather';

export type SkyRegime =
  | 'day'
  | 'civil-twilight'
  | 'nautical-twilight'
  | 'astronomical-twilight'
  | 'moonlit-night'
  | 'dark-night';

export interface DirectionalSkyQuery {
  readonly altDeg: Degrees;
  readonly azDeg: Degrees;
  readonly heightM?: Metres;
  readonly sunAltDeg?: Degrees;
  readonly sunAzDeg?: Degrees;
  readonly moonAltDeg?: Degrees;
  readonly moonAzDeg?: Degrees;
  readonly moonPhaseDeg?: Degrees;
  readonly haze?: number;
  readonly cloudCover?: number;
  readonly townZenithV?: MagnitudesPerArcsec2;
  readonly solarFlux?: number;
  readonly pressureShare?: number;
  readonly bands?: readonly LightBand[];
}

export interface DirectionalSky {
  readonly altDeg: Degrees;
  readonly azDeg: Degrees;
  readonly airMass: number;
  readonly skyV: MagnitudesPerArcsec2;
  readonly luminanceCdM2: CandelaPerM2;
  readonly regime: SkyRegime;
  readonly eyeLimitV: number;
  readonly seeingArcsec: number;
  readonly skyRadianceByBand: readonly number[];
  readonly transmissionByBand: readonly number[];
  readonly componentsV: {
    readonly airglowV: number;
    readonly zodiacalV: number;
    readonly starsV: number;
    readonly moonV: number;
    readonly twilightV: number;
    readonly townV: number;
  };
  readonly spectrum: Spectrum;
}

function spectrumBandRadianceWm2Sr(spec: Spectrum, band: LightBand): number {
  const centreNm = band.wavelengthUm * 1000;
  const halfWidthNm = Math.max(STEP_NM * 0.5, 0.5 * centreNm * band.fractionalBandwidth);
  const loNm = centreNm - halfWidthNm;
  const hiNm = centreNm + halfWidthNm;
  let watts = 0;
  for (let i = 0; i < WAVES.length; i++) {
    const nm = WAVES[i]!;
    if (nm < loNm || nm > hiNm) continue;
    const photonJ = (planckJs * lightSpeedMS) / (nm * 1e-9);
    watts += spec[i]! * STEP_NM * photonJ;
  }
  return watts;
}

function bandTransmission(trans: Spectrum, band: LightBand): number {
  const centreNm = band.wavelengthUm * 1000;
  let nearest = 0;
  let best = Infinity;
  for (let i = 0; i < WAVES.length; i++) {
    const dist = Math.abs(WAVES[i]! - centreNm);
    if (dist < best) {
      best = dist;
      nearest = i;
    }
  }
  return trans[nearest]!;
}

function safeSurfaceMag(spec: Spectrum): number {
  let sum = 0;
  for (let i = 0; i < spec.length; i++) sum += spec[i]!;
  return sum > 1e-30 ? surfaceMagnitude(spec) : 99;
}

export function directionalSky(query: DirectionalSkyQuery): Answer<DirectionalSky> {
  if (!Number.isFinite(query.altDeg) || query.altDeg < -90 || query.altDeg > 90 || !Number.isFinite(query.azDeg)) {
    return failed({ kind: 'outside-law', law: 'sky direction', says: 'Give altitude in [-90, 90] deg and finite azimuth.' });
  }
  const heightM = Math.max(0, query.heightM ?? 0);
  const sunAltDeg = query.sunAltDeg ?? -25;
  const sunAzDeg = query.sunAzDeg ?? 0;
  const moonAltDeg = query.moonAltDeg ?? -40;
  const moonAzDeg = query.moonAzDeg ?? 180;
  const moonPhaseDeg = query.moonPhaseDeg ?? 180;
  const airShare = clamp(query.pressureShare ?? 1, 0, 1);
  const haze = query.haze ?? usualHaze(heightM);
  const cloudCover = clamp(query.cloudCover ?? 0, 0, 1);
  const cloudDepth = 2.6 * cloudCover * cloudCover;
  const town: Town | undefined = query.townZenithV !== undefined && Number.isFinite(query.townZenithV)
    ? { zenithV: query.townZenithV }
    : undefined;

  const model = night({
    place: { latDeg: 0, lonDeg: 0, heightM },
    jd: 2451545.0,
    air: { heightM, haze, cloud: cloudDepth },
    town,
    solarFlux: query.solarFlux ?? 130,
    ours: {
      sun: { altDeg: sunAltDeg, azDeg: sunAzDeg },
      moon: moonAltDeg > -1
        ? { altDeg: moonAltDeg, azDeg: moonAzDeg, phaseDeg: moonPhaseDeg, lit: 0.5 * (1 + Math.cos((moonPhaseDeg * Math.PI) / 180)) }
        : null,
      moonGain: airShare,
      air: airShare,
      from: h => ({ sunDeg: Math.abs(h.azDeg - sunAzDeg), planeDeg: Math.max(15, Math.abs(h.altDeg)) }),
      stars: [60, 110],
    },
  });

  const altForAir = Math.max(0.5, query.altDeg);
  const mass = airShare > 0 ? airMass(altForAir) : 0;
  const light = model.toward({ altDeg: altForAir, azDeg: query.azDeg });
  const skyV = safeSurfaceMag(light.all);
  const luminanceCdM2 = luminance(skyV);
  const eyeLimitV = eyeLimit(skyV);

  const trans = airShare > 0 ? transmission(depths({ heightM, haze, cloud: cloudDepth }), mass) : light.all.map(() => 1);
  const bands = query.bands ?? DEFAULT_VISIBLE_BANDS;
  const skyRadianceByBand = bands.map(band => spectrumBandRadianceWm2Sr(light.all, band));
  const transmissionByBand = bands.map(band => bandTransmission(trans, band));

  let regime: SkyRegime = 'dark-night';
  if (sunAltDeg >= 0) regime = 'day';
  else if (sunAltDeg >= -6) regime = 'civil-twilight';
  else if (sunAltDeg >= -12) regime = 'nautical-twilight';
  else if (sunAltDeg >= -18) regime = 'astronomical-twilight';
  else if (moonAltDeg > 0 && safeSurfaceMag(light.moon) < 21.5) regime = 'moonlit-night';

  const seeingArcsec = airShare > 0 ? seeingAt(usualSeeing(heightM), mass, 550) : 0;

  return succeeded({
    altDeg: query.altDeg,
    azDeg: query.azDeg,
    airMass: mass,
    skyV,
    luminanceCdM2,
    regime,
    eyeLimitV,
    seeingArcsec,
    skyRadianceByBand,
    transmissionByBand,
    componentsV: {
      airglowV: safeSurfaceMag(light.airglow),
      zodiacalV: safeSurfaceMag(light.zodiacal),
      starsV: safeSurfaceMag(light.stars),
      moonV: safeSurfaceMag(light.moon),
      twilightV: safeSurfaceMag(light.twilight),
      townV: safeSurfaceMag(light.town),
    },
    spectrum: light.all,
  });
}

export interface PlannedTarget {
  readonly name: string;
  readonly kind: string;
  readonly altDeg: Degrees;
  readonly azDeg: Degrees;
  readonly vMag: number;
  readonly bv?: number;
}

export interface PlanTargetRow {
  readonly name: string;
  readonly kind: string;
  readonly altDeg: Degrees;
  readonly airMass: number;
  readonly skyV: MagnitudesPerArcsec2;
  readonly snr: number;
  readonly limitingMag5Sigma: number;
  readonly skyLimitedS: Seconds;
  readonly eyeSight: Sight;
  readonly status: 'observable' | 'bright-sky' | 'clouded-out' | 'below-horizon';
}

export interface ObservingPlanQuery {
  readonly gear: Gear;
  readonly exposureS: Seconds;
  readonly stackCount?: number;
  readonly heightM?: Metres;
  readonly sunAltDeg?: Degrees;
  readonly moonAltDeg?: Degrees;
  readonly moonPhaseDeg?: Degrees;
  readonly townZenithV?: MagnitudesPerArcsec2;
  readonly weather?: ObservingWeather;
  readonly targets?: readonly PlannedTarget[];
}

export interface ObservingPlanResult {
  readonly gearName: string;
  readonly exposureS: Seconds;
  readonly stackCount: number;
  readonly zenithSkyV: MagnitudesPerArcsec2;
  readonly regime: SkyRegime;
  readonly weatherQuality: ObservingWeather['quality'] | 'unknown';
  readonly observableCount: number;
  readonly rows: readonly PlanTargetRow[];
}

export function planObservations(query: ObservingPlanQuery): Answer<ObservingPlanResult> {
  if (!(query.exposureS > 0 && Number.isFinite(query.exposureS))) {
    return failed({ kind: 'outside-law', law: 'observing plan', says: 'Use a positive exposure time in seconds.' });
  }
  const stackCount = Math.max(1, Math.round(query.stackCount ?? 1));
  const heightM = query.weather?.altitudeM ?? query.heightM ?? 0;
  const sunAltDeg = query.sunAltDeg ?? query.weather?.solarElevationDeg ?? -25;
  const cloudCover = query.weather?.cloudCover ?? 0;
  const haze = query.weather ? Math.max(0.02, 0.06 + query.weather.dustOpticalDepth) : usualHaze(heightM);
  const ambientC = query.weather?.ambientC ?? 10;
  const isSpace = query.gear.mount.kind === 'space';

  const skyAt = (altDeg: Degrees, azDeg: Degrees) => directionalSky({
    altDeg,
    azDeg,
    heightM,
    sunAltDeg,
    moonAltDeg: query.moonAltDeg,
    moonPhaseDeg: query.moonPhaseDeg,
    haze,
    cloudCover: isSpace ? 0 : cloudCover,
    townZenithV: isSpace ? undefined : query.townZenithV,
    pressureShare: isSpace ? 0 : 1,
  });

  const zenith = skyAt(90, 0);
  if (!zenith.ok) return zenith;

  const targets: readonly PlannedTarget[] = query.targets ?? TARGETS.slice(0, 8).map((target, index) => ({
    name: target.name,
    kind: target.kind,
    altDeg: 25 + ((index * 17) % 60),
    azDeg: (index * 47) % 360,
    vMag: target.v,
    bv: target.bv,
  }));

  const rows: PlanTargetRow[] = [];
  for (const target of targets) {
    if (!isSpace && target.altDeg < 0) {
      rows.push({
        name: target.name,
        kind: target.kind,
        altDeg: target.altDeg,
        airMass: Infinity,
        skyV: zenith.value.skyV,
        snr: 0,
        limitingMag5Sigma: 0,
        skyLimitedS: 0,
        eyeSight: 'not seen',
        status: 'below-horizon',
      });
      continue;
    }

    const sky = skyAt(Math.max(1, target.altDeg), target.azDeg);
    if (!sky.ok) return sky;

    const seeingArcsec = isSpace ? 0 : (query.weather ? seeingAt(query.weather.seeingArcsec, sky.value.airMass, 550) : sky.value.seeingArcsec);
    const pxArcsec = Math.sqrt(pixelArcsec2(query.gear));
    const fwhmPx = Math.max(1.5, seeingArcsec / pxArcsec);
    const noisePixels = 2.266 * fwhmPx * fwhmPx;

    const airTrans = isSpace
      ? sky.value.spectrum.map(() => 1)
      : transmission(depths({ heightM, haze, cloud: 2.6 * cloudCover * cloudCover }), sky.value.airMass);
    const starShape = target.bv !== undefined ? blackBody(kelvinOf(target.bv)) : SUNLIGHT;
    const starAtV = (v: number): Spectrum => ofMagnitude(starShape, v).map((val, i) => val * airTrans[i]!);
    const signal = starSignal(query.gear, starAtV(target.vMag), noisePixels, { sky: sky.value.spectrum, airC: ambientC }, { seconds: query.exposureS, count: stackCount });
    const limit5 = faintest(5, v => starSignal(query.gear, starAtV(v), noisePixels, { sky: sky.value.spectrum, airC: ambientC }, { seconds: query.exposureS, count: stackCount }).ratio);
    const skyLim = skyLimited(query.gear, { sky: sky.value.spectrum, airC: ambientC });
    const dimmedV = target.vMag - 2.5 * Math.log10(Math.max(1e-9, sky.value.transmissionByBand[1] ?? 1));
    const eyeSight = seesStar(sky.value.skyV, dimmedV).sight;

    let status: PlanTargetRow['status'] = 'observable';
    if (!isSpace && query.weather && !query.weather.observable) status = 'clouded-out';
    else if (sky.value.regime === 'day' || sky.value.regime === 'civil-twilight') status = 'bright-sky';
    else if (signal.ratio < 3) status = 'bright-sky';

    rows.push({
      name: target.name,
      kind: target.kind,
      altDeg: target.altDeg,
      airMass: sky.value.airMass,
      skyV: sky.value.skyV,
      snr: signal.ratio,
      limitingMag5Sigma: limit5,
      skyLimitedS: skyLim,
      eyeSight,
      status,
    });
  }

  rows.sort((a, b) => b.snr - a.snr);
  const observableCount = rows.filter(row => row.status === 'observable').length;
  return succeeded({
    gearName: query.gear.name,
    exposureS: query.exposureS,
    stackCount,
    zenithSkyV: zenith.value.skyV,
    regime: zenith.value.regime,
    weatherQuality: query.weather?.quality ?? 'unknown',
    observableCount,
    rows,
  });
}

import { MOST_FLASHES_PER_KM2_H } from '../../../../core/physics/matter/weather/fire-weather';
import { smoothstep01 as smooth } from '../../../../core/math/smooth';
import type { WeatherSample } from '../../weather/sky/column';
import {
  bowAngleDeg, circumzenithalElevationDeg, coronaRadiusDeg, gloryRadiusDeg, greenFlashArcSec, ICE_INDEX,
  LIQUID_INDEX, mirageAngleDeg, parhelionAzimuthDeg, prismDeviationDeg, shadowHeightM,
} from './air-optics';

export type SightKind =
  | 'rain' | 'drizzle' | 'freezing-rain' | 'snowfall' | 'sleet' | 'hail' | 'virga'
  | 'rainbow' | 'second-bow' | 'fog-bow' | 'glory' | 'corona' | 'halo' | 'far-halo' | 'sun-dogs'
  | 'sun-pillar' | 'zenith-arc' | 'green-flash' | 'mirage' | 'night-shining-cloud'
  | 'shelf-cloud' | 'dust-wall' | 'whirlwind' | 'lightning';

export interface Sight {
  readonly kind: SightKind;
  readonly strength: number;
  readonly angleDeg?: number;
  readonly stands?: 'falling' | 'round-the-sun' | 'opposite-the-sun' | 'above-the-sun' | 'on-the-horizon' | 'round-the-zenith' | 'in-the-sky';
  readonly why: string;
}

const FAINTEST = 0.02;
const FOG_DROP_UM = 8;

export function sightsOf(sample: WeatherSample): Sight[] {
  const out: Sight[] = [];
  const add = (sight: Sight) => { if (sight.strength > FAINTEST) out.push({ ...sight, strength: Math.min(1, sight.strength) }); };
  const { sky, vapour, solarElevationDeg: sun } = sample;
  const rain = sky.precipitation, rate = rain.groundRateMmH;
  const falls = { rain: 'rain', drizzle: 'drizzle', 'freezing-rain': 'freezing-rain', snow: 'snowfall', sleet: 'sleet', hail: 'hail', none: undefined } as const;
  const falling = falls[rain.kind];
  if (falling) add({ kind: falling, strength: smooth(0, 4, rate), stands: 'falling', why: `${rate.toFixed(1)} mm of ${vapour.name} an hour reaches the ground` });
  if (rain.virga) add({ kind: 'virga', strength: smooth(0, 1, rain.cloudBaseRateMmH), stands: 'falling', why: 'what falls from the cloud dries on the way down' });

  const up = smooth(-0.3, 1, sun);
  const sunSeen = 1 - sky.cloudCoverTotal * (1 - 0.7 * rain.showeriness);
  const liquid = rain.kind === 'rain' || rain.kind === 'drizzle' || rain.virga;
  const index = LIQUID_INDEX[vapour.name]?.[1];
  const bow = index === undefined ? undefined : bowAngleDeg(1, index), second = index === undefined ? undefined : bowAngleDeg(2, index);
  if (liquid && bow !== undefined && sun < bow) {
    const drops = rain.kind === 'drizzle' ? 0.4 : 1;
    const strength = up * sunSeen * drops * smooth(0, 1.5, Math.max(rate, rain.cloudBaseRateMmH));
    add({ kind: 'rainbow', strength, angleDeg: bow, stands: 'opposite-the-sun', why: `sunlight turned once in falling drops of ${vapour.name}` });
    if (second !== undefined && sun < second) add({ kind: 'second-bow', strength: 0.3 * strength, angleDeg: second, stands: 'opposite-the-sun', why: 'sunlight turned twice in the same drops' });
  }
  const fog = sky.fog;
  if (fog.intensity > 0 && fog.iceShare < 0.5 && bow !== undefined && sun < bow) {
    add({ kind: 'fog-bow', strength: up * fog.intensity * smooth(120, 20, fog.depthM) * (1 - sky.cloudCoverTotal), angleDeg: bow - 2.5, stands: 'opposite-the-sun', why: `fog drops some ${FOG_DROP_UM} um across give a wide, pale bow` });
  }
  const below = sky.heaps.cover > 0.3 && sample.altitudeM > sky.heaps.baseM + sky.heaps.depthM;
  if (below && sun > 0) add({ kind: 'glory', strength: sky.heaps.cover, angleDeg: gloryRadiusDeg(FOG_DROP_UM), stands: 'opposite-the-sun', why: 'small drops of the cloud below send light back in rings' });

  const thin = sky.sheets.filter(s => s.iceShare < 0.5 && s.cover > 0.05);
  const veil = thin.reduce((most, s) => Math.max(most, s.cover * (1 - smooth(0.6, 1, s.cover))), 0);
  if (veil > 0 && sun > 0) add({ kind: 'corona', strength: 2 * veil, angleDeg: coronaRadiusDeg(thin[0]!.radiusUm ?? FOG_DROP_UM), stands: 'round-the-sun', why: 'even small drops of a thin cloud bend the light round themselves' });

  const iceFog = fog.intensity * fog.iceShare;
  const high = sky.sheets.filter(s => s.iceShare >= 0.5).reduce((most, s) => Math.max(most, s.cover), 0);
  const crystals = vapour.name === 'water' ? Math.max(high * (1 - 0.8 * sky.cloudCoverLow), iceFog) : 0;
  const low = 1 - sky.cloudCoverLow * 0.9;
  const halo = prismDeviationDeg(ICE_INDEX[1], 60)!;
  if (crystals > 0 && sun > 0) {
    const bright = crystals * low * (1 - 0.6 * smooth(0.7, 1, crystals));
    add({ kind: 'halo', strength: bright, angleDeg: halo, stands: 'round-the-sun', why: 'light through two sides of six-sided ice' });
    add({ kind: 'far-halo', strength: 0.25 * bright, angleDeg: prismDeviationDeg(ICE_INDEX[1], 90), stands: 'round-the-sun', why: 'light through a side and an end of the same ice' });
    const dogs = parhelionAzimuthDeg(ICE_INDEX[1], sun);
    if (dogs !== undefined) add({ kind: 'sun-dogs', strength: bright * smooth(45, 10, sun), angleDeg: dogs, stands: 'round-the-sun', why: 'flat plates of ice fall level and crowd the light beside the sun' });
    const zenith = circumzenithalElevationDeg(ICE_INDEX[1], sun);
    if (zenith !== undefined) add({ kind: 'zenith-arc', strength: 0.6 * bright * smooth(0, 8, sun), angleDeg: zenith, stands: 'round-the-zenith', why: 'light in at the top of level plates and out at a side' });
  }
  if (crystals > 0 && sun > -4 && sun < 6) add({ kind: 'sun-pillar', strength: Math.max(crystals, iceFog) * smooth(6, 1, sun) * low, stands: 'above-the-sun', why: 'the flat faces of level plates mirror the low sun' });

  const clear = (1 - sky.cloudCoverLow) * smooth(5e3, 3e4, sky.visibilityM);
  const flash = greenFlashArcSec(sample.pressurePa, sample.temperatureK);
  if (Math.abs(sun + 0.4) < 0.8 && flash > 5) add({ kind: 'green-flash', strength: clear * smooth(5, 25, flash), angleDeg: flash / 3600, stands: 'on-the-horizon', why: 'the air bends green light more than red as the last of the sun sets' });
  const excess = sample.groundTemperatureK - sample.surfaceTemperatureK;
  if (excess > 0 && sun > 0 && sample.wind.seaShare < 0.5) {
    const angle = mirageAngleDeg(sample.surfacePressurePa, sample.surfaceTemperatureK, excess);
    add({ kind: 'mirage', strength: smooth(0.1, 0.3, angle) * smooth(8, 3, sample.wind.speed10mMS) * clear, angleDeg: angle, stands: 'on-the-horizon', why: `the ground is ${excess.toFixed(0)} K warmer than the air over it` });
  }
  const night = sky.upper.noctilucentStrength;
  if (night > 0 && shadowHeightM(sample.radiusM, sun) < 83e3) add({ kind: 'night-shining-cloud', strength: night, stands: 'in-the-sky', why: 'ice 83 km up is still in the sun above a dark ground' });

  if (sky.storm.rollCloud > 0.5) add({ kind: 'shelf-cloud', strength: sky.storm.rollCloud * sky.storm.intensity, stands: 'on-the-horizon', why: 'cold air falling from the storm lifts the warm air ahead of it' });
  if (sky.dust.haboobWall > 0.2) add({ kind: 'dust-wall', strength: sky.dust.haboobWall, stands: 'on-the-horizon', why: `a storm's cold gust of ${sky.storm.gustFrontMS.toFixed(0)} m/s raises the dry ground` });
  if (sky.dust.devils > 0.2) add({ kind: 'whirlwind', strength: sky.dust.devils, stands: 'on-the-horizon', why: 'hot ground in light wind turns rising air into whirls' });
  const flashes = sky.storm.flashRatePerKm2H;
  if (flashes > 0) add({ kind: 'lightning', strength: smooth(0, MOST_FLASHES_PER_KM2_H, flashes), stands: 'in-the-sky', why: `${flashes.toFixed(2)} flashes a square kilometre an hour` });
  return out;
}


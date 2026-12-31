import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { interp } from '../../../../core/math/table';
import * as det from '../../../../core/math/det';
import { phase, rate, steps, window, type Moment } from '../../../../universe/time/clock';
import { clampDepthBar, giantMeanAt, giantScaleHeightM, giantWarmthAtBar, jetByDepth, type GiantAir } from './mean';
import {
  advectedSpherePatch,
  clamp01,
  clampValue,
  cross3,
  dot3,
  drawUnit,
  eastNorthToTangent,
  greatCircleDistanceM,
  localEastNorth,
  windowSeed,
} from '../math';
import { cloudDecks, JUPITER_METALS, type GiantCloudDeck } from './decks';
import type { GiantRecord, GiantVortexRecord, WeatherWorld } from '../records';

export { cloudBaseBar, deckExtinctionPerM, type GiantCloudDeck } from './decks';

const DEG_TO_RAD = Math.PI / 180;
const PA_PER_BAR = 1e5;
const LAT_STEPS = 90;

export function giantVortexCenterAt(vortex: GiantVortexRecord, moment: Moment): Vector3 {
  const periodS = Math.abs(vortex.driftDegPerDay) > 1e-6
    ? (360 / Math.abs(vortex.driftDegPerDay)) * 86400
    : Infinity;
  const driftTurn = periodS === Infinity ? 0 : phase(moment, rate(periodS)) * Math.sign(vortex.driftDegPerDay);
  const lonRad = vortex.lonDeg * DEG_TO_RAD + driftTurn * 2 * Math.PI;
  const latRad = vortex.latDeg * DEG_TO_RAD;
  const cosLat = Math.cos(latRad);
  return [cosLat * Math.cos(lonRad), cosLat * Math.sin(lonRad), Math.sin(latRad)];
}

const CARRIED_WITHIN_M = 8e6;

export function giantDriftedAt(giant: GiantRecord, world: WeatherWorld, point: Vector3, moment: Moment): Vector3 {
  const latDeg = det.asin(clampValue(point[2], -1, 1)) / DEG_TO_RAD, cosLat = det.cos(latDeg * DEG_TO_RAD);
  if (cosLat < 1e-3) return point;
  const vortex = giant.vortices.find(v => greatCircleDistanceM(point, giantVortexCenterAt(v, 0n), world.radiusM) < Math.min(CARRIED_WITHIN_M, v.radiusM * v.aspectRatio));
  const radPerS = vortex ? vortex.driftDegPerDay * DEG_TO_RAD / 86400 : interp(latDeg, giant.jetLats, giant.jetWinds) / (world.radiusM * cosLat);
  if (Math.abs(radPerS) < 1e-12) return point;
  const turn = phase(moment, rate(2 * Math.PI / Math.abs(radPerS))) * Math.sign(radPerS);
  const c = det.cos(2 * Math.PI * turn), s = det.sin(2 * Math.PI * turn);
  return [c * point[0] - s * point[1], s * point[0] + c * point[1], point[2]];
}

export interface GiantWeatherState {
  readonly pressurePa: number;
  readonly pressureAnomalyPa: number;
  readonly temperatureK: number;
  readonly windTangentMS: Vector3;
  readonly verticalWindMS: number;
  readonly bandCloudCover: number;
  readonly chromophoreDye: number;
  readonly activeStormCover: number;
  readonly lightningRatePerKm2H: number;
  readonly cloudDecks: readonly GiantCloudDeck[];
  readonly dominantCloudKind: string;
}

export interface GiantStorm {
  readonly kind: 'vortex' | 'plume';
  readonly centre: Vector3;
  readonly radiusM: number;
  readonly longShare: number;
  readonly strength: number;
  readonly anticyclonic: boolean;
}

export function giantStormsAt(giant: GiantRecord, world: WeatherWorld, moment: Moment): readonly GiantStorm[] {
  return [
    ...giant.vortices.map((vortex): GiantStorm => ({
      kind: 'vortex', centre: giantVortexCenterAt(vortex, moment), radiusM: vortex.radiusM, longShare: vortex.aspectRatio,
      strength: 1, anticyclonic: vortex.anticyclonic,
    })),
    ...plumesAt(giant, world, moment).map((plume): GiantStorm => ({
      kind: 'plume', centre: plume.center, radiusM: plume.radiusM, longShare: 1, strength: plume.strength, anticyclonic: false,
    })),
  ];
}

const latitudeShares = new WeakMap<GiantRecord, { lats: number[]; share: number[] }>();
function stormLatitude(giant: GiantRecord, x: number): number {
  let table = latitudeShares.get(giant);
  if (!table) {
    const lats = Array.from({ length: LAT_STEPS + 1 }, (_, i) => -90 + 180 * i / LAT_STEPS), share = [0];
    for (let i = 1; i <= LAT_STEPS; i++) {
      const mid = (lats[i - 1]! + lats[i]!) / 2;
      share.push(share[i - 1]! + Math.cos(mid * DEG_TO_RAD) * interp(mid, giant.stormLats, giant.stormWeights));
    }
    latitudeShares.set(giant, table = { lats, share: share.map(v => v / share[LAT_STEPS]!) });
  }
  return interp(x, table.share, table.lats);
}

interface Plume { readonly center: Vector3; readonly radiusM: number; readonly strength: number }
const plumesHeld = new WeakMap<GiantRecord, { seed: number; radiusM: number; moment: Moment; plumes: Plume[] }>();

function plumesAt(giant: GiantRecord, world: WeatherWorld, moment: Moment): Plume[] {
  const had = plumesHeld.get(giant);
  if (had && had.seed === world.seed && had.radiusM === world.radiusM && had.moment === moment) return had.plumes;
  const lifeS = giant.stormLifeDays * 86400, lifeSteps = steps(lifeS), slots = Math.max(1, Math.round(giant.stormsPerDay * giant.stormLifeDays));
  const [least, most] = giant.stormRadiiM, plumes: Plume[] = [];
  for (let slot = 0; slot < slots; slot++) {
    const { number, share } = window(moment, lifeSteps, lifeSteps * BigInt(slot) / BigInt(slots)), strength = Math.sin(Math.PI * share);
    if (strength < 0.02) continue;
    const seed = windowSeed(world.seed, 'weather.giant.plume', number, slot);
    const latDeg = stormLatitude(giant, drawUnit(seed, 0)), cosLat = Math.cos(latDeg * DEG_TO_RAD);
    const lon = drawUnit(seed, 1) * 2 * Math.PI + interp(latDeg, giant.jetLats, giant.jetWinds) * share * lifeS / Math.max(world.radiusM * cosLat, 1);
    plumes.push({ center: [cosLat * Math.cos(lon), cosLat * Math.sin(lon), Math.sin(latDeg * DEG_TO_RAD)], radiusM: least * (most / least) ** drawUnit(seed, 2), strength });
  }
  plumesHeld.set(giant, { seed: world.seed, radiusM: world.radiusM, moment, plumes });
  return plumes;
}

export function giantWeatherAt(giant: GiantRecord, world: WeatherWorld, dir: Vector3, altitudeM: number, moment: Moment, detailM = 0): GiantWeatherState {
  const air: GiantAir = { seed: world.seed, gravityMS2: world.gravityMS2, warmthK: world.meanTemperatureK, molarKg: world.molarMassKg, locked: world.sky.locked };
  const scaleM = giantScaleHeightM(world.meanTemperatureK, air), bar = clampDepthBar(Math.exp(-altitudeM / scaleM));
  const mean = giantMeanAt(giant, air, dir, bar), byDepth = jetByDepth(bar, world.gravityMS2);
  const latRad = Math.asin(clampValue(dir[2], -1, 1)), latDeg = latRad / DEG_TO_RAD, cosLat = Math.cos(latRad);
  let wind = mean.windVecMS;

  // source: Rossby waves in the jets, the hexagon of Saturn and the hot spots of Jupiter (kinds/land/planet/giants/kinds.ts)
  const lonRad = Math.atan2(dir[1], dir[0]);
  for (const wave of giant.waves) {
    const turns = wave.driftRadS ? phase(moment, rate(2 * Math.PI / Math.abs(wave.driftRadS))) * Math.sign(wave.driftRadS) : 0;
    const northMS = wave.northMS * byDepth * cosLat * Math.exp(-(((latRad - wave.latRad) / wave.wideRad) ** 2)) * Math.sin(wave.count * (lonRad - 2 * Math.PI * turns));
    const tangent = eastNorthToTangent(dir, 0, northMS);
    wind = [wind[0] + tangent[0], wind[1] + tangent[1], wind[2] + tangent[2]];
  }

  let pressureAnomalyPa = 0;
  let vortexCloudBoost = 0;
  let vortexUpMS = 0;

  for (let i = 0; i < giant.vortices.length; i++) {
    const vortex = giant.vortices[i]!;
    const center = giantVortexCenterAt(vortex, moment);
    const distM = greatCircleDistanceM(dir, center, world.radiusM);
    const maxReach = 3.5 * vortex.radiusM * vortex.aspectRatio;
    if (distM > maxReach) continue;

    const { east: cEast, north: cNorth } = localEastNorth(center);
    const dx = world.radiusM * dot3(dir, cEast);
    const dy = world.radiusM * dot3(dir, cNorth);
    const scaledR = Math.hypot(dx / vortex.aspectRatio, dy) / Math.max(vortex.radiusM, 1);
    if (scaledR > 3.5) continue;

    const hemi = vortex.latDeg >= 0 ? 1 : -1;
    const turnSign = (vortex.anticyclonic ? -1 : 1) * hemi;
    const profileSpeed = vortex.peakSpeedMS * scaledR * Math.exp(0.5 * (1 - scaledR * scaledR));
    const tang = cross3(center, dir);
    const tangLen = Math.hypot(tang[0], tang[1], tang[2]);
    if (tangLen > 1e-9) {
      const invLen = (turnSign * profileSpeed * byDepth) / tangLen;
      wind = [wind[0] + tang[0] * invLen, wind[1] + tang[1] * invLen, wind[2] + tang[2] * invLen];
    }
    const core = Math.exp(-0.5 * scaledR * scaledR);
    pressureAnomalyPa += (vortex.anticyclonic ? 1 : -1) * 1400 * (vortex.peakSpeedMS / 100) * core;
    vortexCloudBoost += (vortex.anticyclonic ? 0.35 : -0.15) * core;
    vortexUpMS += (vortex.anticyclonic ? 0.4 : 0.9) * core;
  }

  let activeStormCover = 0, lightningRatePerKm2H = 0;
  for (const plume of plumesAt(giant, world, moment)) {
    const distM = greatCircleDistanceM(dir, plume.center, world.radiusM);
    if (distM > 3 * plume.radiusM) continue;
    const intensity = plume.strength * Math.exp(-((distM / plume.radiusM) ** 2));
    activeStormCover = Math.max(activeStormCover, intensity);
    vortexUpMS += 2.8 * intensity;
    lightningRatePerKm2H += 0.35 * intensity * (world.meanTemperatureK > 110 ? 1 : 0.2);
  }

  const bandDye = interp(latDeg, giant.bandLats, giant.bandDyes), bandRough = interp(latDeg, giant.bandLats, giant.bandRoughs);
  const eddyM = Math.max(giant.deformationRadiusM * 1.4, 4e5);
  // source: ESTIMATE, the mean of eddies over a cell of this width, as a filter of first order
  const eddyVal = 1 / (1 + (detailM / eddyM) ** 2) * advectedSpherePatch(
    dir,
    moment,
    world.radiusM,
    eddyM,
    4 * 86400,
    wind,
    world.seed,
    'weather.giant.eddy',
  );
  const eddyPerturb = eastNorthToTangent(dir, 0, bandRough * 12 * eddyVal);
  wind = [wind[0] + eddyPerturb[0], wind[1] + eddyPerturb[1], wind[2] + eddyPerturb[2]];

  const temperatureK = Math.max(25, mean.warmthK + 2.5 * eddyVal);
  const cover = clamp01(mean.bands + vortexCloudBoost + 0.14 * eddyVal + 0.5 * activeStormCover);
  const cloudDecksHere = cloudDecks(air, { metals: giant.metals ?? JUPITER_METALS }, at => giantWarmthAtBar(giant, air, dir, at), at => -scaleM * det.log(at), cover, activeStormCover);

  const totalCloud = clamp01(mean.bands + vortexCloudBoost + 0.12 * eddyVal + 0.45 * activeStormCover);
  const dominantCloudKind = activeStormCover > 0.35
    ? 'Cumulonimbus capillatus incus'
    : totalCloud > 0.65
      ? 'Stratocumulus undulatus'
      : totalCloud > 0.25
        ? 'Altocumulus stratiformis'
        : 'Cirrus fibratus';

  return {
    pressurePa: bar * PA_PER_BAR + pressureAnomalyPa,
    pressureAnomalyPa,
    temperatureK,
    windTangentMS: wind,
    verticalWindMS: vortexUpMS,
    bandCloudCover: totalCloud,
    chromophoreDye: clamp01(bandDye - 0.25 * vortexCloudBoost),
    activeStormCover,
    lightningRatePerKm2H,
    cloudDecks: cloudDecksHere,
    dominantCloudKind,
  };
}

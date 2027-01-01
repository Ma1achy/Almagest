import { eastNorth } from '../../core/physics/frames/stand';
import { tileForDirection as addressTile } from '../../universe/address/tile-spot';
import { direction as cubeDirection } from '../../core/math/geometry/cube';
import { add, clamp, cross, dot, len, PI, scale, sub, TAU, unit, unitOr } from '../../core/math/vec';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { TWELVE_BANDS } from '../../core/physics/light/spectrum/bands';
import { byName, draw } from '../../core/random/chain';
import { failed, succeeded } from '../../core/result';
import type { Things } from '../../engine/run/things/gives';
import type { Ground, GroundPlace } from '../../kinds/land/planet/land/ground/gives';
import type { WaterReading } from '../../makers/land/waters/face';
import type { Waters } from '../../makers/land/waters/gives';
import type { Weather } from '../../makers/land/weather/gives';
import type { WeatherSample } from '../../makers/land/weather/sky/column';
import type { Incident, LightOf } from '../../makers/shared/light/gives';
import type { Answer, Face, Spot } from '../../universe/address/faces';
import { placeKey, type PlaceKey, type PlaceParts, type TileAt } from '../../universe/address/place-key';
import type { AgeState } from '../../universe/ages/face';
import { moment as toMoment, nearestSteps, type Moment } from '../../universe/time/clock';
import type {
  ViewHour,
  ViewHourReading,
  ViewMark,
  ViewOfferQuery,
  ViewSpotQuery,
  ViewStand,
} from './gives';
import { DEFAULT_DAY_S, FRAMING_RULES, VISIBLE_VIEW_BANDS } from './rules';
import {
  crossLightAngleDeg,
  hourSummary,
  scoreObservation,
  type AgeObservation,
  type LightObservation,
  type SightProfile,
  type ThingsObservation,
  type ViewObservation,
  type WaterObservation,
  type WeatherObservation,
} from './score';

const DEG_PER_RAD = 180 / PI;
const RAD_PER_DEG = PI / 180;
const GOLDEN_ANGLE_RAD = PI * (3 - Math.sqrt(5));
const VISIBLE_BAND = TWELVE_BANDS.find(band => band.id === 'visible')!;
const AZIMUTH_PROBES = 6;
const HOUR_SLOTS = 12;

export interface WorldFaces {
  readonly seed: number;
  readonly parts: PlaceParts;
  readonly worldAddress: PlaceKey;
  readonly baseMoment: Moment;
  readonly radiusM: number;
  readonly dayS: number;
  readonly ground: Ground;
  readonly waters: Waters | null;
  readonly weather: Weather | null;
  readonly things: Things | null;
  readonly age: AgeObservation | null;
  readonly lightFace: Face<LightOf> | null;
  readonly weatherFace: Face<Weather> | null;
  readonly baseLight: LightOf | null;
}

interface TangentBasis {
  readonly east: Vec3;
  readonly north: Vec3;
  readonly up: Vec3;
}

interface MeasuredSight {
  readonly standDir: Vec3;
  readonly horizDir: Vec3;
  readonly basis: TangentBasis;
  readonly bearingDeg: number;
  readonly cellM: number;
  readonly stand: ViewStand;
  readonly targetDir: Vec3;
  readonly targetHeightM: number;
  readonly sight: SightProfile;
  readonly water: WaterObservation | null;
  readonly things: ThingsObservation | null;
}

interface TimedSlice {
  readonly moment: Moment;
  readonly offsetS: number;
  readonly light: LightOf;
}

export function tileCenterDirection(tile: TileAt): Vec3 {
  const wide = 2 ** tile.level;
  return cubeDirection(tile.face, (2 * (tile.i + 0.5)) / wide - 1, (2 * (tile.j + 0.5)) / wide - 1);
}

export function tileForDirection(dir: Vec3, radiusM: number, cellM: number): TileAt {
  return addressTile(dir, radiusM, Math.max(cellM, 0.25));
}

export function tangentBasisAt(dir: Vec3): TangentBasis {
  const up = unit(dir);
  const [east, north] = eastNorth(up);
  return { east, north, up };
}

export function stepOnSphere(originDir: Vec3, tangentUnit: Vec3, distanceM: number, radiusM: number): Vec3 {
  const theta = distanceM / Math.max(radiusM, 1);
  return unit(add(scale(originDir, Math.cos(theta)), scale(tangentUnit, Math.sin(theta))));
}

const riseOf = (world: WorldFaces, { surfaceRadiusM }: GroundPlace): number => surfaceRadiusM === undefined ? 0 : surfaceRadiusM - world.radiusM;
const levelOf = (world: WorldFaces, place: GroundPlace): number => place.heightM - riseOf(world, place);
const waterLevelOf = ({ surfaceLevelM, figureRiseM = 0 }: WaterReading): number => surfaceLevelM - figureRiseM;

function slopeSinOf(place: GroundPlace, dir: Vec3): number {
  const cosAngle = clamp(dot(place.normal, place.plumbUp ?? dir), -1, 1);
  return Math.sqrt(clamp(1 - cosAngle * cosAngle, 0, 1));
}

function latLonDeg(dir: Vec3): { readonly latitudeDeg: number; readonly longitudeDeg: number } {
  return {
    latitudeDeg: Math.round(Math.asin(clamp(dir[2], -1, 1)) * DEG_PER_RAD * 1000) / 1000,
    longitudeDeg: Math.round(Math.atan2(dir[1], dir[0]) * DEG_PER_RAD * 1000) / 1000,
  };
}

export function ageObservationFrom(state: AgeState | null): { readonly age: AgeObservation | null; readonly dayS: number } {
  if (!state) return { age: null, dayS: DEFAULT_DAY_S };
  const rawDay = state.body?.day;
  const dayS = rawDay && Number.isFinite(rawDay) && rawDay > 60 ? rawDay : DEFAULT_DAY_S;
  return {
    age: { ageGyr: state.ageGyr, phase: state.phase, stage: state.stage },
    dayS,
  };
}

function weatherObservationFrom(sample: WeatherSample): WeatherObservation {
  const { sky } = sample;
  return {
    visibilityM: sky.visibilityM,
    cloudCoverTotal: sky.cloudCoverTotal,
    cloudCoverLow: sky.cloudCoverLow,
    dominantCloudKind: sky.dominantCloudKind,
    fogIntensity: sky.fog.intensity,
    fogDepthM: sky.fog.depthM,
    stormIntensity: sky.storm.intensity,
    flashRatePerKm2H: sky.storm.flashRatePerKm2H,
    frontalLift: sample.frontalLift,
    orographicWave: sky.sheets.some(sheet => sheet.cause === 'orographic-wave'),
    rainRateMmH: sky.precipitation.groundRateMmH,
    upperCloudStrength: Math.max(sky.upper.nacreousStrength, sky.upper.noctilucentStrength),
    dustStormActive: sky.dust.stormActive,
    haboobWall: sky.dust.haboobWall,
  };
}

function lightObservationFrom(
  incident: Incident,
  measured: MeasuredSight,
  companionAngularDeg: number,
): { readonly light: LightObservation; readonly localSolarHour: number } {
  const sun = unit(incident.sun);
  const sunUp = dot(sun, measured.basis.up);
  const sunEast = dot(sun, measured.basis.east);
  const solarElevationDeg = Math.asin(clamp(sunUp, -1, 1)) * DEG_PER_RAD;
  const sunTangent = sub(sun, scale(measured.basis.up, sunUp));
  const sunTangLen = len(sunTangent);
  const crossLightDeg = sunTangLen > 1e-6
    ? crossLightAngleDeg(measured.horizDir, scale(sunTangent, 1 / sunTangLen))
    : 0;
  const hourAngleRad = Math.atan2(-sunEast, sunUp);
  const localSolarHour = (((12 + (hourAngleRad * 12) / PI) % 24) + 24) % 24;

  const directPowerNmgy = (incident.directNmgy[0] + incident.directNmgy[1] + incident.directNmgy[2]) / 3;
  const skyPowerNmgy = (incident.skyNmgy[0] + incident.skyNmgy[1] + incident.skyNmgy[2]) / 3;
  const warmthRatio = incident.directNmgy[2] > 1e-12
    ? incident.directNmgy[0] / incident.directNmgy[2]
    : directPowerNmgy > 0 ? 2 : 1;
  const targetFacingSun = Math.max(0, dot(measured.sight.targetNormal, sun));
  const otherSunsAloft = (incident.others ?? []).filter(other => dot(other.sun, measured.basis.up) > 0).length;
  const transmission = incident.path
    ? (incident.path.transmission[0] + incident.path.transmission[1] + incident.path.transmission[2]) / 3
    : null;

  return {
    localSolarHour,
    light: {
      sun,
      solarElevationDeg,
      crossLightDeg,
      targetFacingSun,
      directPowerNmgy,
      skyPowerNmgy,
      warmthRatio,
      shadowShare: clamp(incident.shadow, 0, 1),
      otherSunsAloft,
      transmission,
      companionAngularDeg,
    },
  };
}

function companionAngularDegAt(light: LightOf, standDir: Vec3, cellM: number, heightM: number): number {
  const sources = light.sources(VISIBLE_BAND, { direction: standDir, cellM, heightM });
  if (!sources.ok) return 0;
  let widestDeg = 0;
  for (const item of sources.value.strong) {
    if (item.family !== 'worlds-day-night' || item.visibleShare <= 0.1) continue;
    widestDeg = Math.max(widestDeg, 2 * item.angularHalfWidthRad * DEG_PER_RAD);
  }
  return widestDeg;
}

function sampleWaterOptional(waters: Waters | null, spot: Spot): WaterReading | null {
  if (!waters) return null;
  const read = waters.at(spot);
  return read.ok ? read.value : null;
}

function sampleThingsOptional(things: Things | null, spot: Spot, radiusM: number, eyeHeightM: number): ThingsObservation | null {
  if (!things) return null;
  const read = things.near(spot, radiusM, 12);
  if (!read.ok) return null;
  let scaleCount = 0;
  let blocking = 0;
  for (const item of read.value) {
    if (item.heightM >= 0.4) scaleCount += 1;
    if (item.heightM >= eyeHeightM * 2.5) blocking += 1;
  }
  const obstructionShare = blocking > 5 ? clamp((blocking - 5) / 10, 0, 0.7) : 0;
  return { foregroundScaleCount: scaleCount, obstructionShare };
}

function bearingFromForward(forward: Vec3, basis: TangentBasis): number {
  const eastComp = dot(forward, basis.east);
  const northComp = dot(forward, basis.north);
  if (Math.hypot(eastComp, northComp) <= 1e-9) return 0;
  const rad = Math.atan2(eastComp, northComp);
  return ((rad * DEG_PER_RAD) % 360 + 360) % 360;
}

function sightDistancesM(radiusM: number, cellM: number): readonly number[] {
  const nearM = Math.max(15, cellM * 1.5);
  const farM = clamp(Math.max(4000, cellM * 80), 2500, Math.min(radiusM * 0.04, 60_000));
  const ratios = [0.02, 0.06, 0.14, 0.28, 0.48, 0.72, 1.0];
  return ratios.map(r => Math.max(nearM, r * farM));
}

export function measureSightline(
  world: WorldFaces,
  standDirRaw: Vec3,
  bearingDeg: number,
  cellM: number,
  eyeHeightM: number = FRAMING_RULES.defaultEyeHeightM,
  includeExtras = true,
): Answer<MeasuredSight> {
  const standLen = len(standDirRaw);
  if (!(standLen > 0 && Number.isFinite(standLen) && cellM > 0 && Number.isFinite(cellM))) {
    return failed({ kind: 'outside-law', law: 'good-views', says: 'Give a finite surface direction and positive cell size in metres.' });
  }
  const standDir = unit(standDirRaw, standLen);
  const standGround = world.ground.at({ direction: standDir, cellM });
  if (!standGround.ok) return standGround;
  const basis = tangentBasisAt(standGround.value.plumbUp ?? standDir);
  const normBearing = ((bearingDeg % 360) + 360) % 360;
  const bearingRad = normBearing * RAD_PER_DEG;
  const horizDir = unit(add(scale(basis.north, Math.cos(bearingRad)), scale(basis.east, Math.sin(bearingRad))));
  const rightDir = unit(cross(horizDir, basis.up));

  const standWater = sampleWaterOptional(world.waters, { direction: standDir, cellM });
  const standUnderWater = Boolean(standWater?.surfacePresent && standWater.depthM > 0.15);
  const baseSurfaceM = standUnderWater && standWater ? waterLevelOf(standWater) : levelOf(world, standGround.value);
  const eyeAltM = baseSurfaceM + eyeHeightM;
  const standSlopeSin = slopeSinOf(standGround.value, standDir);

  const distances = sightDistancesM(world.radiusM, cellM);
  let minHeightM = baseSurfaceM;
  let maxHeightM = baseSurfaceM;
  let peakSlopeSin = standSlopeSin;
  let targetNormal: Vec3 = standGround.value.normal;
  let targetDir: Vec3 = stepOnSphere(standDir, horizDir, distances[3]!, world.radiusM);
  let targetHeightM = baseSurfaceM;
  let targetRiseM = riseOf(world, standGround.value);
  let maxAngularTop = -PI / 2;
  let minAngularBot = PI / 2;
  let blocked = 0;
  let lateralHigh = 0;
  let bareRockSamples = 0;
  let maxIncisionM = standGround.value.incisionM ?? 0;
  const landforms = new Set<string>((standGround.value.forms ?? []).map(form => form.id));
  let passageCount = (standGround.value.forms ?? []).filter(form => form.passage !== undefined).length;

  let waterSeenCount = 0;
  let bestWater: WaterReading | null = standWater?.surfacePresent ? standWater : null;
  let waterProbes = 0;

  for (let idx = 0; idx < distances.length; idx++) {
    const d = distances[idx]!;
    const stepCellM = Math.max(cellM, d * 0.03);
    const pointDir = stepOnSphere(standDir, horizDir, d, world.radiusM);
    const sample = world.ground.at({ direction: pointDir, cellM: stepCellM });
    if (!sample.ok) return sample;

    let z = levelOf(world, sample.value);
    if (world.waters && (idx === 1 || idx === 3 || idx === 5)) {
      waterProbes += 1;
      const w = sampleWaterOptional(world.waters, { direction: pointDir, cellM: stepCellM });
      if (w?.surfacePresent) {
        waterSeenCount += 1;
        z = Math.max(z, waterLevelOf(w));
        if (!bestWater || w.depthM > bestWater.depthM) bestWater = w;
      }
    }

    const slopeSin = slopeSinOf(sample.value, pointDir);
    if (sample.value.looseM < 0.35 || slopeSin > 0.45) bareRockSamples += 1;
    if ((sample.value.incisionM ?? 0) > maxIncisionM) maxIncisionM = sample.value.incisionM ?? 0;
    for (const form of sample.value.forms ?? []) {
      landforms.add(form.id);
      if (form.passage !== undefined) passageCount += 1;
    }

    minHeightM = Math.min(minHeightM, z);
    maxHeightM = Math.max(maxHeightM, z);
    const curvatureDropM = (d * d) / (2 * Math.max(world.radiusM, 1));
    const relZ = z - curvatureDropM - eyeAltM;
    const angle = Math.atan2(relZ, d);
    if (idx >= 1) {
      maxAngularTop = Math.max(maxAngularTop, angle);
      minAngularBot = Math.min(minAngularBot, angle);
    }
    if (idx <= 1 && relZ > Math.max(2, d * 0.12)) blocked += 1;

    let localBestSlope = slopeSin;
    let localBestNormal = sample.value.normal;
    let localBestDir = pointDir;
    let localBestZ = z;
    let localBestRiseM = riseOf(world, sample.value);

    if (idx === 2 || idx === 4 || idx === 5) {
      const flankM = d * 0.35;
      const leftDir = stepOnSphere(pointDir, scale(rightDir, -1), flankM, world.radiusM);
      const rightFlankDir = stepOnSphere(pointDir, rightDir, flankM, world.radiusM);
      const leftSample = world.ground.at({ direction: leftDir, cellM: stepCellM });
      const rightSample = world.ground.at({ direction: rightFlankDir, cellM: stepCellM });
      if (leftSample.ok && rightSample.ok) {
        const lZ = levelOf(world, leftSample.value);
        const rZ = levelOf(world, rightSample.value);
        maxHeightM = Math.max(maxHeightM, lZ, rZ);
        minHeightM = Math.min(minHeightM, lZ, rZ);
        maxAngularTop = Math.max(
          maxAngularTop,
          Math.atan2(lZ - curvatureDropM - eyeAltM, d),
          Math.atan2(rZ - curvatureDropM - eyeAltM, d),
        );
        if (lZ > z + 35 && rZ > z + 35) lateralHigh += 1;
        else if (Math.max(lZ, rZ) > z + 50) lateralHigh += 0.5;
        const lSlope = slopeSinOf(leftSample.value, leftDir);
        const rSlope = slopeSinOf(rightSample.value, rightFlankDir);
        if (lSlope > localBestSlope) {
          localBestSlope = lSlope;
          localBestNormal = leftSample.value.normal;
          localBestDir = leftDir;
          localBestZ = lZ;
          localBestRiseM = riseOf(world, leftSample.value);
        }
        if (rSlope > localBestSlope) {
          localBestSlope = rSlope;
          localBestNormal = rightSample.value.normal;
          localBestDir = rightFlankDir;
          localBestZ = rZ;
          localBestRiseM = riseOf(world, rightSample.value);
        }
      }
    }

    const prominence = localBestSlope * 100 + Math.abs(localBestZ - baseSurfaceM) * 0.15;
    const prevProminence = peakSlopeSin * 100 + Math.abs(targetHeightM - baseSurfaceM) * 0.15;
    if (localBestSlope > peakSlopeSin || prominence > prevProminence) {
      peakSlopeSin = Math.max(peakSlopeSin, localBestSlope);
      targetNormal = localBestNormal;
      targetDir = localBestDir;
      targetHeightM = localBestZ;
      targetRiseM = localBestRiseM;
    }
  }

  if (includeExtras && world.ground.passagesNear) {
    const standPosM = scale(standDir, world.radiusM + riseOf(world, standGround.value) + baseSurfaceM);
    const passages = world.ground.passagesNear(standPosM, Math.max(600, cellM * 12));
    if (passages.ok) passageCount = Math.max(passageCount, passages.value.length);
  }

  const eyeM = scale(standDir, world.radiusM + riseOf(world, standGround.value) + eyeAltM);
  const targetM = scale(targetDir, world.radiusM + targetRiseM + targetHeightM);
  const toTarget = sub(targetM, eyeM);
  const actualTargetDistM = Math.max(1, len(toTarget));
  const forward = unit(toTarget, actualTargetDistM);
  const camRight = unitOr(cross(forward, basis.up), basis.east);
  const camUp = unit(cross(camRight, forward));
  const pitchRad = Math.asin(clamp(dot(forward, basis.up), -1, 1));
  const verticalSpanRad = Math.max(0.03, maxAngularTop - Math.max(minAngularBot, -0.14));

  const sight: SightProfile = {
    groundHeightM: levelOf(world, standGround.value),
    eyeHeightAboveGroundM: eyeHeightM,
    standSlopeSin,
    minHeightM,
    maxHeightM,
    reliefM: Math.max(0, maxHeightM - minHeightM),
    peakSlopeSin,
    targetNormal,
    targetDistanceM: actualTargetDistM,
    nearAnchorM: distances[0]!,
    farVisibleM: distances[distances.length - 1]!,
    verticalSpanRad,
    targetElevationRad: pitchRad,
    clearanceShare: 1 - blocked / 2,
    lateralFramingShare: clamp(lateralHigh / 3, 0, 1),
    bareRockShare: bareRockSamples / distances.length,
    incisionM: maxIncisionM,
    landformCount: landforms.size,
    landformLabels: [...landforms].slice(0, 4),
    passageCount,
  };

  const water: WaterObservation | null = world.waters
    ? {
        standUnderWater,
        standNearShore: !standUnderWater && waterSeenCount > 0,
        surfaceSeenShare: waterProbes > 0 ? waterSeenCount / waterProbes : 0,
        bodyKind: bestWater?.bodyKind ?? 'none',
        clearnessM: bestWater?.clearnessM ?? 0,
        waveHeightM: bestWater?.wave.significantHeightM ?? 0,
        foamShare: bestWater?.wave.foamShare ?? 0,
        flowSpeedMS: bestWater?.flowSpeedMS ?? 0,
        dischargeM3S: bestWater?.riverDischargeM3S ?? 0,
        iceCoverShare: bestWater?.iceCoverShare ?? 0,
        tideHeightM: bestWater?.level.tide.heightM ?? 0,
      }
    : null;

  const things = includeExtras
    ? sampleThingsOptional(world.things, { direction: standDir, cellM, heightM: riseOf(world, standGround.value) + baseSurfaceM }, Math.max(40, cellM * 4), eyeHeightM)
    : null;

  const stand: ViewStand = {
    kind: 'plain',
    eyeM,
    groundHeightM: Math.round(levelOf(world, standGround.value) * 100) / 100,
    heightAboveGroundM: Math.round(eyeHeightM * 100) / 100,
    forward,
    up: camUp,
    bearingDeg: Math.round(normBearing * 100) / 100,
    pitchDeg: Math.round(pitchRad * DEG_PER_RAD * 100) / 100,
    targetM,
    targetDistanceM: Math.round(actualTargetDistM * 10) / 10,
  };

  return succeeded({
    standDir,
    horizDir,
    basis,
    bearingDeg: normBearing,
    cellM,
    stand,
    targetDir,
    targetHeightM: targetRiseM + targetHeightM,
    sight,
    water,
    things,
  });
}

function chooseBestBearing(world: WorldFaces, standDir: Vec3, cellM: number, preferDir?: Vec3): number {
  const basis = tangentBasisAt(standDir);
  const stand = world.ground.at({ direction: standDir, cellM });
  if (!stand.ok) return 0;
  const baseH = levelOf(world, stand.value);
  const probeDists = [Math.max(400, cellM * 15), Math.max(2500, cellM * 60)];
  let bestBearing = 0;
  let bestMetric = -Infinity;

  for (let k = 0; k < AZIMUTH_PROBES; k++) {
    const bearingDeg = (k * 360) / AZIMUTH_PROBES;
    const rad = bearingDeg * RAD_PER_DEG;
    const horiz = unit(add(scale(basis.north, Math.cos(rad)), scale(basis.east, Math.sin(rad))));
    let metric = 0;
    for (const d of probeDists) {
      const pDir = stepOnSphere(standDir, horiz, d, world.radiusM);
      const g = world.ground.at({ direction: pDir, cellM: Math.max(cellM, d * 0.04) });
      if (!g.ok) continue;
      const slope = slopeSinOf(g.value, pDir);
      const levelM = levelOf(world, g.value), diff = Math.abs(levelM - baseH);
      metric += slope * 300 + Math.min(diff, 2500) * 0.4 + (g.value.incisionM ?? 0) * 1.2;
      if (d === probeDists[0] && levelM > baseH + d * 0.25) metric -= 250;
      const w = sampleWaterOptional(world.waters, { direction: pDir, cellM: Math.max(cellM, d * 0.04) });
      if (w?.surfacePresent) metric += 110;
    }
    if (preferDir) {
      const toPrefer = sub(preferDir, scale(standDir, dot(preferDir, standDir)));
      const pLen = len(toPrefer);
      if (pLen > 1e-6) metric += Math.max(0, dot(horiz, scale(toPrefer, 1 / pLen))) * 140;
    }
    if (metric > bestMetric) {
      bestMetric = metric;
      bestBearing = bearingDeg;
    }
  }
  return bestBearing;
}

async function openTimeSlices(world: WorldFaces, spanHours?: number): Promise<readonly TimedSlice[]> {
  if (!world.lightFace) return [];
  const spanS = spanHours !== undefined && Number.isFinite(spanHours) && spanHours > 0
    ? spanHours * 3600
    : clamp(world.dayS, 3600, 14 * DEFAULT_DAY_S);
  const slices: TimedSlice[] = [];
  for (let i = 0; i < HOUR_SLOTS; i++) {
    const offsetS = (spanS * i) / HOUR_SLOTS;
    const sliceMoment = i === 0 ? world.baseMoment : toMoment(world.baseMoment + nearestSteps(offsetS));
    const opened = i === 0 && world.baseLight
      ? succeeded(world.baseLight)
      : await world.lightFace.of({ address: world.worldAddress, moment: sliceMoment });
    if (opened.ok) slices.push({ moment: sliceMoment, offsetS, light: opened.value });
  }
  return slices;
}

async function weatherAtHour(
  world: WorldFaces,
  standDir: Vec3,
  cellM: number,
  heightM: number,
  sliceMoment: Moment,
  cache: Map<Moment, Weather | null>,
): Promise<WeatherObservation | null> {
  const safeHeightM = Math.max(10, heightM);
  let weatherAtSlice: Weather | null;
  if (sliceMoment === world.baseMoment) {
    weatherAtSlice = world.weather;
  } else if (cache.has(sliceMoment)) {
    weatherAtSlice = cache.get(sliceMoment) ?? null;
  } else if (!world.weatherFace) {
    weatherAtSlice = null;
  } else {
    const opened = await world.weatherFace.of({ address: world.worldAddress, moment: sliceMoment });
    weatherAtSlice = opened.ok ? opened.value : null;
    cache.set(sliceMoment, weatherAtSlice);
  }
  if (!weatherAtSlice) return null;
  const sample = weatherAtSlice.at({ direction: standDir, cellM, heightM: safeHeightM }, 'sustained');
  return sample.ok ? weatherObservationFrom(sample.value) : null;
}

function buildMark(
  world: WorldFaces,
  measured: MeasuredSight,
  hour: ViewHour,
  obs: ViewObservation,
): ViewMark {
  const scored = scoreObservation(obs);
  const tile = tileForDirection(measured.standDir, world.radiusM, measured.cellM);
  const address = placeKey({
    galaxy: world.parts.galaxy,
    star: world.parts.star,
    body: world.parts.body,
    ground: tile,
  });
  const coords = latLonDeg(measured.standDir);
  const id = `gv:${tile.face}/${tile.level}/${tile.i}/${tile.j}@${Math.round(measured.bearingDeg)}@${hour.offsetS}`;
  return {
    id,
    address,
    worldAddress: world.worldAddress,
    direction: measured.standDir,
    latitudeDeg: coords.latitudeDeg,
    longitudeDeg: coords.longitudeDeg,
    cellM: measured.cellM,
    stand: { ...measured.stand, kind: scored.standKind },
    lens: scored.lens,
    hour,
    score: scored.score,
    events: scored.events,
    causes: scored.causes,
    reason: scored.reason,
  };
}

export function scoreSpotNow(world: WorldFaces, spot: Spot): Answer<number> {
  const bearingDeg = chooseBestBearing(world, spot.direction, spot.cellM);
  const measured = measureSightline(world, spot.direction, bearingDeg, spot.cellM, FRAMING_RULES.defaultEyeHeightM, false);
  if (!measured.ok) return measured;
  let lightObs: LightObservation | null = null;
  if (world.baseLight) {
    const inc = world.baseLight.incident(
      { direction: measured.value.targetDir, heightM: measured.value.targetHeightM, cellM: spot.cellM, eyeM: measured.value.stand.eyeM },
      VISIBLE_VIEW_BANDS,
    );
    if (inc.ok) lightObs = lightObservationFrom(inc.value, measured.value, 0).light;
  }
  let weatherObs: WeatherObservation | null = null;
  if (world.weather) {
    const w = world.weather.at(
      { direction: measured.value.standDir, cellM: spot.cellM, heightM: Math.max(10, measured.value.sight.groundHeightM + 2) },
      'sustained',
    );
    if (w.ok) weatherObs = weatherObservationFrom(w.value);
  }
  const scored = scoreObservation({
    sight: measured.value.sight,
    water: measured.value.water,
    light: lightObs,
    weather: weatherObs,
    things: null,
    age: world.age,
  });
  return succeeded(scored.score.total);
}

export async function evaluateHoursAt(
  world: WorldFaces,
  spot: ViewSpotQuery,
): Promise<Answer<{ readonly measured: MeasuredSight; readonly readings: readonly ViewHourReading[]; readonly bestMark: ViewMark }>> {
  const basis = tangentBasisAt(spot.direction);
  const bearingDeg = spot.bearingDeg !== undefined
    ? spot.bearingDeg
    : spot.forward
      ? bearingFromForward(spot.forward, basis)
      : chooseBestBearing(world, spot.direction, spot.cellM);
  const measured = measureSightline(
    world,
    spot.direction,
    bearingDeg,
    spot.cellM,
    spot.eyeHeightM ?? FRAMING_RULES.defaultEyeHeightM,
    true,
  );
  if (!measured.ok) return measured;

  const slices = await openTimeSlices(world, spot.spanHours);
  const weatherCache = new Map<Moment, Weather | null>();
  const readings: ViewHourReading[] = [];
  let bestMark: ViewMark | null = null;

  const recordHour = async (moment: Moment, hour: ReturnType<typeof hourSummary>, light: ViewObservation['light']) => {
    const weatherObs = await weatherAtHour(
      world,
      measured.value.standDir,
      measured.value.cellM,
      measured.value.sight.groundHeightM + measured.value.sight.eyeHeightAboveGroundM,
      moment,
      weatherCache,
    );
    const obs: ViewObservation = {
      sight: measured.value.sight,
      water: measured.value.water,
      light,
      weather: weatherObs,
      things: measured.value.things,
      age: world.age,
      requestedFovYDeg: spot.fovYDeg,
    };
    const mark = buildMark(world, measured.value, hour, obs);
    readings.push({ hour, score: mark.score, events: mark.events });
    return mark;
  };

  if (slices.length === 0) {
    const hour = hourSummary(world.baseMoment, 0, null, null, null);
    const mark = await recordHour(world.baseMoment, hour, null);
    return succeeded({ measured: measured.value, readings, bestMark: mark });
  }

  for (const slice of slices) {
    const inc = slice.light.incident(
      {
        direction: measured.value.targetDir,
        heightM: measured.value.targetHeightM,
        cellM: measured.value.cellM,
        eyeM: measured.value.stand.eyeM,
      },
      VISIBLE_VIEW_BANDS,
    );
    const companionDeg = companionAngularDegAt(
      slice.light,
      measured.value.standDir,
      measured.value.cellM,
      measured.value.sight.groundHeightM,
    );
    const lit = inc.ok ? lightObservationFrom(inc.value, measured.value, companionDeg) : null;
    const hour = hourSummary(
      slice.moment,
      slice.offsetS,
      lit ? lit.light.solarElevationDeg : null,
      lit ? lit.light.crossLightDeg : null,
      lit ? lit.localSolarHour : null,
    );
    const mark = await recordHour(slice.moment, hour, lit ? lit.light : null);
    if (!bestMark || mark.score.total > bestMark.score.total) bestMark = mark;
  }

  return succeeded({ measured: measured.value, readings, bestMark: bestMark! });
}

interface ScreenedCandidate {
  readonly dir: Vec3;
  readonly score: number;
  readonly preferDir?: Vec3;
}

function fibonacciSpherePoints(count: number, seed: number, offsetIndex = 0): readonly Vec3[] {
  const phase = draw(seed, 'gv.phase', offsetIndex) * TAU;
  const out: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    const y = 1 - ((2 * (i + 0.5)) / count);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = phase + (i + offsetIndex) * GOLDEN_ANGLE_RAD;
    out.push(unit([r * Math.cos(phi), r * Math.sin(phi), y]));
  }
  return out;
}

function localRingPoints(center: Vec3, radiusM: number, planetRadiusM: number, seed: number): readonly Vec3[] {
  const basis = tangentBasisAt(center);
  const phase = draw(seed, 'gv.ring', 0) * TAU;
  const out: Vec3[] = [unit(center)];
  const rings: readonly [number, number][] = [
    [0.25, 6],
    [0.55, 12],
    [0.92, 16],
  ];
  for (const [frac, count] of rings) {
    const d = radiusM * frac;
    for (let i = 0; i < count; i++) {
      const a = phase + (i * TAU) / count + frac * 1.1;
      const tang = unit(add(scale(basis.east, Math.cos(a)), scale(basis.north, Math.sin(a))));
      out.push(stepOnSphere(basis.up, tang, d, planetRadiusM));
    }
  }
  return out;
}

function screenCandidates(
  world: WorldFaces,
  points: readonly { readonly dir: Vec3; readonly preferDir?: Vec3 }[],
  cellM: number,
  allowWaterFallback: boolean,
): ScreenedCandidate[] {
  const out: ScreenedCandidate[] = [];
  for (const entry of points) {
    let dir = unit(entry.dir);
    let g = world.ground.at({ direction: dir, cellM });
    if (!g.ok) continue;
    let w = sampleWaterOptional(world.waters, { direction: dir, cellM });
    let underWater = Boolean(w?.surfacePresent && w.depthM > 0.15);

    if (underWater) {
      const uphill = sub(g.value.normal, scale(dir, dot(g.value.normal, dir)));
      const upLen = len(uphill);
      if (upLen > 1e-4) {
        const tang = scale(uphill, 1 / upLen);
        for (const stepM of [Math.max(2000, cellM * 8), Math.max(18_000, cellM * 40)]) {
          const climbed = stepOnSphere(dir, tang, stepM, world.radiusM);
          const cg = world.ground.at({ direction: climbed, cellM });
          if (!cg.ok) continue;
          const cw = sampleWaterOptional(world.waters, { direction: climbed, cellM });
          if (!cw?.surfacePresent || cw.depthM <= 0.15) {
            dir = climbed;
            g = cg;
            w = cw;
            underWater = false;
            break;
          }
        }
      }
    }

    if (underWater && !allowWaterFallback) continue;
    const slope = slopeSinOf(g.value, dir);
    const score =
      slope * 400 +
      Math.max(0, levelOf(world, g.value)) * 0.06 +
      (g.value.incisionM ?? 0) * 1.4 +
      (g.value.forms?.length ?? 0) * 40 +
      (entry.preferDir ? 120 : 0) +
      (underWater ? -200 : 0);
    out.push({ dir, score, preferDir: entry.preferDir });
  }
  return out.sort((a, b) => b.score - a.score);
}

function selectSpatiallyDiverse<T extends { readonly dir: Vec3 }>(
  ranked: readonly T[],
  limit: number,
  minCosSeparation: number,
): T[] {
  const chosen: T[] = [];
  const thresholds = [minCosSeparation, Math.min(0.9995, (minCosSeparation + 1) * 0.5), 0.999999];
  for (const cosLimit of thresholds) {
    for (const candidate of ranked) {
      if (chosen.length >= limit) return chosen;
      if (chosen.includes(candidate)) continue;
      if (chosen.every(kept => dot(kept.dir, candidate.dir) <= cosLimit)) {
        chosen.push(candidate);
      }
    }
  }
  return chosen;
}

export async function searchWorldOffers(
  world: WorldFaces,
  query: ViewOfferQuery = {},
): Promise<Answer<readonly ViewMark[]>> {
  const most = clamp(Math.floor(query.most ?? 10), 1, 32);
  const cellM = query.cellM ?? query.around?.cellM ?? clamp(world.radiusM * 0.00012, 16, 400);
  const searchSeed = byName(world.seed, 'place', world.worldAddress);
  const around = query.around ?? (world.parts.ground ? { direction: tileCenterDirection(world.parts.ground), cellM } : undefined);

  const probeEntries: { readonly dir: Vec3; readonly preferDir?: Vec3 }[] = [];
  if (around) {
    const localRadiusM = query.radiusM ?? clamp(Math.max(8000, cellM * 60), 4000, world.radiusM * 0.15);
    for (const dir of localRingPoints(around.direction, localRadiusM, world.radiusM, searchSeed)) {
      probeEntries.push({ dir });
    }
  } else {
    for (const dir of fibonacciSpherePoints(48, searchSeed, 0)) probeEntries.push({ dir });
    for (const storm of (world.weather?.storms ?? []).filter(entry => entry.kind !== 'anticyclone').slice(0, 6)) {
      const stormDir = unit(storm.centerDir);
      const basis = tangentBasisAt(stormDir);
      const standOffsetM = clamp(storm.radiusM * 1.25, 12_000, world.radiusM * 0.08);
      const vantageDir = stepOnSphere(stormDir, basis.east, standOffsetM, world.radiusM);
      probeEntries.push({ dir: vantageDir, preferDir: stormDir });
    }
  }

  let screened = screenCandidates(world, probeEntries, cellM, false);
  if (!around && screened.length < Math.max(most + 6, 18)) {
    const extra = fibonacciSpherePoints(64, searchSeed, 73).map(dir => ({ dir }));
    screened = [...screened, ...screenCandidates(world, extra, cellM, false)].sort((a, b) => b.score - a.score);
  }
  if (screened.length < most) {
    screened = screenCandidates(world, probeEntries, cellM, true);
  }

  const minAngleRad = around ? 0.0004 : (14 * RAD_PER_DEG);
  const shortlisted = selectSpatiallyDiverse(screened, Math.max(most + 6, 16), Math.cos(minAngleRad));
  const slices = await openTimeSlices(world, query.spanHours);
  const weatherCache = new Map<Moment, Weather | null>();

  const evaluated: { readonly dir: Vec3; readonly mark: ViewMark }[] = [];
  for (const candidate of shortlisted) {
    const bearingDeg = chooseBestBearing(world, candidate.dir, cellM, candidate.preferDir);
    const measured = measureSightline(world, candidate.dir, bearingDeg, cellM, FRAMING_RULES.defaultEyeHeightM, true);
    if (!measured.ok) return measured;

    let bestMark: ViewMark | null = null;
    if (slices.length === 0) {
      const weatherObs = await weatherAtHour(
        world,
        measured.value.standDir,
        cellM,
        measured.value.sight.groundHeightM + measured.value.sight.eyeHeightAboveGroundM,
        world.baseMoment,
        weatherCache,
      );
      const hour = hourSummary(world.baseMoment, 0, null, null, null);
      bestMark = buildMark(world, measured.value, hour, {
        sight: measured.value.sight,
        water: measured.value.water,
        light: null,
        weather: weatherObs,
        things: measured.value.things,
        age: world.age,
      });
    } else {
      let bestSlice = slices[0]!;
      let bestLit: { readonly light: LightObservation; readonly localSolarHour: number } | null = null;
      let bestPreScore = -1;
      for (const slice of slices) {
        const inc = slice.light.incident(
          {
            direction: measured.value.targetDir,
            heightM: measured.value.targetHeightM,
            cellM,
            eyeM: measured.value.stand.eyeM,
          },
          VISIBLE_VIEW_BANDS,
        );
        if (!inc.ok) continue;
        const lit = lightObservationFrom(inc.value, measured.value, 0);
        const quick = scoreObservation({
          sight: measured.value.sight,
          water: measured.value.water,
          light: lit.light,
          weather: null,
          things: measured.value.things,
          age: world.age,
        });
        if (quick.score.total > bestPreScore) {
          bestPreScore = quick.score.total;
          bestSlice = slice;
          bestLit = lit;
        }
      }
      const companionDeg = companionAngularDegAt(
        bestSlice.light,
        measured.value.standDir,
        cellM,
        measured.value.sight.groundHeightM,
      );
      const finalLight = bestLit
        ? { ...bestLit.light, companionAngularDeg: companionDeg }
        : null;
      const weatherObs = await weatherAtHour(
        world,
        measured.value.standDir,
        cellM,
        measured.value.sight.groundHeightM + measured.value.sight.eyeHeightAboveGroundM,
        bestSlice.moment,
        weatherCache,
      );
      const hour = hourSummary(
        bestSlice.moment,
        bestSlice.offsetS,
        finalLight ? finalLight.solarElevationDeg : null,
        finalLight ? finalLight.crossLightDeg : null,
        bestLit ? bestLit.localSolarHour : null,
      );
      bestMark = buildMark(world, measured.value, hour, {
        sight: measured.value.sight,
        water: measured.value.water,
        light: finalLight,
        weather: weatherObs,
        things: measured.value.things,
        age: world.age,
      });
    }

    evaluated.push({ dir: measured.value.standDir, mark: bestMark });
  }

  evaluated.sort((a, b) => b.mark.score.total - a.mark.score.total || a.mark.id.localeCompare(b.mark.id));
  const picked = selectSpatiallyDiverse(evaluated, most, Math.cos(around ? 0.0003 : 11 * RAD_PER_DEG));
  return succeeded(picked.map(entry => entry.mark));
}

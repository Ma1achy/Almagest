import { stream } from '../../core/stream';
import type { V3 } from '../../core/sunlight';
import { phase, rate, steps, window, type Moment } from '../../universe/clock';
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
  saturationVapourPressurePa,
  scaleHeightM,
  smoothRange,
  unit3,
  windowSeed,
} from './math';
import {
  AMMONIA_VAPOUR,
  METHANE_VAPOUR,
  SILICATE_VAPOUR,
  WATER_VAPOUR,
  type GiantBandProfile,
  type GiantVortexRecord,
  type VapourRecord,
  type WeatherWorld,
  spinDayS,
} from './records';

const DEG_TO_RAD = Math.PI / 180;

// source: src/kinds/planet/giants/kinds.ts measured zonal wind profiles (Jupiter, Saturn, Uranus, Neptune)
const JUPITER_JETS: readonly (readonly [number, number])[] = [
  [-90, 0], [-79, 0], [-72, 12], [-67.5, 28], [-64, 0], [-60.5, 33], [-57, 2], [-52.5, 38],
  [-49, -3], [-43.5, 42], [-39.5, -10], [-36, 32], [-32, -20], [-27, 45], [-23.5, 0], [-19.5, -60],
  [-15, -15], [-11, 45], [-7, 140], [-3, 95], [0, 85], [3, 90], [7, 108], [10, 60], [14, -8],
  [17.5, -26], [20.5, 5], [23.7, 158], [27, 10], [31, -30], [35.5, 28], [39, -14], [43, 18],
  [47.5, 30], [52, -4], [56.5, 24], [60, 0], [65.5, 20], [71, 0], [78, 6], [90, 0],
];

const SATURN_JETS: readonly (readonly [number, number])[] = [
  [-90, 0], [-88, 120], [-84, 5], [-74, 85], [-66, 5], [-60, 105], [-53, 10], [-47, 120],
  [-40, 20], [-33, 200], [-22, 330], [-10, 370], [-4, 365], [0, 420], [4, 365], [10, 370],
  [22, 330], [33, 180], [40, 15], [47, 130], [54, 5], [61, 110], [68, 5], [76, 105],
  [82, 10], [87.5, 130], [90, 0],
];

const NEPTUNE_JETS: readonly (readonly [number, number])[] = Array.from({ length: 37 }, (_, i) => {
  const lat = -90 + i * 5;
  const taper = Math.abs(lat) > 75 ? clamp01((90 - Math.abs(lat)) / 15) : 1;
  return [lat, (-389 + 0.188 * lat * lat - 1.2e-5 * lat ** 4) * taper] as const;
});

const URANUS_JETS: readonly (readonly [number, number])[] = Array.from({ length: 37 }, (_, i) => {
  const lat = -90 + i * 5;
  const colat = (90 - lat) * DEG_TO_RAD;
  return [lat, 170 * (0.6 * Math.sin(colat) + Math.sin(3 * colat))] as const;
});

const HOT_JETS: readonly (readonly [number, number])[] = [
  [-90, 0], [-65, -250], [-45, -500], [-25, 900], [0, 3600], [25, 900], [45, -500], [65, -250], [90, 0],
];

const JUPITER_BANDS: readonly (readonly [number, number, number, number])[] = [
  [-90, 0.30, 0.30, 0.5], [-68, 0.36, 0.40, 0.7], [-53, 0.42, 0.44, 0.8], [-36.5, 0.70, 0.22, 0.5],
  [-21.5, 0.92, 0.06, 0.3], [-19.6, 0.22, 0.86, 0.8], [-8.5, 0.14, 0.95, 0.5], [-5, 0.88, 0.13, 0.2],
  [0, 0.82, 0.20, 0.15], [5, 0.84, 0.14, 0.25], [12, 0.10, 1.0, 0.9], [21.5, 0.93, 0.05, 0.2],
  [25, 0.34, 0.74, 0.35], [31.5, 0.78, 0.16, 0.4], [47, 0.36, 0.48, 0.7], [67, 0.36, 0.42, 0.7], [90, 0.30, 0.32, 0.5],
];

const SATURN_BANDS: readonly (readonly [number, number, number, number])[] = [
  [-90, 0.4, 0.5, 0.4], [-62, 0.5, 0.55, 0.3], [-42, 0.66, 0.5, 0.3], [-20, 0.6, 0.75, 0.15],
  [0, 0.95, 0.26, 0.05], [20, 0.62, 0.75, 0.15], [41, 0.66, 0.5, 0.3], [67, 0.58, 0.5, 0.3],
  [76, 0.62, 0.4, 0.15], [90, 0.2, 0.8, 0.1],
];

const NEPTUNE_BANDS: readonly (readonly [number, number, number, number])[] = [
  [-90, 0.10, 0.2, 0.3], [-48, 0.10, 0.34, 0.3], [-8, 0.0, 0.12, 0.2], [8, 0.0, 0.16, 0.2],
  [27, 0.10, 0.2, 0.3], [90, 0.05, 0.2, 0.3],
];

const URANUS_BANDS: readonly (readonly [number, number, number, number])[] = [
  [-90, 0.0, 0.62, 0.2], [0, 0.0, 0.30, 0.2], [45, 0.05, 0.12, 0.2], [90, 0.10, 0.02, 0.2],
];

const HOT_BANDS: readonly (readonly [number, number, number, number])[] = [
  [-90, 0.7, 0.0, 0.6], [-50, 0.6, 0.0, 0.7], [-25, 0.5, 0.0, 0.5], [0, 0.35, 0.0, 0.3],
  [25, 0.5, 0.0, 0.5], [50, 0.6, 0.0, 0.7], [90, 0.7, 0.0, 0.6],
];

export const GIANT_PROFILES: Record<string, GiantBandProfile> = {
  jupiter: {
    name: 'jupiter',
    jets: JUPITER_JETS,
    bands: JUPITER_BANDS,
    deformationRadiusM: 1.6e6,
    polarWaveCount: 8,
    polarWaveLatDeg: 83.4,
    polarWaveAmpMS: 18,
    vortices: [
      { lonDeg: -60, latDeg: -22.4, radiusM: 5.4e6, aspectRatio: 1.55, peakSpeedMS: 118, driftDegPerDay: -0.28, anticyclonic: true },
      { lonDeg: 25, latDeg: -33.5, radiusM: 2.9e6, aspectRatio: 1.35, peakSpeedMS: 85, driftDegPerDay: 0.42, anticyclonic: true },
      { lonDeg: 140, latDeg: -40.8, radiusM: 1.6e6, aspectRatio: 1.25, peakSpeedMS: 55, driftDegPerDay: 0.55, anticyclonic: true },
      { lonDeg: -115, latDeg: 19.2, radiusM: 1.8e6, aspectRatio: 1.4, peakSpeedMS: 48, driftDegPerDay: -0.18, anticyclonic: true },
      { lonDeg: 10, latDeg: 89.4, radiusM: 1.5e6, aspectRatio: 1.0, peakSpeedMS: 85, driftDegPerDay: 0.05, anticyclonic: false },
      { lonDeg: 200, latDeg: -88.8, radiusM: 2.0e6, aspectRatio: 1.0, peakSpeedMS: 85, driftDegPerDay: -0.12, anticyclonic: false },
    ],
    stormBirthsPerDay: 18,
    dayNightContrastK: 2,
    hotSpotShiftDeg: 0,
  },
  saturn: {
    name: 'saturn',
    jets: SATURN_JETS,
    bands: SATURN_BANDS,
    deformationRadiusM: 1.9e6,
    polarWaveCount: 6,
    polarWaveLatDeg: 76,
    polarWaveAmpMS: 32,
    vortices: [
      { lonDeg: 40, latDeg: -41.5, radiusM: 1.3e6, aspectRatio: 1.3, peakSpeedMS: 42, driftDegPerDay: 0.2, anticyclonic: true },
      { lonDeg: -120, latDeg: 42, radiusM: 1.1e6, aspectRatio: 1.3, peakSpeedMS: 38, driftDegPerDay: 0.25, anticyclonic: true },
      { lonDeg: 0, latDeg: 89.7, radiusM: 1.3e6, aspectRatio: 1.0, peakSpeedMS: 110, driftDegPerDay: 0.02, anticyclonic: false },
      { lonDeg: 0, latDeg: -89.7, radiusM: 1.6e6, aspectRatio: 1.0, peakSpeedMS: 110, driftDegPerDay: -0.02, anticyclonic: false },
    ],
    stormBirthsPerDay: 10,
    dayNightContrastK: 2,
    hotSpotShiftDeg: 0,
  },
  neptune: {
    name: 'neptune',
    jets: NEPTUNE_JETS,
    bands: NEPTUNE_BANDS,
    deformationRadiusM: 1.3e6,
    polarWaveCount: 4,
    polarWaveLatDeg: 72,
    polarWaveAmpMS: 14,
    vortices: [
      { lonDeg: -35, latDeg: -21, radiusM: 3.3e6, aspectRatio: 1.8, peakSpeedMS: 130, driftDegPerDay: -0.8, anticyclonic: true },
      { lonDeg: 70, latDeg: -54, radiusM: 1.1e6, aspectRatio: 1.3, peakSpeedMS: 60, driftDegPerDay: 0.9, anticyclonic: true },
    ],
    stormBirthsPerDay: 5,
    dayNightContrastK: 1,
    hotSpotShiftDeg: 0,
  },
  uranus: {
    name: 'uranus',
    jets: URANUS_JETS,
    bands: URANUS_BANDS,
    deformationRadiusM: 1.3e6,
    polarWaveCount: 3,
    polarWaveLatDeg: 68,
    polarWaveAmpMS: 8,
    vortices: [
      { lonDeg: 110, latDeg: 32, radiusM: 1.2e6, aspectRatio: 1.3, peakSpeedMS: 45, driftDegPerDay: 0.35, anticyclonic: true },
    ],
    stormBirthsPerDay: 3,
    dayNightContrastK: 1,
    hotSpotShiftDeg: 0,
  },
  hot: {
    name: 'hot',
    jets: HOT_JETS,
    bands: HOT_BANDS,
    deformationRadiusM: 1.4e7,
    polarWaveCount: 2,
    polarWaveLatDeg: 60,
    polarWaveAmpMS: 45,
    vortices: [
      { lonDeg: 18, latDeg: -24, radiusM: 8.5e6, aspectRatio: 1.6, peakSpeedMS: 380, driftDegPerDay: 2.1, anticyclonic: true },
    ],
    stormBirthsPerDay: 4,
    dayNightContrastK: 420,
    hotSpotShiftDeg: 18,
  },
};

function interpolateTable(table: readonly (readonly [number, number])[], x: number): number {
  if (table.length === 0) return 0;
  if (x <= table[0]![0]) return table[0]![1];
  const last = table[table.length - 1]!;
  if (x >= last[0]) return last[1];
  let lo = 0;
  let hi = table.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table[mid]![0] <= x) lo = mid;
    else hi = mid;
  }
  const [x0, y0] = table[lo]!;
  const [x1, y1] = table[hi]!;
  const t = (x - x0) / Math.max(x1 - x0, 1e-9);
  return y0 + (y1 - y0) * t;
}

function interpolateBand(
  table: readonly (readonly [number, number, number, number])[],
  latDeg: number,
): [cloud: number, dye: number, rough: number] {
  if (table.length === 0) return [0.5, 0.3, 0.3];
  if (latDeg <= table[0]![0]) return [table[0]![1], table[0]![2], table[0]![3]];
  const last = table[table.length - 1]!;
  if (latDeg >= last[0]) return [last[1], last[2], last[3]];
  let lo = 0;
  let hi = table.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table[mid]![0] <= latDeg) lo = mid;
    else hi = mid;
  }
  const a = table[lo]!;
  const b = table[hi]!;
  const t = (latDeg - a[0]) / Math.max(b[0] - a[0], 1e-9);
  return [
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
    a[3] + (b[3] - a[3]) * t,
  ];
}

export function giantProfileFor(world: WeatherWorld): GiantBandProfile {
  if (world.giantProfile) return world.giantProfile;
  if (world.giantKind && GIANT_PROFILES[world.giantKind]) return GIANT_PROFILES[world.giantKind]!;
  if (world.meanTemperatureK > 700) return GIANT_PROFILES.hot!;

  // source: Rhines scale L_R = sqrt(U / beta) determines the number of zonal jets on rotating giants
  const omega = (2 * Math.PI) / Math.max(spinDayS(world), 3600);
  const beta = (2 * omega) / world.radiusM;
  const typicalJetMS = clampValue(90 * (world.meanTemperatureK / 165) ** 0.5, 35, 360);
  const rhinesM = Math.sqrt(typicalJetMS / Math.max(beta, 1e-13));
  const jetCount = clampValue(Math.round((Math.PI * world.radiusM) / Math.max(rhinesM * 2.2, world.radiusM * 0.12)), 3, 15);
  const baseSeed = stream(world.seed, 'weather.giant.bands', 0);

  const jets: [number, number][] = [];
  const bands: [number, number, number, number][] = [];
  for (let i = 0; i <= 36; i++) {
    const latDeg = -90 + i * 5;
    const latRad = latDeg * DEG_TO_RAD;
    const cosL = Math.cos(latRad);
    const wave = Math.cos(jetCount * latRad + (drawUnit(baseSeed, 1) - 0.5) * 0.6);
    const superRot = Math.exp(-((latDeg / 18) ** 2)) * typicalJetMS * (world.meanTemperatureK < 90 ? -1.4 : 1.3);
    const eastMS = (superRot + 0.55 * typicalJetMS * wave) * smoothRange(0, 0.15, cosL);
    jets.push([latDeg, eastMS]);
    const cloud = clamp01(0.5 + 0.35 * Math.sin(jetCount * latRad + 0.4) * cosL ** 0.4);
    const dye = clamp01(0.45 - 0.3 * Math.sin(jetCount * latRad + 0.4));
    bands.push([latDeg, cloud, dye, 0.3 + 0.4 * Math.abs(Math.sin(latRad))]);
  }

  const vortexCount = 2 + Math.floor(drawUnit(baseSeed, 2) * 4);
  const vortices: GiantVortexRecord[] = [];
  for (let k = 0; k < vortexCount; k++) {
    const s = stream(world.seed, 'weather.giant.vortex', k);
    const hemi = k % 2 === 0 ? -1 : 1;
    const latDeg = hemi * (16 + drawUnit(s, 0) * 34);
    const lonDeg = drawUnit(s, 1) * 360 - 180;
    const radiusM = world.radiusM * (0.025 + 0.055 * drawUnit(s, 2));
    const peakSpeedMS = typicalJetMS * (0.45 + 0.65 * drawUnit(s, 3));
    const driftDegPerDay = (drawUnit(s, 4) - 0.5) * 1.1;
    vortices.push({
      lonDeg,
      latDeg,
      radiusM,
      aspectRatio: 1.2 + 0.5 * drawUnit(s, 5),
      peakSpeedMS,
      driftDegPerDay,
      anticyclonic: drawUnit(s, 6) > 0.25,
    });
  }

  return {
    name: world.giantKind ?? 'generated-giant',
    jets,
    bands,
    deformationRadiusM: rhinesM * 0.25,
    polarWaveCount: 4 + Math.floor(drawUnit(baseSeed, 3) * 5),
    polarWaveLatDeg: 74 + drawUnit(baseSeed, 4) * 10,
    polarWaveAmpMS: typicalJetMS * 0.16,
    vortices,
    stormBirthsPerDay: 8,
    dayNightContrastK: world.sky.locked ? 350 : 2,
    hotSpotShiftDeg: world.sky.locked ? 16 : 0,
  };
}

export function giantVortexCenterAt(vortex: GiantVortexRecord, moment: Moment): V3 {
  const periodS = Math.abs(vortex.driftDegPerDay) > 1e-6
    ? (360 / Math.abs(vortex.driftDegPerDay)) * 86400
    : Infinity;
  const driftTurn = periodS === Infinity ? 0 : phase(moment, rate(periodS)) * Math.sign(vortex.driftDegPerDay);
  const lonRad = vortex.lonDeg * DEG_TO_RAD + driftTurn * 2 * Math.PI;
  const latRad = vortex.latDeg * DEG_TO_RAD;
  const cosLat = Math.cos(latRad);
  return [cosLat * Math.cos(lonRad), cosLat * Math.sin(lonRad), Math.sin(latRad)];
}

export interface GiantCloudDeck {
  readonly condensate: VapourRecord;
  readonly cloudBasePressurePa: number;
  readonly cloudBaseAltitudeM: number;
  readonly cover: number;
}

export interface GiantWeatherState {
  readonly pressurePa: number;
  readonly pressureAnomalyPa: number;
  readonly temperatureK: number;
  readonly windTangentMS: V3;
  readonly verticalWindMS: number;
  readonly bandCloudCover: number;
  readonly chromophoreDye: number;
  readonly activeStormCover: number;
  readonly lightningRatePerKm2H: number;
  readonly cloudDecks: readonly GiantCloudDeck[];
  readonly dominantCloudKind: string;
}

const GIANT_CONDENSATES: readonly VapourRecord[] = [
  METHANE_VAPOUR,
  AMMONIA_VAPOUR,
  WATER_VAPOUR,
  SILICATE_VAPOUR,
];

export function giantWeatherAt(
  world: WeatherWorld,
  dir: V3,
  altitudeM: number,
  moment: Moment,
): GiantWeatherState {
  const profile = giantProfileFor(world);
  const sinLat = clampValue(dir[2], -1, 1);
  const latRad = Math.asin(sinLat);
  const latDeg = latRad / DEG_TO_RAD;
  const cosLat = Math.sqrt(Math.max(0, 1 - sinLat * sinLat));
  const spinSign = world.sky.spinWay;
  const scaleM = scaleHeightM(world, world.meanTemperatureK);

  const pressurePa = world.surfacePressurePa * Math.exp(-altitudeM / Math.max(scaleM, 100));
  const lapseKM = world.gravityMS2 / world.heatCapacityJKgK;
  const tropoM = 2.6 * scaleM;
  const baseTempAtAltK = altitudeM <= tropoM
    ? world.meanTemperatureK - 0.72 * lapseKM * altitudeM
    : world.meanTemperatureK - 0.72 * lapseKM * tropoM + 0.15 * lapseKM * (altitudeM - tropoM);

  const dayShiftRad = profile.hotSpotShiftDeg * DEG_TO_RAD;
  const subsolar = Math.cos(Math.atan2(dir[1], dir[0]) - dayShiftRad) * cosLat;
  const dayNightK = profile.dayNightContrastK * 0.5 * subsolar;

  const jetEastMS = interpolateTable(profile.jets, latDeg);
  const [bandCloud, bandDye, bandRough] = interpolateBand(profile.bands, latDeg);
  const heightWindFactor = 0.65 + 0.45 * Math.exp(-altitudeM / Math.max(2 * scaleM, 1000));
  let wind = eastNorthToTangent(dir, world.sky.spinWay * jetEastMS * heightWindFactor, 0);

  // source: Rossby / polar polygonal jet waves (Saturn north polar hexagon, Jupiter circumpolar)
  const waveLatDist = Math.abs(Math.abs(latDeg) - profile.polarWaveLatDeg);
  const waveBand = Math.exp(-((waveLatDist / 6.5) ** 2));
  const wavePeriodS = Math.max(spinDayS(world) * 14, 86400);
  const wavePhase = phase(moment, rate(wavePeriodS)) * 2 * Math.PI;
  const lonRad = Math.atan2(dir[1], dir[0]);
  const waveVal = Math.sin(profile.polarWaveCount * lonRad - wavePhase);
  const waveNorthMS = profile.polarWaveAmpMS * waveBand * waveVal * cosLat;
  const waveTan = eastNorthToTangent(dir, 0, waveNorthMS);
  wind = [wind[0] + waveTan[0], wind[1] + waveTan[1], wind[2] + waveTan[2]];

  let pressureAnomalyPa = 0;
  let vortexCloudBoost = 0;
  let vortexUpMS = 0;

  for (let i = 0; i < profile.vortices.length; i++) {
    const vortex = profile.vortices[i]!;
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
    const turnSign = (vortex.anticyclonic ? -1 : 1) * hemi * spinSign;
    const profileSpeed = vortex.peakSpeedMS * scaledR * Math.exp(0.5 * (1 - scaledR * scaledR));
    const tang = cross3(center, dir);
    const tangLen = Math.hypot(tang[0], tang[1], tang[2]);
    if (tangLen > 1e-9) {
      const invLen = (turnSign * profileSpeed * heightWindFactor) / tangLen;
      wind = [wind[0] + tang[0] * invLen, wind[1] + tang[1] * invLen, wind[2] + tang[2] * invLen];
    }
    const core = Math.exp(-0.5 * scaledR * scaledR);
    pressureAnomalyPa += (vortex.anticyclonic ? 1 : -1) * 1400 * (vortex.peakSpeedMS / 100) * core;
    vortexCloudBoost += (vortex.anticyclonic ? 0.35 : -0.15) * core;
    vortexUpMS += (vortex.anticyclonic ? 0.4 : 0.9) * core;
  }

  const stormLifeS = 3 * 86400;
  const stormTicks = steps(stormLifeS);
  const halfTicks = stormTicks >> 1n;
  const stormSlots = clampValue(Math.round(profile.stormBirthsPerDay * 0.5), 2, 12);
  let activeStormCover = 0;
  let lightningRatePerKm2H = 0;

  for (let slot = 0; slot < stormSlots; slot++) {
    const off = (halfTicks * BigInt((slot * 5) % stormSlots)) / BigInt(stormSlots);
    for (let gen = 0; gen < 2; gen++) {
      const win = window(moment, stormTicks, off + (gen === 1 ? halfTicks : 0n));
      const age = win.share;
      const envelope = Math.sin(Math.PI * age);
      if (envelope < 0.02) continue;
      const seed = windowSeed(world.seed, 'weather.giant.plume', win.number, slot * 2 + gen);
      const latS = (drawUnit(seed, 0) * 2 - 1) * 65;
      const jetAtStorm = interpolateTable(profile.jets, latS);
      const cosS = Math.cos(latS * DEG_TO_RAD);
      const lon0 = drawUnit(seed, 1) * 2 * Math.PI;
      const lonNow = lon0 + (jetAtStorm * age * stormLifeS) / Math.max(world.radiusM * cosS, 1);
      const center: V3 = [cosS * Math.cos(lonNow), cosS * Math.sin(lonNow), Math.sin(latS * DEG_TO_RAD)];
      const stormRadM = profile.deformationRadiusM * (0.45 + 0.55 * drawUnit(seed, 2));
      const distM = greatCircleDistanceM(dir, center, world.radiusM);
      if (distM > 3 * stormRadM) continue;
      const intensity = envelope * Math.exp(-((distM / stormRadM) ** 2));
      activeStormCover = Math.max(activeStormCover, intensity);
      vortexUpMS += 2.8 * intensity;
      lightningRatePerKm2H += 0.35 * intensity * (world.meanTemperatureK > 110 ? 1 : 0.2);
    }
  }

  const eddyVal = advectedSpherePatch(
    dir,
    moment,
    world.radiusM,
    Math.max(profile.deformationRadiusM * 1.4, 4e5),
    4 * 86400,
    wind,
    world.seed,
    'weather.giant.eddy',
  );
  const eddyPerturb = eastNorthToTangent(dir, 0, bandRough * 12 * eddyVal);
  wind = [wind[0] + eddyPerturb[0], wind[1] + eddyPerturb[1], wind[2] + eddyPerturb[2]];

  const temperatureK = Math.max(25, baseTempAtAltK + dayNightK + 2.5 * eddyVal);
  const cloudDecks: GiantCloudDeck[] = [];
  for (const cond of GIANT_CONDENSATES) {
    const satP = saturationVapourPressurePa(cond, world.meanTemperatureK);
    const ratio = satP / Math.max(world.surfacePressurePa, 1);
    if (ratio > 1e-5 && ratio < 200) {
      const deckPressurePa = clampValue(world.surfacePressurePa * Math.sqrt(ratio), 500, 1e6);
      const deckAltM = Math.max(0, -scaleM * Math.log(deckPressurePa / Math.max(world.surfacePressurePa, 1)));
      const cover = clamp01(bandCloud + vortexCloudBoost + 0.14 * eddyVal + 0.5 * activeStormCover);
      cloudDecks.push({ condensate: cond, cloudBasePressurePa: deckPressurePa, cloudBaseAltitudeM: deckAltM, cover });
    }
  }

  const totalCloud = clamp01(bandCloud + vortexCloudBoost + 0.12 * eddyVal + 0.45 * activeStormCover);
  const dominantCloudKind = activeStormCover > 0.35
    ? 'Cumulonimbus capillatus incus'
    : totalCloud > 0.65
      ? 'Stratocumulus undulatus'
      : totalCloud > 0.25
        ? 'Altocumulus stratiformis'
        : 'Cirrus fibratus';

  return {
    pressurePa: Math.max(1, pressurePa + pressureAnomalyPa),
    pressureAnomalyPa,
    temperatureK,
    windTangentMS: wind,
    verticalWindMS: vortexUpMS,
    bandCloudCover: totalCloud,
    chromophoreDye: clamp01(bandDye - 0.25 * vortexCloudBoost),
    activeStormCover,
    lightningRatePerKm2H,
    cloudDecks,
    dominantCloudKind,
  };
}

export function giantBandDriftDirection(center: V3): V3 {
  return unit3([-center[1], center[0], 0]);
}

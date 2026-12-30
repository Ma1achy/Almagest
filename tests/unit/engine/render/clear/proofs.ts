import { clamp, scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { gasConstantJMolK } from '../../../../../src/core/physics/constants';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { latticeWater } from '../../../../../src/core/random/lattice.twin';
import { LIQUID_RECORDS } from '../../../../../src/makers/land/waters/liquids';
import type { DissolvedMatter } from '../../../../../src/makers/land/waters/light/optics';
import type { SwellTrain } from '../../../../../src/makers/land/waters/light/spectrum';
import type { Channels } from '../../../../../src/engine/render/picture/bands';
import type { Projection } from '../../../../../src/engine/render/picture/contract';
import { AtmosphericAir, bakePhysicalSkyDome, EARTH_AIR, sampleSkyDomeRgb } from '../../../../../src/engine/render/clear/air';
import {
  ClearScene,
  type ClearOpticalRecord,
  type SurfaceCragRecord,
  type WaveFieldRecord,
  type WaveHarmonic,
} from '../../../../../src/engine/render/clear/contract';
import { clearNoise2, clearNoise3 } from '../../../../../src/engine/render/clear/field';
import { bakeSdfBrick, PhasorRippleTile, type SdfBrickRecord } from '../../../../../src/engine/render/clear/grid-fields';
import { liquidOpticsInBands, opticalRecordFromSubstance } from '../../../../../src/engine/render/clear/optics';
import { buildSpectralWaterMedium } from '../../../../../src/engine/render/clear/spectral-water';
import { solveUnderwaterLightField } from '../../../../../src/engine/render/clear/water-field';
import { bakeWavePages } from '../../../../../src/engine/render/clear/wave-pages';
import { buildCausticNets } from '../../../../../src/engine/render/clear/caustic-net';
import { FourierSea } from '../../../../../src/engine/render/clear/wave-surface';

export type ClearProofName =
  | 'lake-below'
  | 'lake-above'
  | 'lake-half'
  | 'greenhouse-fog'
  | 'wood-sun'
  | 'visor-star'
  | 'glacier-ice';

export const CLEAR_PROOF_NAMES: readonly ClearProofName[] = [
  'lake-below',
  'lake-above',
  'lake-half',
  'greenhouse-fog',
  'wood-sun',
  'visor-star',
  'glacier-ice',
];

function randUnit(seed: number, a: number, b: number, c: number): number {
  return (latticeWater(a | 0, b | 0, c | 0, seed | 0) >>> 0) / 4294967296;
}

function pitchVec(v: Vector3, pitchRad: number): Vector3 {
  if (pitchRad === 0) return v;
  const c = Math.cos(pitchRad);
  const s = Math.sin(pitchRad);
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
}

function worldToCam(eastM: number, northM: number, upM: number, pitchRad: number): Vector3 {
  return pitchVec([eastM, -upM, northM], pitchRad);
}

function camToWorld(pt: Vector3, pitchRad: number): readonly [number, number, number] {
  const u = pitchVec(pt, -pitchRad);
  return [u[0], u[2], -u[1]];
}

function boxMarginWall(
  pt: Vector3,
  leastM: Vector3,
  dims: readonly [number, number, number],
  cellM: number,
  openBottom = false,
): number {
  const pad = 2.5 * cellM;
  const maxX = leastM[0] + (dims[0] - 1) * cellM;
  const maxY = leastM[1] + (dims[1] - 1) * cellM;
  const maxZ = leastM[2] + (dims[2] - 1) * cellM;
  const wallX = Math.max(leastM[0] + pad - pt[0], pt[0] - (maxX - pad));
  const wallY = openBottom ? (leastM[1] + pad - pt[1]) : Math.max(leastM[1] + pad - pt[1], pt[1] - (maxY - pad));
  const wallZ = Math.max(leastM[2] + pad - pt[2], pt[2] - (maxZ - pad));
  return Math.max(wallX, wallY, wallZ);
}

function substanceOptics(
  id: string,
  bands: Bands,
  overrides: Partial<ClearOpticalRecord> = {},
): ClearOpticalRecord {
  const res = opticalRecordFromSubstance(id, bands, overrides);
  if (res.ok) return res.value;
  return {
    refractiveIndex: 1.5,
    absorptionPerM: [20, 20, 20],
    scatteringPerM: [0, 0, 0],
    asymmetryG: 0,
    thicknessM: 0.02,
    roughness: 0.5,
    albedo: [0.3, 0.3, 0.3],
    metallic: [0, 0, 0],
    emissionWm2Sr: [0, 0, 0],
    doubleSided: false,
    dielectricBoundary: false,
    subsurfaceScaleM: 0,
    ...overrides,
  };
}

function fallbackWaveField(seed: number, choppy: number, foamThreshold: number): WaveFieldRecord {
  // source: Pierson-Moskowitz directional gravity-capillary wave spectrum harmonics.
  const specs: readonly [number, number, number, number][] = [
    [0.52, 0.34, 0.068, 0.28],
    [0.88, -0.42, 0.048, 0.34],
    [1.38, 0.68, 0.034, 0.38],
    [2.15, -0.78, 0.024, 0.42],
    [3.25, 0.22, 0.017, 0.42],
    [4.80, -1.18, 0.011, 0.38],
  ];
  const harmonics: WaveHarmonic[] = specs.map(([k, ang, amp, steep], i) => ({
    dirX: Math.cos(ang),
    dirY: Math.sin(ang),
    wavenumberPerM: k,
    amplitudeM: amp * choppy,
    phaseRad: randUnit(seed, i, 13, 7) * 2 * Math.PI,
    steepness: steep * Math.min(1.15, choppy),
  }));
  return {
    harmonics,
    subpixelSlopeVar: 0.0055 * choppy,
    microRippleAmp: 0.002 * choppy,
    microRippleScaleM: 0.26,
    foamThreshold,
    foamAlbedo: [0.93, 0.95, 0.97],
    meniscusHeightM: 0.0019,
    seed: seed ^ 0x193a,
  };
}

function addBoxFrame(
  scene: ClearScene,
  address: string,
  centreM: Vector3,
  halfM: Vector3,
  optical: ClearOpticalRecord,
): void {
  scene.addSurface({
    address,
    shape: { type: 'box', centreM, halfM },
    optical,
  });
}

function addArchingFernSpray(
  scene: ClearScene,
  prefix: string,
  potTopM: Vector3,
  count: number,
  halfUM: number,
  halfVM: number,
  seed: number,
  primary: ClearOpticalRecord,
  secondary: ClearOpticalRecord,
  pairs = 5,
): void {
  for (let i = 0; i < count; i++) {
    const az = (i / count) * 2 * Math.PI + (randUnit(seed, i, 3, 11) - 0.5) * 0.55;
    const tilt = 0.52 + 0.42 * randUnit(seed, i, 7, 17);
    const sc = 0.80 + 0.36 * randUnit(seed, i, 41, 47);
    const rOut = halfVM * sc * 0.62;
    const dirX = Math.cos(az);
    const dirZ = Math.sin(az);
    const vAxis = unit([dirX * Math.sin(tilt), -Math.cos(tilt), dirZ * Math.sin(tilt)]);
    const uAxis = unit([-dirZ, 0.12 * (randUnit(seed, i, 19, 29) - 0.5), dirX]);
    scene.addSurface({
      address: `${prefix}-${i}`,
      shape: {
        type: 'quad',
        originM: [
          potTopM[0] + vAxis[0] * rOut,
          potTopM[1] + vAxis[1] * rOut,
          potTopM[2] + vAxis[2] * rOut,
        ],
        uAxis,
        vAxis,
        halfUM: halfUM * sc,
        halfVM: halfVM * sc,
        mask: {
          mode: 'cluster',
          lobeCount: pairs,
          lobeDepth: 0.72,
          veinStrength: 0.48,
          edgeSoftness: 0.032,
        },
      },
      optical: i % 2 === 0 ? primary : secondary,
    });
  }
}

interface AquaticRigOptions {
  readonly pitchRad: number;
  readonly waterUpM: number;
  readonly eyeHeightAboveWaterM: number;
  readonly sunUpZ: Vector3;
  readonly visibilityKm: number;
  readonly enableVeil: boolean;
  readonly matter: DissolvedMatter;
  readonly windSpeedMS: number;
  readonly windDirRad: number;
  readonly depthM: number;
  readonly swells: readonly SwellTrain[];
  readonly wavePageCenterN: number;
  readonly pageSpecs: readonly (readonly [number, number])[];
  readonly foamStrength: number;
  readonly withCaustics: boolean;
  readonly causticNearHalfM?: number;
  readonly fieldScaleFactor?: number;
  readonly floorDepthFn?: (e: number, n: number) => number;
  readonly floorAlbedoRgb: Vec3;
  readonly maxFieldDepthM: number;
  readonly seed: number;
  readonly hiRes: boolean;
}

function attachAquaticRig(
  scene: ClearScene,
  bands: Bands,
  opt: AquaticRigOptions,
): { waterMediumIdx: number; waveIdx: number; east: Vector3; north: Vector3; up: Vector3 } {
  const east = unit(pitchVec([1, 0, 0], opt.pitchRad));
  const north = unit(pitchVec([0, 0, 1], opt.pitchRad));
  const up = unit(pitchVec([0, -1, 0], opt.pitchRad));
  const sunAir = unit(opt.sunUpZ);
  const radScale = 160;

  const air = new AtmosphericAir(EARTH_AIR, sunAir);
  const dome = bakePhysicalSkyDome(air, {
    width: opt.hiRes ? 256 : 48,
    height: opt.hiRes ? 84 : 20,
    visibilityKm: opt.visibilityKm,
    radianceScale: radScale,
  });

  const waterSpectral = buildSpectralWaterMedium(LIQUID_RECORDS.water, opt.matter);
  const waterBands = liquidOpticsInBands(LIQUID_RECORDS.water, opt.matter, bands);
  const nW = waterSpectral.refractiveIndex;
  const sz = Math.sqrt(Math.max(0.04, 1 - (1 - sunAir[2] * sunAir[2]) / (nW * nW)));
  const sunInWater: Vector3 = [sunAir[0] / nW, sunAir[1] / nW, sz];
  const field = solveUnderwaterLightField(
    waterSpectral,
    {
      sunInWater,
      sunIrradiance8: waterSpectral.bands.liftRgb(air.directSunRgb),
      skyRadiance8: d => {
        const rgb = sampleSkyDomeRgb(dome, d);
        return waterSpectral.bands.liftRgb([rgb[0]! / radScale, rgb[1]! / radScale, rgb[2]! / radScale]);
      },
    },
    opt.maxFieldDepthM,
    waterSpectral.bands.liftRgb(opt.floorAlbedoRgb),
    {
      maxRounds: opt.hiRes ? 28 : 14,
      polarBins: opt.hiRes ? 12 : 8,
      azimuthBins: opt.hiRes ? 16 : 12,
    },
  );

  // source: ISO 2533 standard sea-level atmosphere (101325 Pa, 288.15 K, dry air molar mass 0.0289644 kg/mol) and 35 g/kg seawater density.
  const standardAirDensityKgM3 = (101325 * 0.0289644) / (gasConstantJMolK * 288.15);
  const seaWaterDensityKgM3 = LIQUID_RECORDS.water.baseDensityKgM3 * (1 + LIQUID_RECORDS.water.halineContractionPerGKg * 35);
  const sea = new FourierSea(
    {
      liquid: LIQUID_RECORDS.water,
      liquidDensityKgM3: seaWaterDensityKgM3,
      gas: { densityKgM3: standardAirDensityKgM3, kinematicViscosityM2S: 1.8e-5 / standardAirDensityKgM3 },
      gravityMS2: 9.81,
      windSpeed10mMS: opt.windSpeedMS,
      fetchM: 45000,
      durationHours: 24,
      depthM: opt.depthM,
    },
    opt.windDirRad,
    opt.seed ^ 0x29c,
    opt.swells,
    { tileSize: opt.hiRes ? 128 : 32, bandCount: 4, finestWavelengthM: 0.025 },
  );
  sea.fill(4.2);

  const pages = bakeWavePages(
    sea,
    0,
    opt.wavePageCenterN,
    opt.pageSpecs.map(([h, s]) => [h, opt.hiRes ? s : Math.min(48, s)] as const),
  );
  const baseSlopeVar = Math.max(0.002, sea.tailSlopeVar);
  const waterOrigin = worldToCam(0, 0, opt.waterUpM, opt.pitchRad);

  scene.skyDome = {
    dome,
    east,
    north,
    up,
    eyeHeightM: Math.max(0.1, opt.eyeHeightAboveWaterM),
    horizonFloorWm2Sr: [1.6, 5.2, 10.5],
    enableVeil: opt.enableVeil,
  };
  scene.wavePages = {
    pages,
    baseSlopeVar,
    foamStrength: opt.foamStrength,
    foamAlbedo: [0.94, 0.96, 0.98],
    foamSeed: opt.seed ^ 0x91e,
    meniscusHeightM: 0.0019,
  };

  const waveIdx = scene.addWave(fallbackWaveField(opt.seed, 0.9, opt.foamStrength > 0 ? 0.14 : 0));
  const waterMediumIdx = scene.addMedium({
    address: 'clear-water-medium',
    shape: { type: 'half-space', normal: up, offsetM: opt.waterUpM, waveIndex: waveIdx },
    refractiveIndex: waterBands.refractiveIndex,
    absorptionPerM: waterBands.absorptionPerM,
    scatteringPerM: waterBands.particulateScatteringPerM,
    molecularScatteringPerM: waterBands.molecularScatteringPerM,
    asymmetryG: 0.84,
    emissionWm3Sr: [0, 0, 0],
    ambientIrradianceWm2: [12, 36, 62],
    causticWaveIndex: opt.withCaustics ? waveIdx : undefined,
    causticPlaneOffsetM: opt.waterUpM,
  });

  scene.lightField = {
    field,
    east,
    north,
    up,
    surfaceOffsetM: opt.waterUpM,
    radianceScale: radScale * (opt.fieldScaleFactor ?? 1),
    mediumIndex: waterMediumIdx,
  };

  if (opt.withCaustics) {
    const nearHalf = opt.causticNearHalfM ?? 6.2;
    const net = buildCausticNets(
      sea,
      sunAir,
      nW,
      opt.floorDepthFn ?? (() => Math.max(1.5, opt.depthM)),
      0,
      opt.wavePageCenterN,
      nearHalf,
      nearHalf * 3.4,
      opt.maxFieldDepthM,
      {
        nearSize: opt.hiRes ? 224 : 64,
        farSize: opt.hiRes ? 128 : 48,
        volSize: opt.hiRes ? 64 : 32,
      },
    );
    scene.causticNet = {
      net,
      originM: waterOrigin,
      east,
      north,
      up,
      surfaceOffsetM: opt.waterUpM,
    };
  }

  scene.addSurface({
    address: 'clear-water-surface',
    shape: {
      type: 'quad',
      originM: waterOrigin,
      uAxis: east,
      vAxis: north,
      halfUM: 1800,
      halfVM: 1800,
      waveIndex: waveIdx,
    },
    optical: {
      refractiveIndex: waterBands.refractiveIndex,
      absorptionPerM: waterBands.absorptionPerM,
      scatteringPerM: [0, 0, 0],
      asymmetryG: 0,
      thicknessM: 0,
      roughness: 0.014,
      albedo: [0, 0, 0],
      metallic: [0, 0, 0],
      emissionWm2Sr: [0, 0, 0],
      doubleSided: true,
      dielectricBoundary: true,
      subsurfaceScaleM: 0,
    },
    interiorMediumIndex: waterMediumIdx,
  });

  return { waterMediumIdx, waveIdx, east, north, up };
}

function buildLagoonReefBrick(
  pitchRad: number,
  bedUpM: number,
  waterMediumIdx: number,
  seed: number,
  hiRes: boolean,
): SdfBrickRecord {
  const cellM = hiRes ? 0.14 : 0.36;
  const leastM: Vector3 = [-6.8, -1.65, 2.8];
  const dims: readonly [number, number, number] = hiRes ? [98, 34, 98] : [38, 14, 38];
  const smin = (a: number, b: number, k: number) => {
    const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
    return b + (a - b) * h - k * h * (1 - h);
  };
  const heads: readonly [number, number, number, number, number][] = [
    [-2.15, 4.7, 0.88, 1.15, 1.05],
    [-3.75, 6.8, 1.15, 1.48, 1.08],
    [-2.75, 9.5, 1.22, 1.45, 1.10],
    [-4.45, 12.6, 1.05, 1.62, 1.05],
    [3.15, 5.8, 1.08, 1.38, 1.08],
    [4.25, 8.6, 1.32, 1.60, 1.05],
    [3.25, 11.4, 1.12, 1.46, 1.08],
    [4.75, 14.0, 1.15, 1.56, 1.04],
    [-0.95, 13.8, 0.84, 1.18, 1.10],
    [1.65, 14.6, 0.90, 1.22, 1.10],
  ];
  return bakeSdfBrick(
    leastM,
    cellM,
    dims,
    pt => {
      const [e, n, u] = camToWorld(pt, pitchRad);
      const nBig = clearNoise3(e * 0.42, n * 0.42, u * 0.48, seed ^ 19);
      const nMid = clearNoise3(e * 1.15, n * 1.15, u * 1.25, seed ^ 43);
      const nKnob = clearNoise3(e * 2.4, n * 2.4, u * 2.5, seed ^ 87);
      let d = 1e6;
      for (const [he, hn, hu, hr, sy] of heads) {
        const s = Math.hypot((e - he) * 0.95, (n - hn) * 0.90, (u - (bedUpM + hu)) * sy) - hr;
        d = smin(d, s, 0.36);
      }
      const undercut = 0.24 * Math.exp(-(((u - (bedUpM + 0.34)) / 0.24) ** 2));
      const archHole = 0.72 - Math.hypot((e + 2.08) * 1.10, (n - 4.65) * 0.65, (u - (bedUpM + 0.44)) * 1.35);
      const caveHole = 0.62 - Math.hypot((e - 3.10) * 1.05, (n - 5.95) * 0.70, (u - (bedUpM + 0.48)) * 1.30);
      d = Math.max(d + undercut + 0.56 * nBig + 0.34 * nMid + 0.16 * nKnob, archHole, caveHole);
      d = Math.max(d, -(u - bedUpM + 0.24));
      return Math.max(d, boxMarginWall(pt, leastM, dims, cellM, true));
    },
    {
      settleBelowY: () => -(bedUpM + 0.18),
      neckM: 0.014,
      detailAmpM: 0.072,
      detailScaleM: 0.17,
      detailSeed: seed ^ 0x51a,
      primaryAlbedo: [0.23, 0.25, 0.21],
      secondaryAlbedo: [0.46, 0.40, 0.28],
      accentAlbedo: [0.18, 0.33, 0.20],
      roughness: 0.84,
      wetShare: 0.34,
      exteriorMediumIndex: waterMediumIdx,
    },
  );
}

function buildCoastalHeadlandBrick(
  pitchRad: number,
  waterUpM: number,
  eastShiftM: number,
  seed: number,
  hiRes: boolean,
): SdfBrickRecord {
  const cellM = hiRes ? 0.22 : 0.48;
  const leastM: Vector3 = [eastShiftM - 3.5, -5.8, 5.2];
  const dims: readonly [number, number, number] = hiRes ? [68, 34, 78] : [30, 16, 34];
  return bakeSdfBrick(
    leastM,
    cellM,
    dims,
    pt => {
      const [e, n, u] = camToWorld(pt, pitchRad);
      const n0 = clearNoise3(e * 0.18, n * 0.18, u * 0.24, seed ^ 31);
      const n1 = clearNoise3(e * 0.52, n * 0.52, u * 0.60, seed ^ 73);
      const dip = e * 0.30 + u * 0.95;
      const beds = 0.24 * Math.sin(dip * 2.5 + 2.0 * n0);
      const core = Math.hypot((e - (eastShiftM + 6.4)) * 0.54, (n - 15.2) * 0.38, (u - (waterUpM + 1.35)) * 0.86) - 4.15;
      const spur = Math.hypot((e - (eastShiftM + 2.4)) * 0.78, (n - 11.4) * 0.68, (u - (waterUpM + 0.35)) * 1.12) - 2.05;
      const d = Math.min(core, spur) + 0.76 * n0 + 0.26 * n1 + beds;
      return Math.max(d, waterUpM - 1.5 - u, boxMarginWall(pt, leastM, dims, cellM, true));
    },
    {
      detailAmpM: 0.085,
      detailScaleM: 0.38,
      detailSeed: seed ^ 0x82b,
      primaryAlbedo: [0.16, 0.17, 0.18],
      secondaryAlbedo: [0.22, 0.27, 0.14],
      accentAlbedo: [0.34, 0.31, 0.24],
      roughness: 0.86,
      wetShare: 0.22,
    },
  );
}

export function buildLakeShoreProof(
  view: Projection,
  bands: Bands,
  channels: Channels,
  mode: 'below' | 'above' | 'half',
  seed = 17,
): ClearScene {
  const scene = new ClearScene(view, bands, channels);
  scene.maxBounces = 4;
  const hiRes = view.width >= 200;

  if (mode === 'below') {
    const pitchRad = 0.045;
    const waterUpM = 1.85;
    const bedUpM = -2.15;
    const rig = attachAquaticRig(scene, bands, {
      pitchRad,
      waterUpM,
      eyeHeightAboveWaterM: 1.85,
      sunUpZ: unit([0.22, 0.48, 0.85]),
      visibilityKm: 36,
      enableVeil: false,
      matter: { chlorophyllMgM3: 0.065, cdomPerM: 0.008, siltGM3: 0.010, chalkPerM: 0.005 },
      windSpeedMS: 4.3,
      windDirRad: 0.55,
      depthM: 4.2,
      swells: [{ significantHeightM: 0.20, wavelengthM: 32, directionRad: 0.42, directionalSpreadRad: 0.38, spectralWidth: 0.22 }],
      wavePageCenterN: 8.5,
      pageSpecs: [[10, 144], [46, 96]],
      foamStrength: 0,
      withCaustics: true,
      causticNearHalfM: 6.0,
      floorDepthFn: (e, n) => clamp(waterUpM - bedUpM - 0.12 * Math.exp(-(((Math.abs(e) - 3.6) / 2.2) ** 2)) + 0.010 * n, 1.5, 6.2),
      floorAlbedoRgb: [0.76, 0.72, 0.60],
      maxFieldDepthM: 12,
      seed,
      hiRes,
    });

    scene.rippleTile = {
      tile: new PhasorRippleTile(seed ^ 0x35, hiRes ? 128 : 64, 16),
      wavelengthM: 0.38,
      amplitudeM: 0.036,
      dirU: 0.88,
      dirV: 0.47,
    };

    const sandOpt = substanceOptics('beach sand', bands, {
      roughness: 0.76,
      albedo: [0.84, 0.79, 0.67],
      film: { refractiveIndex: 1.333, extinctionK: 0, thicknessUm: 0, absorptionPerM: [0, 0, 0], poreWetness: 0.24 },
    });
    scene.addSurface({
      address: 'lagoon-shell-sand-bed',
      shape: {
        type: 'quad',
        originM: worldToCam(0, 0, bedUpM, pitchRad),
        uAxis: rig.east,
        vAxis: rig.north,
        halfUM: 95,
        halfVM: 95,
        relief: {
          slopeU: 0.004,
          slopeV: -0.008,
          amplitudeM: 0.18,
          scaleM: 5.5,
          secondaryAmpM: 0.012,
          secondaryScaleM: 0.48,
          ridgeSharpness: 0.16,
          seed: seed ^ 77,
          colourVariation: 0.12,
          wetBandM: 0,
          wetLevelM: 0,
          secondaryAlbedo: [0.68, 0.66, 0.56],
        },
      },
      optical: sandOpt,
      exteriorMediumIndex: rig.waterMediumIdx,
    });

    scene.addSdfBrick(buildLagoonReefBrick(pitchRad, bedUpM, rig.waterMediumIdx, seed, hiRes));
    return scene;
  }

  if (mode === 'half') {
    const pitchRad = 0.020;
    const waterUpM = -0.004;
    const bedUpM = -1.80;
    scene.waterlineRadiusM = 0.10;

    const rig = attachAquaticRig(scene, bands, {
      pitchRad,
      waterUpM,
      eyeHeightAboveWaterM: 0.25,
      sunUpZ: unit([-0.26, 0.52, 0.81]),
      visibilityKm: 32,
      enableVeil: true,
      matter: { chlorophyllMgM3: 0.075, cdomPerM: 0.009, siltGM3: 0.012, chalkPerM: 0.005 },
      windSpeedMS: 4.6,
      windDirRad: 0.45,
      depthM: 3.5,
      swells: [{ significantHeightM: 0.18, wavelengthM: 28, directionRad: 0.35, directionalSpreadRad: 0.4, spectralWidth: 0.22 }],
      wavePageCenterN: 10,
      pageSpecs: [[10, 144], [60, 112]],
      foamStrength: 0.16,
      withCaustics: true,
      causticNearHalfM: 5.8,
      floorDepthFn: (_, n) => clamp(1.80 + 0.012 * n, 1.2, 5.5),
      floorAlbedoRgb: [0.74, 0.70, 0.58],
      maxFieldDepthM: 10,
      seed: seed ^ 0x17,
      hiRes,
    });

    scene.rippleTile = {
      tile: new PhasorRippleTile(seed ^ 0x67, hiRes ? 128 : 64, 16),
      wavelengthM: 0.36,
      amplitudeM: 0.034,
      dirU: 0.90,
      dirV: 0.43,
    };

    const sandOpt = substanceOptics('beach sand', bands, {
      roughness: 0.74,
      albedo: [0.82, 0.77, 0.65],
      film: { refractiveIndex: 1.333, extinctionK: 0, thicknessUm: 0, absorptionPerM: [0, 0, 0], poreWetness: 0.26 },
    });
    scene.addSurface({
      address: 'half-lagoon-bed',
      shape: {
        type: 'quad',
        originM: worldToCam(0, 0, bedUpM, pitchRad),
        uAxis: rig.east,
        vAxis: rig.north,
        halfUM: 90,
        halfVM: 90,
        relief: {
          slopeU: 0.0,
          slopeV: -0.008,
          amplitudeM: 0.18,
          scaleM: 4.8,
          secondaryAmpM: 0.012,
          secondaryScaleM: 0.44,
          ridgeSharpness: 0.18,
          seed: seed ^ 89,
          colourVariation: 0.14,
          wetBandM: 0,
          wetLevelM: 0,
          secondaryAlbedo: [0.62, 0.60, 0.50],
        },
      },
      optical: sandOpt,
      exteriorMediumIndex: rig.waterMediumIdx,
    });

    scene.addSdfBrick(buildLagoonReefBrick(pitchRad, bedUpM, rig.waterMediumIdx, seed ^ 0x31, hiRes));
    scene.addSdfBrick(buildCoastalHeadlandBrick(pitchRad, waterUpM, 6.2, seed ^ 0x55, hiRes));
    return scene;
  }

  const pitchRad = 0.175;
  const waterUpM = -3.4;
  attachAquaticRig(scene, bands, {
    pitchRad,
    waterUpM,
    eyeHeightAboveWaterM: 3.4,
    sunUpZ: unit([-0.55, 0.72, 0.42]),
    visibilityKm: 28,
    enableVeil: true,
    matter: { chlorophyllMgM3: 0.18, cdomPerM: 0.022, siltGM3: 0.018, chalkPerM: 0.003 },
    windSpeedMS: 8.4,
    windDirRad: 0.58,
    depthM: 28,
    swells: [{ significantHeightM: 0.72, wavelengthM: 52, directionRad: 0.46, directionalSpreadRad: 0.34, spectralWidth: 0.24 }],
    wavePageCenterN: 24,
    pageSpecs: [[16, 160], [76, 144], [380, 112]],
    foamStrength: 0.20,
    withCaustics: false,
    floorAlbedoRgb: [0.10, 0.12, 0.14],
    maxFieldDepthM: 24,
    seed: seed ^ 0x2b,
    hiRes,
  });

  scene.addSdfBrick(buildCoastalHeadlandBrick(pitchRad, waterUpM, 6.5, seed ^ 0x79, hiRes));
  return scene;
}

export function buildGreenhouseFogProof(
  view: Projection,
  bands: Bands,
  channels: Channels,
  seed = 29,
): ClearScene {
  const scene = new ClearScene(view, bands, channels);
  scene.maxBounces = 4;
  const hiRes = view.width >= 200;

  const sunDusk = unit([-0.58, 0.81, 0.032]);
  const air = new AtmosphericAir(EARTH_AIR, sunDusk);
  const dome = bakePhysicalSkyDome(air, {
    width: hiRes ? 160 : 48,
    height: hiRes ? 56 : 20,
    visibilityKm: 16,
    radianceScale: 5.5,
  });
  scene.skyDome = {
    dome,
    east: [1, 0, 0],
    north: [0, 0, 1],
    up: [0, -1, 0],
    eyeHeightM: 1.8,
    horizonFloorWm2Sr: [0.06, 0.08, 0.13],
    enableVeil: false,
  };

  scene.light.addLamp({
    address: 'greenhouse-warm-lantern',
    positionM: [0.05, -0.52, 8.9],
    powerW: [2400, 1020, 240],
  });
  scene.light.addLamp({
    address: 'greenhouse-candle-lamp',
    positionM: [-1.05, 0.48, 8.55],
    powerW: [760, 310, 62],
  });

  scene.addMedium({
    address: 'twilight-layered-fog',
    shape: { type: 'box', leastM: [-18, -7, 0.8], mostM: [18, 2.3, 30] },
    refractiveIndex: 1.0,
    absorptionPerM: [0.0022, 0.0025, 0.0034],
    scatteringPerM: [0.020, 0.026, 0.036],
    molecularScatteringPerM: [0.002, 0.003, 0.005],
    asymmetryG: 0.74,
    emissionWm3Sr: [0, 0, 0],
    ambientIrradianceWm2: [0.22, 0.38, 0.72],
    density: {
      baseHeightM: -1.65,
      heightScaleM: 2.8,
      noiseScaleM: 2.4,
      noiseContrast: 0.55,
      seed: seed ^ 0x71,
    },
  });

  const groundOpt = substanceOptics('humus', bands, {
    roughness: 0.52,
    albedo: [0.09, 0.09, 0.08],
    film: { refractiveIndex: 1.333, extinctionK: 0, thicknessUm: 0, absorptionPerM: [0, 0, 0], poreWetness: 0.52 },
  });
  scene.addSurface({
    address: 'greenhouse-ground',
    shape: {
      type: 'quad',
      originM: [0, 1.8, 12],
      uAxis: [1, 0, 0],
      vAxis: [0, 0, 1],
      halfUM: 28,
      halfVM: 28,
      relief: {
        slopeU: 0,
        slopeV: 0,
        amplitudeM: 0.020,
        scaleM: 2.4,
        secondaryAmpM: 0.004,
        secondaryScaleM: 0.42,
        ridgeSharpness: 0.20,
        seed: seed ^ 33,
        colourVariation: 0.26,
        wetBandM: 0,
        wetLevelM: 0,
        secondaryAlbedo: [0.05, 0.07, 0.05],
      },
    },
    optical: groundOpt,
  });

  const glassOpt = substanceOptics('window glass', bands, {
    thicknessM: 0.005,
    absorptionPerM: [24, 7, 16],
    roughness: 0.020,
    doubleSided: true,
    dielectricBoundary: false,
    film: { refractiveIndex: 1.333, extinctionK: 0, thicknessUm: 0.24, absorptionPerM: [1, 1, 1], poreWetness: 0 },
  });
  const ironOpt = substanceOptics('iron', bands, {
    roughness: 0.40,
    albedo: [0.05, 0.06, 0.07],
    metallic: [0.64, 0.66, 0.68],
  });
  const woodOpt = substanceOptics('weathered wood', bands, {
    roughness: 0.74,
    albedo: [0.18, 0.12, 0.07],
  });
  const clayOpt = substanceOptics('fired clay', bands, {
    roughness: 0.76,
    albedo: [0.46, 0.21, 0.12],
  });
  const lanternGlobeOpt: ClearOpticalRecord = {
    refractiveIndex: 1.5,
    absorptionPerM: [4, 6, 12],
    scatteringPerM: [0, 0, 0],
    asymmetryG: 0,
    thicknessM: 0.003,
    roughness: 0.12,
    albedo: [0.96, 0.74, 0.40],
    metallic: [0, 0, 0],
    emissionWm2Sr: [140, 74, 22],
    doubleSided: false,
    dielectricBoundary: false,
    subsurfaceScaleM: 0,
  };
  const oakLeafOpt = substanceOptics('oak leaf', bands, {
    thicknessM: 0.00022,
    doubleSided: true,
    roughness: 0.28,
    asymmetryG: 0.68,
  });
  const fernLeafOpt = substanceOptics('fern leaf', bands, {
    thicknessM: 0.00018,
    doubleSided: true,
    roughness: 0.24,
    asymmetryG: 0.72,
  });
  const waxOpt = substanceOptics('hydrocarbon wax', bands, {
    thicknessM: 0.12,
    roughness: 0.24,
    subsurfaceScaleM: 0.055,
    asymmetryG: 0.58,
    absorptionPerM: [2.2, 13, 44],
    scatteringPerM: [36, 28, 18],
    albedo: [0.94, 0.75, 0.46],
  });

  const zFront = 6.8;
  const zBack = 12.2;
  const zMid = 0.5 * (zFront + zBack);
  const halfZ = 0.5 * (zBack - zFront);
  const halfX = 2.65;

  scene.addSurface({
    address: 'front-glass-pane',
    shape: { type: 'quad', originM: [0, -0.15, zFront], uAxis: [1, 0, 0], vAxis: [0, 1, 0], halfUM: halfX, halfVM: 1.65 },
    optical: glassOpt,
  });
  scene.addSurface({
    address: 'back-glass-pane',
    shape: { type: 'quad', originM: [0, -0.15, zBack], uAxis: [1, 0, 0], vAxis: [0, 1, 0], halfUM: halfX, halfVM: 1.65 },
    optical: glassOpt,
  });
  scene.addSurface({
    address: 'left-glass-pane',
    shape: { type: 'quad', originM: [-halfX, -0.15, zMid], uAxis: [0, 0, 1], vAxis: [0, 1, 0], halfUM: halfZ, halfVM: 1.65 },
    optical: glassOpt,
  });
  scene.addSurface({
    address: 'right-glass-pane',
    shape: { type: 'quad', originM: [halfX, -0.15, zMid], uAxis: [0, 0, 1], vAxis: [0, 1, 0], halfUM: halfZ, halfVM: 1.65 },
    optical: glassOpt,
  });

  const roofSlopeU = unit([0.82, 0.57, 0]);
  const roofSlopeL = unit([0.82, -0.57, 0]);
  scene.addSurface({
    address: 'roof-glass-right',
    shape: { type: 'quad', originM: [halfX * 0.5, -2.55, zMid], uAxis: roofSlopeU, vAxis: [0, 0, 1], halfUM: 1.66, halfVM: halfZ },
    optical: glassOpt,
  });
  scene.addSurface({
    address: 'roof-glass-left',
    shape: { type: 'quad', originM: [-halfX * 0.5, -2.55, zMid], uAxis: roofSlopeL, vAxis: [0, 0, 1], halfUM: 1.66, halfVM: halfZ },
    optical: glassOpt,
  });

  for (const x of [-halfX, -halfX * 0.5, 0, halfX * 0.5, halfX]) {
    addBoxFrame(scene, `front-mullion-${x}`, [x, -0.05, zFront - 0.02], [0.038, 1.85, 0.044], ironOpt);
    addBoxFrame(scene, `back-mullion-${x}`, [x, -0.05, zBack + 0.02], [0.038, 1.85, 0.044], ironOpt);
  }
  addBoxFrame(scene, 'front-base-wall', [0, 1.60, zFront - 0.02], [halfX + 0.06, 0.22, 0.10], woodOpt);
  addBoxFrame(scene, 'front-transom', [0, -0.25, zFront - 0.02], [halfX + 0.06, 0.036, 0.044], ironOpt);
  addBoxFrame(scene, 'front-eave', [0, -1.82, zFront - 0.02], [halfX + 0.08, 0.052, 0.060], ironOpt);
  addBoxFrame(scene, 'roof-ridge', [0, -3.26, zMid], [0.052, 0.060, halfZ + 0.06], ironOpt);

  addBoxFrame(scene, 'interior-bench', [0, 1.08, zMid - 0.2], [2.15, 0.065, 1.05], woodOpt);
  scene.addSurface({
    address: 'lantern-globe',
    shape: { type: 'sphere', centreM: [0.05, -0.52, 8.9], radiusM: 0.14 },
    optical: lanternGlobeOpt,
  });
  scene.addSurface({
    address: 'wax-pillar-candle',
    shape: { type: 'cylinder', baseM: [-1.05, 1.01, 8.55], axis: [0, -1, 0], heightM: 0.42, radiusM: 0.11, topRadiusM: 0.10 },
    optical: waxOpt,
  });
  scene.addSurface({
    address: 'wax-specimen-orb',
    shape: { type: 'sphere', centreM: [1.08, 0.76, 8.75], radiusM: 0.23 },
    optical: waxOpt,
  });

  const pots: readonly [number, number][] = [[-1.65, 8.85], [-0.30, 9.35], [0.50, 8.95], [1.65, 9.45]];
  pots.forEach(([px, pz], pi) => {
    scene.addSurface({
      address: `pot-${pi}`,
      shape: { type: 'cylinder', baseM: [px, 1.01, pz], axis: [0, -1, 0], heightM: 0.32, radiusM: 0.14, topRadiusM: 0.20 },
      optical: clayOpt,
    });
    addArchingFernSpray(scene, `gh-spray-${pi}`, [px, 0.66, pz], 5, 0.24, 0.42, seed + pi * 53, oakLeafOpt, fernLeafOpt, 5);
  });
  return scene;
}

function buildWoodCanopyBrick(seed: number, hiRes: boolean): SdfBrickRecord {
  const cellM = hiRes ? 0.22 : 0.48;
  const leastM: Vector3 = [-8.4, -6.8, 2.8];
  const dims: readonly [number, number, number] = hiRes ? [78, 30, 96] : [34, 14, 42];
  const crowns: readonly [number, number, number, number][] = [
    [-3.7, -2.5, 5.8, 2.2], [3.9, -2.6, 6.2, 2.3],
    [-2.7, -3.1, 10.2, 2.1], [2.8, -3.0, 10.8, 2.1],
    [-5.0, -2.7, 12.2, 2.4], [5.1, -2.8, 12.8, 2.4],
    [-2.4, -3.2, 15.6, 2.0], [2.6, -3.2, 16.4, 2.0],
    [-3.8, -3.1, 19.2, 2.3], [4.0, -3.1, 20.0, 2.3],
    [0.0, -4.4, 9.2, 1.75], [0.3, -4.2, 15.2, 1.70], [-0.4, -4.1, 21.0, 1.85],
  ];
  return bakeSdfBrick(
    leastM,
    cellM,
    dims,
    pt => {
      const [x, y, z] = pt;
      let d = 1e6;
      for (const [cx, cy, cz, r] of crowns) {
        const s = Math.hypot((x - cx) * 0.88, (y - cy) * 1.28, (z - cz) * 0.88) - r;
        if (s < d) d = s;
      }
      const billow = clearNoise3(x * 0.55, y * 0.62, z * 0.55, seed ^ 17);
      const spray = clearNoise3(x * 1.65, y * 1.75, z * 1.65, seed ^ 53);
      const gap = 0.58 * Math.exp(-((x / 1.65) ** 2)) * (0.5 + 0.5 * clearNoise2(z * 0.28, x * 0.45, seed ^ 89));
      return Math.max(d + 0.68 * billow + 0.34 * spray + gap, boxMarginWall(pt, leastM, dims, cellM, false));
    },
    {
      detailAmpM: 0.19,
      detailScaleM: 0.32,
      detailSeed: seed ^ 0x412,
      primaryAlbedo: [0.055, 0.10, 0.032],
      secondaryAlbedo: [0.12, 0.18, 0.045],
      accentAlbedo: [0.24, 0.18, 0.055],
      roughness: 0.68,
      wetShare: 0.04,
      twoSidedBackTrans: [0.14, 0.23, 0.045],
    },
  );
}

export function buildWoodAgainstSunProof(
  view: Projection,
  bands: Bands,
  channels: Channels,
  seed = 43,
): ClearScene {
  const scene = new ClearScene(view, bands, channels);
  scene.maxBounces = 3;
  const hiRes = view.width >= 200;

  const sunLow = unit([0.0, 0.996, 0.088]);
  const air = new AtmosphericAir(EARTH_AIR, sunLow);
  const dome = bakePhysicalSkyDome(air, {
    width: hiRes ? 160 : 48,
    height: hiRes ? 56 : 20,
    visibilityKm: 22,
    radianceScale: 92,
  });
  scene.skyDome = {
    dome,
    east: [1, 0, 0],
    north: [0, 0, 1],
    up: [0, -1, 0],
    eyeHeightM: 1.9,
    horizonFloorWm2Sr: [1.8, 1.5, 1.0],
    enableVeil: false,
  };

  scene.addMedium({
    address: 'woodland-morning-mist',
    shape: { type: 'box', leastM: [-32, -14, 0.8], mostM: [32, 3.0, 44] },
    refractiveIndex: 1.0,
    absorptionPerM: [0.0020, 0.0024, 0.0034],
    scatteringPerM: [0.032, 0.028, 0.023],
    molecularScatteringPerM: [0.001, 0.002, 0.003],
    asymmetryG: 0.80,
    emissionWm3Sr: [0, 0, 0],
    ambientIrradianceWm2: [6.5, 6.2, 5.4],
    density: {
      baseHeightM: -2.0,
      heightScaleM: 5.0,
      noiseScaleM: 3.4,
      noiseContrast: 0.36,
      seed: seed ^ 0x201,
    },
  });

  const mossFloorOpt = substanceOptics('moss', bands, {
    roughness: 0.90,
    albedo: [0.10, 0.14, 0.055],
    film: { refractiveIndex: 1.333, extinctionK: 0, thicknessUm: 0, absorptionPerM: [0, 0, 0], poreWetness: 0.05 },
  });
  scene.addSurface({
    address: 'woodland-floor',
    shape: {
      type: 'quad',
      originM: [0, 2.1, 20],
      uAxis: [1, 0, 0],
      vAxis: [0, 0, 1],
      halfUM: 48,
      halfVM: 48,
      relief: {
        slopeU: 0,
        slopeV: 0.008,
        amplitudeM: 0.16,
        scaleM: 4.4,
        secondaryAmpM: 0.020,
        secondaryScaleM: 0.62,
        ridgeSharpness: 0.20,
        seed: seed ^ 51,
        colourVariation: 0.36,
        wetBandM: 0,
        wetLevelM: 0,
        secondaryAlbedo: [0.20, 0.14, 0.075],
      },
    },
    optical: mossFloorOpt,
  });

  const barkOpt = substanceOptics('oak bark', bands, {
    roughness: 0.92,
    albedo: [0.14, 0.095, 0.06],
  });
  const oakLeafOpt = substanceOptics('oak leaf', bands, {
    thicknessM: 0.00022,
    doubleSided: true,
    roughness: 0.32,
    asymmetryG: 0.70,
  });
  const fernLeafOpt = substanceOptics('fern leaf', bands, {
    thicknessM: 0.00018,
    doubleSided: true,
    roughness: 0.28,
    asymmetryG: 0.74,
  });

  const trunks: readonly [number, number, number, number][] = [
    [-3.35, 5.4, 0.56, 0.34], [3.50, 5.9, 0.58, 0.36],
    [-2.55, 9.6, 0.45, 0.28], [2.75, 10.3, 0.47, 0.29],
    [-5.05, 11.4, 0.54, 0.33], [5.25, 12.2, 0.52, 0.32],
    [-2.25, 15.0, 0.42, 0.26], [2.45, 15.8, 0.43, 0.27],
    [-4.35, 17.6, 0.49, 0.30], [4.55, 18.4, 0.48, 0.29],
    [-2.65, 21.8, 0.43, 0.26], [2.85, 22.8, 0.44, 0.27],
    [-2.40, 27.5, 0.40, 0.25], [2.70, 28.5, 0.42, 0.26],
  ];
  trunks.forEach(([tx, tz, baseR, topR], i) => {
    const leanX = (randUnit(seed, i, 3, 7) - 0.5) * 0.045;
    const barkCrag: SurfaceCragRecord = {
      amplitudeM: 0.028,
      scaleM: 0.16,
      seed: (seed + i * 37) ^ 0x51a,
      colourVariation: 0.38,
      secondaryAlbedo: [0.08, 0.07, 0.05],
    };
    scene.addSurface({
      address: `wood-trunk-${i}`,
      shape: {
        type: 'cylinder',
        baseM: [tx, 2.25, tz],
        axis: unit([leanX, -1, 0]),
        heightM: 11.5,
        radiusM: baseR,
        topRadiusM: topR,
        crag: barkCrag,
      },
      optical: barkOpt,
    });
    scene.addSurface({
      address: `wood-root-${i}`,
      shape: {
        type: 'cylinder',
        baseM: [tx, 2.32, tz],
        axis: [0, -1, 0],
        heightM: 1.35,
        radiusM: baseR * 1.52,
        topRadiusM: baseR * 0.92,
        crag: barkCrag,
      },
      optical: barkOpt,
    });
    if (i < 10) {
      const boughSign = tx < 0 ? 1 : -1;
      scene.addSurface({
        address: `wood-bough-${i}`,
        shape: {
          type: 'cylinder',
          baseM: [tx, -1.35 - 0.35 * (i % 3), tz],
          axis: unit([boughSign * 0.78, -0.58, (randUnit(seed, i, 9, 13) - 0.5) * 0.3]),
          heightM: 3.4,
          radiusM: topR * 0.46,
          topRadiusM: topR * 0.14,
        },
        optical: barkOpt,
      });
    }
  });

  scene.addSdfBrick(buildWoodCanopyBrick(seed, hiRes));

  addArchingFernSpray(scene, 'wood-near-left', [-2.25, -1.15, 4.45], 5, 0.28, 0.48, seed ^ 101, oakLeafOpt, fernLeafOpt, 5);
  addArchingFernSpray(scene, 'wood-near-right', [2.35, -1.20, 4.75], 5, 0.28, 0.48, seed ^ 202, oakLeafOpt, fernLeafOpt, 5);
  return scene;
}

export function buildVisorBeforeStarProof(
  view: Projection,
  bands: Bands,
  channels: Channels,
  seed = 71,
): ClearScene {
  const scene = new ClearScene(view, bands, channels);
  scene.maxBounces = 4;

  const starDir = unit([0.19, -0.095, 0.977]);
  const starDistM = 120;
  const starPos: Vector3 = scale(starDir, starDistM);

  const companionDir = unit([-0.16, 0.08, 0.984]);
  const companionPos: Vector3 = scale(companionDir, 150);

  scene.light.add({
    kind: 'far',
    address: 'deep-space-floor',
    radianceWm2Sr: [0.0012, 0.0018, 0.0038],
  });

  scene.light.add({
    kind: 'point',
    address: 'primary-star',
    centreM: starPos,
    radiusM: 1.55,
    irradianceWm2: [520, 560, 660],
  });
  scene.light.add({
    kind: 'point',
    address: 'companion-star',
    centreM: companionPos,
    radiusM: 0.90,
    irradianceWm2: [75, 98, 142],
  });

  scene.light.addLamp({
    address: 'primary-star-lamp',
    direction: unit([0.62, -0.34, 0.71]),
    irradianceWm2: [9.5, 9.8, 10.6],
  });
  scene.light.addLamp({
    address: 'off-axis-sunlit-world',
    direction: unit([-0.72, -0.32, -0.62]),
    irradianceWm2: [6.2, 8.0, 11.5],
  });

  scene.addMedium({
    address: 'star-inner-corona',
    shape: { type: 'sphere', centreM: starPos, radiusM: 11.5 },
    refractiveIndex: 1.0,
    absorptionPerM: [0, 0, 0],
    scatteringPerM: [0, 0, 0],
    molecularScatteringPerM: [0, 0, 0],
    asymmetryG: 0,
    emissionWm3Sr: [8.0, 9.2, 11.8],
    ambientIrradianceWm2: [0, 0, 0],
    density: { baseHeightM: 0, heightScaleM: 4.8, noiseScaleM: 1, noiseContrast: 0, seed: seed ^ 19 },
  });
  scene.addMedium({
    address: 'star-outer-corona',
    shape: { type: 'sphere', centreM: starPos, radiusM: 32.0 },
    refractiveIndex: 1.0,
    absorptionPerM: [0, 0, 0],
    scatteringPerM: [0, 0, 0],
    molecularScatteringPerM: [0, 0, 0],
    asymmetryG: 0,
    emissionWm3Sr: [0.24, 0.38, 0.78],
    ambientIrradianceWm2: [0, 0, 0],
    density: { baseHeightM: 0, heightScaleM: 5.5, noiseScaleM: 1, noiseContrast: 0, seed: seed ^ 47 },
  });

  const starPalettes: readonly Vec3[] = [
    [12, 14, 22], [18, 17, 15], [22, 15, 9], [10, 15, 24],
  ];
  for (let i = 0; i < 64; i++) {
    const sx = (randUnit(seed, i, 5, 13) * 2 - 1) * 1.15;
    const sy = (randUnit(seed, i, 17, 29) * 2 - 1) * 0.72;
    const dir = unit([sx, sy, 1]);
    const pal = starPalettes[i % starPalettes.length]!;
    const bright = 0.28 + 2.2 * Math.pow(randUnit(seed, i, 31, 43), 2.5);
    scene.light.add({
      kind: 'point',
      address: `field-star-${i}`,
      centreM: scale(dir, 300),
      radiusM: 0.34 + 0.30 * randUnit(seed, i, 47, 59),
      irradianceWm2: [pal[0]! * bright, pal[1]! * bright, pal[2]! * bright],
    });
  }

  const ringedWorldCentre: Vector3 = [2.65, 0.95, 18.0];
  const giantOpt: ClearOpticalRecord = {
    refractiveIndex: 1.42,
    absorptionPerM: [0, 0, 0],
    scatteringPerM: [0, 0, 0],
    asymmetryG: 0,
    thicknessM: 1,
    roughness: 0.76,
    albedo: [0.76, 0.68, 0.54],
    metallic: [0, 0, 0],
    emissionWm2Sr: [0, 0, 0],
    doubleSided: false,
    dielectricBoundary: false,
    subsurfaceScaleM: 0,
  };
  scene.addSurface({
    address: 'background-ringed-giant',
    shape: { type: 'sphere', centreM: ringedWorldCentre, radiusM: 1.50 },
    optical: giantOpt,
  });

  const iceRingOpt: ClearOpticalRecord = {
    refractiveIndex: 1.31,
    absorptionPerM: [1.4, 1.5, 1.8],
    scatteringPerM: [32, 30, 26],
    asymmetryG: 0.62,
    thicknessM: 0.015,
    roughness: 0.45,
    albedo: [0.80, 0.76, 0.68],
    metallic: [0, 0, 0],
    emissionWm2Sr: [0, 0, 0],
    doubleSided: true,
    dielectricBoundary: false,
    subsurfaceScaleM: 0,
    diffuseTransmission: [0.56, 0.53, 0.47],
  };
  scene.addSurface({
    address: 'background-icy-ring-plane',
    shape: {
      type: 'quad',
      originM: ringedWorldCentre,
      uAxis: unit([0.92, -0.32, 0.22]),
      vAxis: unit([0.24, 0.14, -0.96]),
      halfUM: 4.35,
      halfVM: 4.35,
      mask: { mode: 'ring', lobeCount: 0.44, lobeDepth: 0.64, veinStrength: 0.85, edgeSoftness: 0.025 },
    },
    optical: iceRingOpt,
  });

  const visorOpt = substanceOptics('window glass', bands, {
    refractiveIndex: 1.58,
    absorptionPerM: [8, 25, 84],
    roughness: 0.010,
    thicknessM: 0.024,
    doubleSided: true,
    dielectricBoundary: false,
    film: {
      refractiveIndex: 1.88,
      extinctionK: 0.34,
      thicknessUm: 0.23,
      absorptionPerM: [9, 24, 64],
      poreWetness: 0,
    },
  });

  const visorCentre: Vector3 = [-0.46, 0.05, 1.58];
  const visorRadius = 0.84;
  const capAxis = unit([0.28, -0.04, -0.959]);
  const capMinCos = 0.56;
  scene.addSurface({
    address: 'coated-curved-visor',
    shape: {
      type: 'sphere',
      centreM: visorCentre,
      radiusM: visorRadius,
      capAxis,
      capMinCos,
      shellThicknessM: 0.024,
    },
    optical: visorOpt,
  });

  const bezelMetalOpt = substanceOptics('steel', bands, {
    roughness: 0.22,
    albedo: [0.20, 0.21, 0.24],
    metallic: [0.82, 0.84, 0.88],
  });
  scene.addSurface({
    address: 'visor-continuous-bezel',
    shape: {
      type: 'sphere',
      centreM: visorCentre,
      radiusM: visorRadius + 0.005,
      capAxis,
      capMinCos: capMinCos - 0.046,
      capMaxCos: capMinCos + 0.002,
    },
    optical: bezelMetalOpt,
  });

  const planetOpt: ClearOpticalRecord = {
    refractiveIndex: 1.38,
    absorptionPerM: [0, 0, 0],
    scatteringPerM: [0, 0, 0],
    asymmetryG: 0,
    thicknessM: 1,
    roughness: 0.65,
    albedo: [0.16, 0.38, 0.72],
    metallic: [0, 0, 0],
    emissionWm2Sr: [0, 0, 0],
    doubleSided: false,
    dielectricBoundary: false,
    subsurfaceScaleM: 0,
  };
  scene.addSurface({
    address: 'reflected-blue-planet',
    shape: {
      type: 'sphere',
      centreM: [-1.15, -0.52, -2.5],
      radiusM: 1.15,
    },
    optical: planetOpt,
  });

  return scene;
}

export function buildGlacierIceProof(
  view: Projection,
  bands: Bands,
  channels: Channels,
  seed = 83,
): ClearScene {
  const scene = new ClearScene(view, bands, channels);
  scene.maxBounces = 4;
  const hiRes = view.width >= 200;

  const pitchRad = 0.075;
  const waterUpM = -1.45;
  const bedUpM = -4.2;

  const rig = attachAquaticRig(scene, bands, {
    pitchRad,
    waterUpM,
    eyeHeightAboveWaterM: 1.45,
    sunUpZ: unit([0.46, 0.56, 0.69]),
    visibilityKm: 55,
    enableVeil: true,
    matter: { chlorophyllMgM3: 0.02, cdomPerM: 0.004, siltGM3: 0.04, chalkPerM: 0.010 },
    windSpeedMS: 2.2,
    windDirRad: 0.3,
    depthM: 2.8,
    swells: [],
    wavePageCenterN: 10,
    pageSpecs: [[12, 112], [40, 64]],
    foamStrength: 0,
    withCaustics: true,
    causticNearHalfM: 6.0,
    fieldScaleFactor: 0.32,
    floorDepthFn: () => 2.8,
    floorAlbedoRgb: [0.06, 0.20, 0.36],
    maxFieldDepthM: 10,
    seed,
    hiRes,
  });

  const cellM = hiRes ? 0.16 : 0.38;
  const leastM: Vector3 = [-7.2, -5.0, 2.8];
  const dims: readonly [number, number, number] = hiRes ? [92, 52, 88] : [38, 22, 36];
  const crevasseBrick = bakeSdfBrick(
    leastM,
    cellM,
    dims,
    pt => {
      const [e, n, u] = camToWorld(pt, pitchRad);
      const n0 = clearNoise3(e * 0.28, n * 0.26, u * 0.34, seed ^ 19);
      const n1 = clearNoise3(e * 0.82, n * 0.78, u * 0.92, seed ^ 57);
      const flute = 0.20 * Math.sin(u * 3.2 + 1.8 * n0) + 0.12 * Math.sin(n * 2.1 + 1.5 * n1);
      const channelWidth = 1.65 + 0.65 * Math.sin(n * 0.26) + 0.22 * Math.max(0, u - waterUpM);
      const wallDist = channelWidth - Math.abs(e - 0.35 * Math.sin(n * 0.22));
      const bridge = Math.hypot((e + 0.2) * 0.42, (n - 11.2) * 0.55, (u - 1.65) * 1.15) - 1.38;
      const farBack = 16.2 - n;
      const walls = Math.min(wallDist, farBack);
      const d = Math.min(walls, bridge) + 0.48 * n0 + 0.16 * n1 + flute;
      return Math.max(d, u - 3.6 - 0.35 * n0, boxMarginWall(pt, leastM, dims, cellM, true));
    },
    {
      detailAmpM: 0.055,
      detailScaleM: 0.34,
      detailSeed: seed ^ 0x62a,
      primaryAlbedo: [0.12, 0.46, 0.86],
      secondaryAlbedo: [0.90, 0.94, 0.98],
      accentAlbedo: [0.03, 0.18, 0.46],
      roughness: 0.24,
      wetShare: 0.16,
      subsurfaceScaleM: 0.90,
      absorptionPerM: [0.68, 0.075, 0.018],
      scatteringPerM: [2.4, 2.7, 3.0],
    },
  );
  scene.addSdfBrick(crevasseBrick);

  const iceFloorOpt = substanceOptics('clear ice', bands, {
    roughness: 0.32,
    albedo: [0.12, 0.38, 0.68],
    subsurfaceScaleM: 0.55,
    absorptionPerM: [0.68, 0.075, 0.018],
    scatteringPerM: [2.4, 2.7, 3.0],
  });
  scene.addSurface({
    address: 'glacial-pool-ice-floor',
    shape: {
      type: 'quad',
      originM: worldToCam(0, 0, bedUpM, pitchRad),
      uAxis: rig.east,
      vAxis: rig.north,
      halfUM: 35,
      halfVM: 35,
      relief: {
        slopeU: 0.01,
        slopeV: 0.02,
        amplitudeM: 0.25,
        scaleM: 2.8,
        secondaryAmpM: 0.04,
        secondaryScaleM: 0.55,
        ridgeSharpness: 0.45,
        seed: seed ^ 91,
        colourVariation: 0.22,
        wetBandM: 0,
        wetLevelM: 0,
        secondaryAlbedo: [0.24, 0.52, 0.78],
      },
    },
    optical: iceFloorOpt,
    exteriorMediumIndex: rig.waterMediumIdx,
  });

  return scene;
}

export interface ClearProofRecord {
  readonly gain: number;
  readonly build: (view: Projection, bands: Bands, channels: Channels, seed: number) => ClearScene;
}

export const CLEAR_PROOFS: Readonly<Record<ClearProofName, ClearProofRecord>> = {
  'lake-below': { gain: clamp(1.15, 0.2, 4), build: (v, b, c, s) => buildLakeShoreProof(v, b, c, 'below', s) },
  'lake-above': { gain: clamp(1.05, 0.2, 4), build: (v, b, c, s) => buildLakeShoreProof(v, b, c, 'above', s) },
  'lake-half': { gain: clamp(1.05, 0.2, 4), build: (v, b, c, s) => buildLakeShoreProof(v, b, c, 'half', s) },
  'greenhouse-fog': { gain: clamp(1.25, 0.2, 4), build: buildGreenhouseFogProof },
  'wood-sun': { gain: clamp(1.10, 0.2, 4), build: buildWoodAgainstSunProof },
  'visor-star': { gain: clamp(1.30, 0.2, 4), build: buildVisorBeforeStarProof },
  'glacier-ice': { gain: clamp(1.10, 0.2, 4), build: buildGlacierIceProof },
};

export function buildClearProof(
  name: ClearProofName,
  view: Projection,
  bands: Bands,
  channels: Channels,
  seed = 17,
): ClearScene {
  return CLEAR_PROOFS[name].build(view, bands, channels, seed);
}

export function proofExposureGain(name: ClearProofName): number {
  return CLEAR_PROOFS[name].gain;
}

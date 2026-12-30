import { clamp } from '../../../../../src/makers/land/terrain/noise';
import type { Land } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { lawOf } from '../../../../../src/makers/land/planet-sites/made/index';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import type { LocalSample } from './bounds';
import { substanceRgb, type GroundCamera, type GroundWorldRecord, type Rgb } from './records';
import { prFbm, prGradNoise, prRidge, prSmooth } from './strata';
import {
  buildWallSheet,
  nearWallSheet,
  packGroundSceneData,
  wallTalusHeightM,
  type BuiltWallSheet,
  type WallSheetSpec,
} from './scene-data';

const unit3 = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross3 = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const smax = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};

export function cameraFromPose(
  eyeM: Vec3,
  forward: Vec3,
  upHint: Vec3,
  widthPx: number,
  heightPx: number,
  lensMm = 28,
): GroundCamera {
  const fwd = unit3(forward);
  const right = unit3(cross3(fwd, upHint));
  const down = unit3(cross3(fwd, right));
  const focalPx = widthPx * (lensMm / 36);
  return { eyeM, right, down, forward: fwd, focalPx, widthPx, heightPx, nearM: 0.05 };
}

// source: photo-real/src/valley.rs (Valley::new), glacial valley in layered limestone, late spring
const VALLEY_WALL_SPECS: readonly WallSheetSpec[] = [
  { foot: [[330, -900], [400, 100], [480, 900], [690, 1800], [930, 2900], [1010, 3900], [1500, 4500], [2600, 4700]], seed: 11, topM: 560, dip: 0.13, apron: 1.35, baseM: 0, snowBias: -0.45, spur: 1.5, lean: 0.06 },
  { foot: [[-2600, 4700], [-1500, 4350], [-1000, 3500], [-820, 2300], [-760, 1300], [-640, 400], [-600, -900]], seed: 23, topM: 430, dip: -0.09, apron: 1.0, baseM: 0, snowBias: -0.05, spur: 1.4, lean: 0.04 },
  { foot: [[3400, 5000], [2200, 5750], [900, 6200], [0, 6350], [-900, 6050], [-1800, 5500], [-2700, 4900]], seed: 37, topM: 1000, dip: 0.10, apron: 1.7, baseM: 90, snowBias: -0.45, spur: 3.0, lean: 0.22 },
  { foot: [[5200, 8800], [2600, 9900], [-500, 10600], [-4200, 9900], [-6500, 9000]], seed: 41, topM: 1700, dip: -0.12, apron: 1.3, baseM: 200, snowBias: -0.10, spur: 3.0, lean: 0.35 },
];

function valleyFloorM(x: number, y: number, seed: number): number {
  return 0.022 * Math.max(y, -200)
    + 38 * prSmooth(1200, 4200, y)
    + 24 * Math.exp(-(((x + 10) / 150) ** 2) - (((y + 8) / 75) ** 2))
    + prSmooth(150, 700, y) * 19 * prGradNoise(x / 420, y / 520, 3.5, seed + 7);
}

function sampleValleyWithWalls(walls: readonly BuiltWallSheet[], x: number, y: number, texelM = 0.25): LocalSample {
  const s = 5;
  const r = Math.hypot(x, y);
  const a = prSmooth(15, 90, r);
  const baseFloor = valleyFloorM(x, y, s);
  let zSoft = baseFloor
    + a * (8 * prGradNoise(x / 95, y / 120, 0.5, s + 1) + 7 * prRidge(x / 210 + 0.3, y / 260, 0.5, 0.4, 2, s + 6) - 3)
    + (0.4 + 0.6 * a) * 1.5 * prGradNoise(x / 27, y / 31, 0.5, s + 2);

  let talBest = -1e9;
  let rill = 0;
  for (const w of walls) {
    const [q, d] = nearWallSheet(w, x, y);
    if (d > 900) continue;
    const endFade = prSmooth(0, 90, q) * prSmooth(0, 90, w.lenM - q);
    if (endFade <= 0.001) continue;
    const talLocal = (wallTalusHeightM(w, x, y, Math.max(d, -130)) - 1.5 * Math.max(-130 - d, 0)) * endFade;
    const hRaw = baseFloor + talLocal;
    const h = hRaw + 0.9 * prGradNoise(q / 8, d / 110, 0.5, s + 4) * prSmooth(-10, 25, hRaw - zSoft) * endFade;
    if (h > talBest) {
      talBest = h;
      rill = prGradNoise(q / 5, d / 80, 0.5, s + 5);
    }
  }
  const tal = prSmooth(-6, 14, talBest - zSoft);
  const z0 = smax(zSoft, talBest, 22);

  const fp = Math.max(texelM * 0.5, 0.04);
  const uRun = x + 26 * prGradNoise(x / 70, y / 90, 0.5, s + 31) + 6 * prGradNoise(x / 17, y / 21, 0.5, s + 32);
  const aRun = Math.abs(prGradNoise(uRun / 62, y / 330, 0.5, s + 33)) * 62;
  const run = prSmooth(3.2, 0.5, aRun) * prSmooth(-0.35, 0.05, prGradNoise(x / 210, y / 260, 0.5, s + 34)) * (1 - tal);
  const gDetail = 0.42 * prFbm(x / 6, y / 6, 0.5 / 6, 0.52, fp / 6, s + 10) - 0.45 * run;
  const lump = 0.05 * prFbm(x / 0.5, y / 0.5, 0.5 / 0.5, 0.62, fp / 0.5, s + 11);
  let z = z0 + gDetail + lump;

  let turf = prSmooth(
    0.13,
    0.27,
    0.75 * prGradNoise(x / 19, y / 19, 0.5 / 19, s + 15)
      + 0.4 * prFbm(x / 4, y / 4, 0.5 / 4, 0.72, fp / 4, s + 16)
      + 0.05
      - 1.5 * run
      - tal * (0.10 + 0.6 * prSmooth(10, 70, z0 - baseFloor) + 0.6 * rill),
  );

  const lee = -0.55 * prGradNoise(x / 95, y / 120, 0.5, s + 1) - 0.75 * prGradNoise(x / 27, y / 31, 0.5, s + 2);
  const deep = (
    lee
    + 0.55 * prFbm(x / 38, y / 44, 0.5, 0.55, 0.02, s + 20)
    + 1.1 * prGradNoise(x / 170, y / 210, 0.5, s + 19)
    + 0.5 * tal * prSmooth(26, 6, z0 - baseFloor)
    - 0.42
    - 1.1 * tal * prSmooth(0, 40, z0 - baseFloor)
  ) * 1.6;

  let snow = 0;
  let wet = run * 0.65;
  let rubble = clamp(0.22 + 0.45 * tal - 0.12 * turf + 0.35 * tal * rill, 0, 1);

  if (deep > -0.6) {
    const zs = z0 + 0.48 * Math.tanh(deep * 7) + deep * 0.40 + 0.05 * prGradNoise(x * 0.4, y * 0.4, 0.2, s + 25);
    const over = zs - z;
    wet = Math.max(wet, prSmooth(-0.75, -0.05, over) * 0.85);
    if (over > 0) {
      z = zs;
      snow = prSmooth(0, 0.03, over);
      turf = 0;
      rubble *= 0.30 * prSmooth(0.12, 0.55, prGradNoise(x / 7, y / 12, 0.5, s + 38) + 0.35 * prGradNoise(x * 0.45, y * 0.45, 0.225, s + 39));
    }
  }
  return { heightM: z, scree: tal, turf, snow, wet, rock: 0, runoff: run, waterDepthM: 0, rubble };
}

export function valleyWorld(): {
  world: GroundWorldRecord;
  sample: (x: number, y: number, texelM?: number) => LocalSample;
  walls: readonly BuiltWallSheet[];
  buildSceneData: () => Float32Array<ArrayBuffer>;
} {
  // source: photo-real/src/valley.rs, tint.rs & air.rs (EL=31 deg, AZ=218 deg, alt=1900 m, haze=1.8e-5, hm=1300 m)
  const el = 31 * Math.PI / 180;
  const az = 218 * Math.PI / 180;
  const sunDir: Vec3 = [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)];
  const lime: Rgb = [0.35, 0.325, 0.285];
  const marl: Rgb = [0.215, 0.195, 0.165];
  const fresh: Rgb = [0.43, 0.36, 0.255];
  const soil: Rgb = [0.228, 0.198, 0.156];
  const scree: Rgb = [0.286, 0.264, 0.226];
  const snow: Rgb = [0.86, 0.885, 0.905];
  const moss: Rgb = [0.070, 0.082, 0.028];
  const straw: Rgb = [0.185, 0.145, 0.072];

  const world: GroundWorldRecord = {
    seed: 5,
    radiusM: 0,
    gravityMS2: 9.81,
    globalLowM: -40,
    globalHighM: 2250,
    maxSteep: 3.6,
    windDir: [0, -1, 0],
    windSpeedMS: 6,
    gullyAmpM: 0.0,
    clodAmpM: 0.022,
    hapkeSurge: 0,
    hapkeWidth: 0,
    light: {
      sunDir,
      sunRadiusRad: 0.00465,
      sunFlux: [1.0, 1.0, 1.0],
      exposure: 5.7,
      skyZenith: [0.026, 0.092, 0.36],
      skyHorizon: [0.22, 0.40, 0.68],
      airScaleM: 8000,
      hazeExtPerM: 1.8e-5,
      hazeScaleM: 1300,
      rayleighPerM: [5.802e-6, 13.558e-6, 33.1e-6],
      miePerM: [1.32e-5, 1.66e-5, 2.15e-5],
      mieG: 0.76,
      bounceTint: [0.32, 0.28, 0.21],
      cirrus: 0.10,
      airlessHapke: false,
    },
    rock: {
      bedThickM: 4.1,
      bedStepM: 1.25,
      dip: [0.04, 0.12],
      jointSpanM: 17.0,
      jointDepthM: 0.88,
      scarShare: 0.52,
      overhangMaxM: 2.8,
      slopeStart: 0.62,
      slopeFull: 0.98,
      columnSpanM: 0,
      slotCut: 0,
      weatheredRgb: lime,
      freshRgb: fresh,
      stainRgb: [0.045, 0.045, 0.040],
      secondaryRgb: marl,
      roughRock: 0.74,
      roughFresh: 0.62,
      rustShare: 0.44,
      lichenShare: 0.75,
    },
    cover: {
      soilRgb: soil,
      soilRough: 0.82,
      screeRgb: scree,
      screeSlopeStart: 0.50,
      sandRgb: fresh,
      rippleAmpM: 0,
      rippleWaveM: 0.15,
      slipSlope: 0.65,
      duneShare: 0,
      sandRough: 0.72,
      snowRgb: snow,
      snowCover: 0.0,
      snowlineM: 3600,
      snowHollowBias: 0.5,
      sunCupM: 0.68,
      snowRough: 0.36,
      iceShare: 0,
      iceRgb: substanceRgb('blue ice', [0.46, 0.64, 0.82]),
      iceRough: 0.22,
      turfRgb: straw,
      turfGreenRgb: moss,
      turfCover: 0.0,
      tussockHeightM: 0.12,
      lavaCover: 0,
      lavaTempK: 0,
      crackSpanM: 1.5,
      ropeAmpM: 0,
      waterLevelM: -1e9,
      wetBandM: 0,
      flowSpeedMS: 0,
      waterRgb: [0.02, 0.08, 0.10],
      waterRough: 0.04,
    },
    stones: {
      density: 1.0,
      midSizeM: 0.14,
      roundness: 0.05,
      bankStrength: 1.0,
      colorA: [0.30, 0.282, 0.25],
      colorB: [0.17, 0.16, 0.145],
      sinkMean: 0.30,
      ochreShare: 1.0,
    },
  };
  let builtWalls: readonly BuiltWallSheet[] | undefined;
  const getWalls = () => (builtWalls ??= VALLEY_WALL_SPECS.map(buildWallSheet));
  return {
    world,
    sample: (x, y, texelM) => sampleValleyWithWalls(getWalls(), x, y, texelM),
    get walls() { return getWalls(); },
    buildSceneData: () => packGroundSceneData(world, { walls: getWalls(), airAltM: 1900, whiteBalance: 0.75, filmGain: 5.7 }),
  };
}

export function worldRecordFromLand(
  land: Land,
  radiusM: number,
  sunDir: Vec3,
  hasAir: boolean,
): GroundWorldRecord {
  const thermal = lawOf(land);
  const isMolten = thermal.hot !== 0;
  const warmthK = land.planet?.warmth ?? (isMolten ? 1280 : 240);
  const isColdIcy = !isMolten && (warmthK < 220 || (land.small?.body.icy ?? false));
  const baseRgb = isMolten
    ? substanceRgb('basalt', [0.125, 0.122, 0.120])
    : isColdIcy
      ? substanceRgb('old ice', [0.46, 0.48, 0.52])
      : substanceRgb('granite', [0.30, 0.28, 0.25]);
  const altRgb = isMolten
    ? substanceRgb('sulphur ash', [0.24, 0.20, 0.155])
    : isColdIcy
      ? substanceRgb('blue ice', [0.46, 0.64, 0.82])
      : substanceRgb('soil', [0.23, 0.20, 0.16]);
  const freshRgb: Rgb = [
    Math.min(1, baseRgb[0] * 1.22),
    Math.min(1, baseRgb[1] * 1.18),
    Math.min(1, baseRgb[2] * 1.12),
  ];
  const snowRgb = substanceRgb('snow', [0.86, 0.89, 0.91]);
  const iceRgb = substanceRgb('blue ice', [0.46, 0.64, 0.82]);
  const airScaleM = hasAir ? Math.max(2000, Math.min(25000, (8000 * 9.81) / Math.max(land.gravity, 0.5))) : 0;

  return {
    seed: land.seed,
    radiusM,
    gravityMS2: land.gravity,
    globalLowM: -Math.max(1000, radiusM * 0.005),
    globalHighM: Math.max(1000, radiusM * 0.005),
    maxSteep: 2.8,
    windDir: [1, 0, 0],
    windSpeedMS: hasAir ? 8 : 0,
    gullyAmpM: hasAir && !isMolten ? 0.14 : 0.04,
    clodAmpM: 0.022,
    hapkeSurge: hasAir ? 0 : Math.max(thermal.surge, 0.9),
    hapkeWidth: hasAir ? 0 : Math.max(thermal.width > 0 ? thermal.width : 0.06, 0.04),
    light: {
      sunDir: unit3(sunDir),
      sunRadiusRad: 0.00465,
      sunFlux: [1.0, 1.0, 1.0],
      exposure: isMolten ? 6.0 : hasAir ? 4.8 : 4.2,
      skyZenith: hasAir ? [0.02, 0.07, 0.28] : [0, 0, 0],
      skyHorizon: hasAir ? [0.18, 0.34, 0.58] : [0, 0, 0],
      airScaleM,
      hazeExtPerM: hasAir ? 1.8e-5 : 0,
      hazeScaleM: hasAir ? Math.max(800, airScaleM * 0.16) : 1000,
      rayleighPerM: hasAir ? [5.802e-6, 13.558e-6, 33.1e-6] : [0, 0, 0],
      miePerM: hasAir ? [1.2e-5, 1.5e-5, 1.9e-5] : [0, 0, 0],
      mieG: 0.76,
      bounceTint: altRgb,
      cirrus: 0,
      airlessHapke: !hasAir,
    },
    rock: {
      bedThickM: isMolten ? 1.6 : 3.0,
      bedStepM: isMolten ? 0.5 : 0.85,
      dip: [0.04, 0.06],
      jointSpanM: isMolten ? 6.0 : 12.0,
      jointDepthM: 0.7,
      scarShare: 0.38,
      overhangMaxM: isMolten ? 1.0 : 1.8,
      slopeStart: 0.65,
      slopeFull: 1.05,
      columnSpanM: isMolten ? 1.0 : 0,
      slotCut: 0,
      weatheredRgb: baseRgb,
      freshRgb,
      stainRgb: [baseRgb[0] * 0.2, baseRgb[1] * 0.2, baseRgb[2] * 0.2],
      secondaryRgb: altRgb,
      roughRock: isMolten ? 0.54 : 0.74,
      roughFresh: 0.58,
      rustShare: isMolten ? 0.25 : 0.15,
      lichenShare: 0,
    },
    cover: {
      soilRgb: altRgb,
      soilRough: 0.78,
      screeRgb: baseRgb,
      screeSlopeStart: 0.45,
      sandRgb: altRgb,
      rippleAmpM: 0,
      rippleWaveM: 0.2,
      slipSlope: 0.62,
      duneShare: 0,
      sandRough: 0.66,
      snowRgb,
      snowCover: isColdIcy ? 0.2 : 0,
      snowlineM: Math.max(0, (warmthK - 271) / 0.0065),
      snowHollowBias: 0.5,
      sunCupM: isColdIcy ? 0.45 : 0,
      snowRough: 0.38,
      iceShare: isColdIcy ? 0.35 : 0,
      iceRgb,
      iceRough: 0.22,
      turfRgb: substanceRgb('dead leaf', [0.18, 0.14, 0.07]),
      turfGreenRgb: substanceRgb('moss', [0.07, 0.09, 0.03]),
      turfCover: 0,
      tussockHeightM: 0,
      lavaCover: isMolten ? 0.94 : 0,
      lavaTempK: isMolten ? Math.max(warmthK, 1280) : 0,
      crackSpanM: 1.6,
      ropeAmpM: isMolten ? 0.035 : 0,
      waterLevelM: -1e9,
      wetBandM: 0,
      flowSpeedMS: 0,
      waterRgb: [0.018, 0.055, 0.078],
      waterRough: 0.045,
    },
    stones: {
      density: isMolten ? 0.35 : 0.72,
      midSizeM: 0.12,
      roundness: 0.06,
      bankStrength: hasAir ? 0.8 : 0.4,
      colorA: baseRgb,
      colorB: altRgb,
      sinkMean: 0.30,
      ochreShare: 0.08,
    },
  };
}

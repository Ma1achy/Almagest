import type { Metres, UnitInterval } from '../../../core/units';
import { steps } from '../../../universe/time/clock';
import type { Vector3 } from '../flora/growth/kit';
import { OLD_REFERENCE_PROFILE, type PlacementWant, type SeaFloorPatch, patchFromHabitat, profileSeaFloorPatch } from './habitat';
import type { CpuRenderOptions, ReefPictureOptions, ReefShapePool } from './picture';
import { PROOF_WORLDS, makeWorldHabitat } from './sea-worlds';

export type ProofScenarioId =
  | 'shallow-day'
  | 'mid-day-healthy'
  | 'mid-night-glow'
  | 'mid-day-bleached'
  | 'mid-day-recovered'
  | 'deep-day'
  | 'kelp-wood'
  | 'seagrass-bank'
  | 'hydrothermal-vent';

export interface ReefLampSpec {
  readonly offsetLocalM: Vector3;
  readonly powerW: number;
}

export interface ReefRenderHints {
  readonly sunAzimuthDeg: number;
  readonly sunElevationDeg: number;
  readonly seaKdPerM: number;
  readonly seaSilt: number;
  readonly seaCdom: number;
  readonly waveSpeedMS: number;
  readonly dayScale: number;
  readonly blueExcitation: boolean;
  readonly yellowBarrierFilter: boolean;
  readonly infrared800nm: boolean;
  readonly lamps: readonly ReefLampSpec[];
  readonly whiteBalance: UnitInterval;
  readonly stops: number;
  readonly lift: number;
  readonly punch: number;
  readonly cardDepthM?: Metres;
  readonly warmLamp?: number;
  readonly lensM?: Metres;
  readonly focusM?: Metres;
}

export interface ReefViewOptions {
  readonly farM?: Metres;
  readonly minColonyLevel?: number;
  readonly farSourceLevel?: number;
  readonly maxShapesPerKind?: number;
  readonly bedCellPx?: number;
  readonly detailedProps?: boolean;
  readonly shapePool?: ReefShapePool;
  readonly maxTriangles?: number;
}

export interface ReefView {
  readonly scenario: ProofScenarioId;
  readonly patch: SeaFloorPatch;
  readonly want: PlacementWant;
  readonly picture: ReefPictureOptions;
  readonly develop: CpuRenderOptions;
  readonly renderHints: ReefRenderHints;
}

export type ReferenceViewName =
  | 'garden-2m'
  | 'garden-20cm'
  | 'garden-10m'
  | 'garden-night'
  | 'garden-infrared'
  | 'bleached'
  | 'crest-surf'
  | 'fish-school'
  | 'drifters'
  | 'reef-wall'
  | 'kelp-forest'
  | 'seagrass-bank'
  | 'vent-colony';

// source: legacy reef-life/scenes.ts exact reference cameras and physical light conditions
export function reefView(name: ReferenceViewName, options: ReefViewOptions = {}): ReefView {
  const world = PROOF_WORLDS[0]!;
  const detailed = options.detailedProps ?? true;

  if (name === 'drifters') {
    const drifterHab = makeWorldHabitat(world, {
      depthM: 600, warmthK: 279, slopeDeg: 0, sandShare: 0, shelterShare: 0,
      isNight: true, moment: steps(0), kdPerM: 0.02, swellHeightM: 0, swellPeriodS: 8,
    });
    const drifterPatch = patchFromHabitat(drifterHab);
    const eye: Vector3 = [0, 0, -600];
    const look: Vector3 = [0, 5, -600];
    return {
      scenario: 'deep-day',
      patch: drifterPatch,
      want: { eye, look, fovDeg: 62, widthPx: 1600, farM: 12 },
      picture: { includeBed: false, includeFish: false, includeDrifters: true, drifterSeedBase: 0, detailedProps: detailed },
      develop: { exposure: 2.0, whiteBalance: 0 },
      renderHints: {
        sunAzimuthDeg: 200,
        sunElevationDeg: 80,
        seaKdPerM: 0.02,
        seaSilt: 0,
        seaCdom: 0,
        waveSpeedMS: 0,
        dayScale: 0,
        blueExcitation: false,
        yellowBarrierFilter: false,
        infrared800nm: false,
        lamps: [{ offsetLocalM: [0.8, 0.9, 0.4], powerW: 0.12 }],
        whiteBalance: 0,
        stops: -3.2,
        lift: 0,
        punch: 1.0,
        cardDepthM: 0,
      },
    };
  }

  if (name === 'kelp-forest') {
    const hab = makeWorldHabitat(world, {
      depthM: 9.0, warmthK: 285.8, slopeDeg: 8, sandShare: 0.06, shelterShare: 0.1,
      isNight: false, moment: steps(0), kdPerM: 0.13, swellHeightM: 1.6, swellPeriodS: 11,
    });
    const kelpPatch = profileSeaFloorPatch({
      seed: 21,
      line: [[-200, -8.4], [0, -9], [200, -10]],
      swell: { heightM: 1.6, periodS: 11, headingRad: 0.3, bedDepthM: 10, gravityMS2: 9.81 },
      kdPerM: 0.13,
      spursM: 1e6,
      rough: 1.25,
      wanderM: 0,
      habitat: { ...hab, seed: 21 },
    });
    const eye: Vector3 = [0.2, -4.6, -5.6];
    const look: Vector3 = [0.9, 3.0, -5.0];
    const fovDeg = 76;
    return {
      scenario: 'kelp-wood',
      patch: kelpPatch,
      want: { eye, look, fovDeg, widthPx: 1600, farM: options.farM ?? 24, knobPx: 5, keep: (p, r) => Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) > r + 0.3 },
      picture: {
        includeKelp: true,
        detailedProps: detailed,
        fishCounts: { anthias: 14, silverside: 90, snapper: 6 },
        fishCentreM: [0.8, 0.5, -5.0],
        fishRadiusM: 2.5,
        maxShapesPerKind: options.maxShapesPerKind ?? 2,
        minColonyLevel: options.minColonyLevel ?? 2,
        bedFarM: 60,
        bedCellPx: options.bedCellPx ?? 5,
        ...options.shapePool && { shapePool: options.shapePool },
      },
      develop: { whiteBalance: 0.9 },
      renderHints: {
        sunAzimuthDeg: 250,
        sunElevationDeg: 55,
        seaKdPerM: 0.22,
        seaSilt: 0.01,
        seaCdom: 0.01,
        waveSpeedMS: 3,
        dayScale: 1,
        blueExcitation: false,
        yellowBarrierFilter: false,
        infrared800nm: false,
        lamps: [],
        whiteBalance: 0.9,
        stops: 0.3,
        lift: 0.15,
        punch: 1.0,
      },
    };
  }

  if (name === 'seagrass-bank') {
    const hab = makeWorldHabitat(world, {
      depthM: 3.0, warmthK: 296.0, slopeDeg: 3, sandShare: 0.80, shelterShare: 0.65,
      isNight: false, moment: steps(0), kdPerM: 0.09, swellHeightM: 0.45, swellPeriodS: 5,
    });
    const bankPatch = profileSeaFloorPatch({
      seed: 33,
      line: [[-200, -2.6], [0, -3.0], [200, -3.6]],
      swell: { heightM: 0.45, periodS: 5, headingRad: 0.2, bedDepthM: 3, gravityMS2: 9.81 },
      kdPerM: 0.09,
      spursM: 1e6,
      rough: 0.16,
      wanderM: 0,
      sandyM: 0.6,
      habitat: { ...hab, seed: 33 },
    });
    const eye: Vector3 = [0, -3, -2.15];
    const look: Vector3 = [0.7, 2.6, -2.62];
    const fovDeg = 66;
    return {
      scenario: 'seagrass-bank',
      patch: bankPatch,
      want: { eye, look, fovDeg, widthPx: 1600, farM: options.farM ?? 14, coverScale: 0.35, keep: (p, r) => Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) > r + 0.3 },
      picture: {
        includeSeagrass: true,
        includeTurtle: true,
        detailedProps: detailed,
        fishCounts: { silverside: 120, wrasse: 4, parrot: 1 },
        fishCentreM: [1.0, 1.8, -1.6],
        fishRadiusM: 0.9,
        maxShapesPerKind: options.maxShapesPerKind ?? 2,
        minColonyLevel: options.minColonyLevel ?? 2,
        bedFarM: 50,
        bedCellPx: options.bedCellPx ?? 5,
        ...options.shapePool && { shapePool: options.shapePool },
      },
      develop: { whiteBalance: 0.6 },
      renderHints: {
        sunAzimuthDeg: 230,
        sunElevationDeg: 55,
        seaKdPerM: 0.16,
        seaSilt: 0.02,
        seaCdom: 0.01,
        waveSpeedMS: 3,
        dayScale: 1,
        blueExcitation: false,
        yellowBarrierFilter: false,
        infrared800nm: false,
        lamps: [],
        whiteBalance: 0.6,
        stops: 0,
        lift: 0.15,
        punch: 1.0,
      },
    };
  }

  if (name === 'vent-colony') {
    const z0 = -2200;
    const hab = makeWorldHabitat(world, {
      depthM: 2200, warmthK: 275.4, slopeDeg: 8, sandShare: 0, shelterShare: 0,
      isNight: true, moment: steps(0), kdPerM: 0.02, swellHeightM: 0, swellPeriodS: 8,
      ventActive: true, ventStrength: 0.9, ventFluidWarmthK: 640,
    });
    const ventPatch = profileSeaFloorPatch({
      seed: 9,
      line: [[-60, z0], [60, z0 - 0.1]],
      swell: { heightM: 0, periodS: 8, headingRad: 0, bedDepthM: 2200, gravityMS2: 9.81 },
      kdPerM: 0.02,
      spursM: 1e6,
      rough: 0.55,
      wanderM: 0,
      sandyM: -3,
      habitat: { ...hab, seed: 9 },
    });
    const eye: Vector3 = [0.1, -2.5, z0 + 1.15];
    const look: Vector3 = [0.15, 0.6, z0 + 0.8];
    const fovDeg = 62;
    return {
      scenario: 'hydrothermal-vent',
      patch: ventPatch,
      want: { eye, look, fovDeg, widthPx: 1600, farM: 20 },
      picture: { includeVent: true, includeFish: false, detailedProps: detailed, bedFarM: 30, bedCellPx: options.bedCellPx ?? 5 },
      develop: { whiteBalance: 0.92 },
      renderHints: {
        sunAzimuthDeg: 200,
        sunElevationDeg: 80,
        seaKdPerM: 0.02,
        seaSilt: 0.02,
        seaCdom: 0,
        waveSpeedMS: 0,
        dayScale: 0,
        blueExcitation: false,
        yellowBarrierFilter: false,
        infrared800nm: false,
        lamps: [{ offsetLocalM: [1.3, 1.0, 0.2], powerW: 20 }, { offsetLocalM: [-1.4, 0.8, 0.1], powerW: 16 }],
        whiteBalance: 0.92,
        stops: -0.55,
        lift: 0.1,
        punch: 1.0,
        cardDepthM: 0,
        warmLamp: 0.3,
      },
    };
  }

  const isNight = name === 'garden-night';
  const isInfrared = name === 'garden-infrared';
  // source: legacy reef-life/reef-life.md §8 keep level-0 polyp cups for arm's-length views (20 cm); level-1 preserves brain/star valleys & branching detail
  const defaultMinLevel = name === 'garden-20cm'
    ? 0
    : name === 'garden-2m' || isNight || isInfrared || name === 'bleached' || name === 'crest-surf'
      ? 1
      : 2;
  const minLevel = options.minColonyLevel ?? defaultMinLevel;

  const baseHab = makeWorldHabitat(world, {
    depthM: name === 'crest-surf' ? 2.2 : name === 'fish-school' ? 11.5 : name === 'reef-wall' ? 16 : 6.6,
    warmthK: 299.5,
    slopeDeg: name === 'reef-wall' ? 68 : 18,
    sandShare: 0.06,
    shelterShare: 0,
    isNight: isNight || isInfrared,
    moment: isNight || isInfrared ? steps(43200) : steps(0),
    kdPerM: name === 'crest-surf' ? 0.10 : 0.065,
    swellHeightM: 1.3,
    swellPeriodS: 8,
    stressOverrideDhw: name === 'bleached' ? 11.5 : 0,
  });
  const refPatch = profileSeaFloorPatch({
    seed: 5,
    line: OLD_REFERENCE_PROFILE,
    swell: { heightM: 1.3, periodS: 8, headingRad: Math.PI, bedDepthM: 12, gravityMS2: 9.81 },
    kdPerM: name === 'crest-surf' ? 0.10 : 0.065,
    spursM: 15,
    rough: 1,
    wanderM: 14,
    habitat: { ...baseHab, seed: 5 },
  });
  const aboveRef = (x: number, y: number, h: number): Vector3 => {
    const s = refPatch.alongForX(x);
    let maxZ = -99;
    for (const a of [-0.4, 0, 0.4]) {
      for (const b of [-0.4, 0, 0.4]) maxZ = Math.max(maxZ, refPatch.at(s + a, y + b, 0.2).p[2]);
    }
    return [refPatch.at(s, y, 0.2).p[0], y, maxZ + h];
  };

  let eye: Vector3;
  let look: Vector3;
  let fovDeg = 58;
  let whiteBalance = 0.68;
  let sunAzimuthDeg = 282;
  let sunElevationDeg = 60;
  let seaKdPerM = 0.055;
  let waveSpeedMS = 4;
  let stops = 0;
  let lift = 0.15;
  let cardDepthM: Metres | undefined;
  let lensM: Metres | undefined;
  let focusM: Metres | undefined;
  let lamps: ReefLampSpec[] = [];
  let fishCounts: Readonly<Record<string, number>> = { chromis: 24, anthias: 14, butterfly: 2, wrasse: 1 };
  let fishCentreM: Vector3 | undefined;
  let fishRadiusM = 0.6;
  let includeRay = false;
  let includeWhale = false;
  let surfFoam: { readonly originM: Vector3; readonly reachM: Metres; readonly thicknessM: Metres } | undefined;
  let rubblePerM2 = 0;
  let farM = options.farM ?? 34;

  if (name === 'garden-20cm') {
    const aim = aboveRef(33, 7.5, 0.12);
    eye = [aim[0] + 0.17, aim[1] - 0.16, aim[2] + 0.13];
    look = aim;
    fovDeg = 50;
    lensM = 0.0012;
    focusM = 0.25;
    fishCounts = {};
    rubblePerM2 = 60;
    farM = options.farM ?? 18;
  } else if (name === 'bleached') {
    const p = aboveRef(26, -9, 0.12);
    eye = [p[0] + 2.4, p[1] - 2.6, p[2] + 1.3];
    look = p;
    fovDeg = 62;
    whiteBalance = 0.72;
    cardDepthM = -9.5;
    fishCounts = { chromis: 8, butterfly: 2, sergeant: 3 };
    fishRadiusM = 2.0;
    rubblePerM2 = 30;
    farM = options.farM ?? 36;
  } else if (name === 'crest-surf') {
    const p = aboveRef(13, 4, 0.75);
    eye = [p[0] + 2.5, p[1] - 3.0, p[2] - 0.35];
    look = [p[0] - 7.0, p[1] + 4.0, p[2] + 0.55];
    fovDeg = 74;
    sunAzimuthDeg = 235;
    sunElevationDeg = 50;
    seaKdPerM = 0.14;
    waveSpeedMS = 8;
    whiteBalance = 0.60;
    fishCounts = { surgeon: 16, sergeant: 12, chromis: 20 };
    fishCentreM = [p[0] - 2.5, p[1] + 0.5, p[2] + 0.2];
    fishRadiusM = 1.6;
    surfFoam = { originM: [-14, 10.6, 1.0], reachM: 9, thicknessM: 1.7 };
    farM = options.farM ?? 26;
  } else if (name === 'garden-10m') {
    const aim = aboveRef(33, 7.5, 0.12);
    eye = [aim[0] + 6.6, aim[1] - 6.8, aim[2] + 2.2];
    look = [aim[0] - 0.6, aim[1] + 1.0, aim[2] + 0.55];
    fovDeg = 62;
    whiteBalance = 0.88;
    stops = 0.35;
    fishCounts = { chromis: 70, anthias: 40, sergeant: 9, surgeon: 5, 'yellow-tang': 4, butterfly: 4, idol: 2, parrot: 2, wrasse: 3, fusilier: 26, angel: 1, trigger: 1 };
    fishCentreM = [aim[0] + 1, aim[1] - 1, aim[2] + 0.9];
    fishRadiusM = 5.0;
    rubblePerM2 = 6;
    farM = options.farM ?? 42;
  } else if (name === 'reef-wall') {
    const s = refPatch.alongForX(83.5);
    const p = refPatch.at(s, 20, 0.5).p;
    eye = [p[0] + 4.6, 14.5, p[2] + 1.8];
    look = [p[0] - 0.4, 21, p[2] + 0.7];
    fovDeg = 68;
    sunAzimuthDeg = 20;
    sunElevationDeg = 62;
    whiteBalance = 0.34;
    lamps = [{ offsetLocalM: [1.5, 1.0, 0.3], powerW: 3 }, { offsetLocalM: [-1.5, 0.9, 0.3], powerW: 2.4 }];
    fishCounts = { anthias: 90, chromis: 30, fusilier: 40, idol: 3, butterfly: 2, grouper: 1 };
    fishCentreM = [p[0] + 1.6, 18, p[2] + 1.4];
    fishRadiusM = 2.6;
    farM = options.farM ?? 40;
  } else if (name === 'fish-school') {
    const p = aboveRef(66, 0, 0);
    eye = [p[0] + 6.5, -5.5, p[2] + 3.6];
    look = [p[0] + 3.5, 3.0, p[2] + 5.0];
    fovDeg = 72;
    sunAzimuthDeg = 285;
    sunElevationDeg = 58;
    seaKdPerM = 0.05;
    whiteBalance = 0.82;
    stops = 0.4;
    fishCounts = detailed ? { jack: 520, fusilier: 380 } : { jack: 180, fusilier: 90 };
    fishCentreM = [look[0], 1.8, look[2] - 0.2];
    fishRadiusM = 3.2;
    includeRay = true;
    includeWhale = true;
    farM = options.farM ?? 26;
  } else {
    const aim = aboveRef(33, 7.5, 0.12);
    eye = [aim[0] + 1.35, aim[1] - 1.25, aim[2] + 0.80];
    look = aim;
    fovDeg = 58;
    lensM = 0.003;
    focusM = 1.9;
    whiteBalance = isNight || isInfrared ? 0 : 0.68;
    stops = isNight ? -2.4 : 0;
    lift = isNight ? 0.1 : isInfrared ? 0 : 0.15;
    if (isNight || isInfrared) {
      cardDepthM = 0;
      lamps = [{ offsetLocalM: [0.5, 0.6, 0], powerW: 6 }, { offsetLocalM: [-0.6, 0.5, 0], powerW: 5 }];
    }
    fishCentreM = [aim[0] - 0.35, aim[1] + 0.25, aim[2] + 0.50];
    rubblePerM2 = 60;
  }

  const want: PlacementWant = {
    eye,
    look,
    fovDeg,
    widthPx: 1600,
    farM,
    knobPx: name === 'garden-20cm' ? 5 : 6,
    keep: (p, r) => Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) > r + 0.30,
  };
  const scenario: ProofScenarioId = isNight ? 'mid-night-glow' : name === 'bleached' ? 'mid-day-bleached' : name === 'crest-surf' ? 'shallow-day' : 'mid-day-healthy';
  return {
    scenario: scenario,
    patch: refPatch,
    want: want,
    picture: {
    blueDiveLamp: isNight,
    yellowBarrierFilter: isNight,
    includeRubble: rubblePerM2 > 0,
    rubblePerM2,
    fishCounts,
    fishSeed: 4,
    ...fishCentreM && { fishCentreM },
    fishRadiusM,
    includeRay,
    includeWhale,
    ...surfFoam && { surfFoam },
    detailedProps: detailed,
    maxShapesPerKind: options.maxShapesPerKind ?? 2,
    minColonyLevel: minLevel,
    farSourceLevel: options.farSourceLevel ?? 3,
    bedFarM: Math.max(40, farM * 2.4),
    bedCellPx: options.bedCellPx ?? 5,
    ...options.shapePool && { shapePool: options.shapePool },
  },
    develop: {
        blueDiveLamp: isNight,
        yellowBarrierFilter: isNight,
        infrared800nm: isInfrared,
        whiteBalance,
        maxTriangles: options.maxTriangles ?? 2_000_000,
      },
    renderHints: {
      sunAzimuthDeg,
      sunElevationDeg,
      seaKdPerM,
      seaSilt: 0,
      seaCdom: 0,
      waveSpeedMS,
      dayScale: isNight || isInfrared ? 0 : 1,
      blueExcitation: isNight,
      yellowBarrierFilter: isNight,
      infrared800nm: isInfrared,
      lamps,
      whiteBalance,
      stops,
      lift,
      punch: 1.0,
      ...cardDepthM !== undefined && { cardDepthM },
      ...lensM !== undefined && { lensM },
      ...focusM !== undefined && { focusM },
    },
  };
}

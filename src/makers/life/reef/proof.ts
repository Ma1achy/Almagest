// source: legacy reef-life/scenes.ts, zone.ts; Tickets #169 and #182 multi-world sea proof
import { solarTemperatureK } from '../../../core/physics/constants';
import { childOf } from '../../../core/random/chain';
import type { Kelvin, Metres, MetresPerSecond2, Seconds, UnitInterval } from '../../../core/units';
import { placeKey, type PlaceKey } from '../../../universe/address/place-key';
import { YEAR_S, steps, type Moment } from '../../../universe/time/clock';
import type { DepthZone, WildSeaZone } from '../../land/waters/depth';
import type { Vector3 } from '../flora/growth/kit';
import {
  OLD_REFERENCE_PROFILE,
  type CoverSummary,
  type PlacementWant,
  type SeaCommunityKind,
  type SeaFloorPatch,
  type SeaHabitat,
  type ThermalDynamics,
  bleachingAndAgeState,
  coverAtSpot,
  patchFromHabitat,
  profileSeaFloorPatch,
} from './habitat';
import {
  type CpuImageMetrics,
  type CpuReefImage,
  type ReefPicturePacket,
  type ReefPictureStats,
  type ReefShapePool,
  buildReefPicture,
  relightReefPicture,
  renderReefPictureCpu,
} from './picture';
import { organismCatalog } from './records';
import { BANDS, band, flat } from './stuff';
import { orbitalSpeedMS, type SwellSpec } from './surge';

const KELVIN_ZERO_C: Kelvin = 273.15;

export interface GeneratedSeaWorld {
  readonly id: string;
  readonly seed: number;
  readonly address: PlaceKey;
  readonly allSea: boolean;
  readonly starWarmthK: Kelvin;
  readonly gravityMS2: MetresPerSecond2;
  readonly bestWaterNm: number;
  readonly tropicalWarmthK: Kelvin;
  readonly coolShelfWarmthK: Kelvin;
  readonly salinityGKg: number;
  readonly calciteSaturation: UnitInterval;
  readonly baseKdPerM: number;
  readonly swellHeightM: Metres;
  readonly swellPeriodS: Seconds;
  readonly imaginedLife: boolean;
}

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

export interface ProofShotSummary {
  readonly worldId: string;
  readonly scenario: ProofScenarioId;
  readonly address: PlaceKey;
  readonly depthM: Metres;
  readonly warmthC: number;
  readonly isNight: boolean;
  readonly community: SeaCommunityKind;
  readonly cover: CoverSummary;
  readonly dynamics: ThermalDynamics;
  readonly stats: ReefPictureStats;
  readonly fluorescenceWatts: number;
  readonly bioluminescenceWatts: number;
  readonly thermalVentWatts: number;
  readonly imageMetrics?: CpuImageMetrics;
}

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

export interface ProofShotFull extends ProofShotSummary {
  readonly packet: ReefPicturePacket;
  readonly image?: CpuReefImage;
  readonly camera: { readonly eye: Vector3; readonly look: Vector3; readonly fovDeg: number };
  readonly renderHints: ReefRenderHints;
}

export interface WorldProofResult {
  readonly world: GeneratedSeaWorld;
  readonly shots: readonly ProofShotSummary[];
  readonly kelpSwayDeltaM: Metres;
  readonly imaginedKindsCount: number;
  readonly earthKindsCount: number;
}

export interface ProofRunOptions {
  readonly renderCpu?: boolean;
  readonly widthPx?: number;
  readonly heightPx?: number;
  readonly farM?: Metres;
  readonly maxTriangles?: number;
  readonly minColonyLevel?: number;
  readonly farSourceLevel?: number;
  readonly maxShapesPerKind?: number;
  readonly bedCellPx?: number;
  readonly detailedProps?: boolean;
  readonly shapePool?: ReefShapePool;
}

export interface OldVsNewParityResult {
  readonly garden2m: ProofShotFull;
  readonly gardenNight: ProofShotFull;
  readonly bleached: ProofShotFull;
  readonly drifters: ProofShotFull;
}

// source: three deterministic seeded worlds spanning Earth-like ocean, #182 all-sea world, and K-dwarf heavy-sea world
export const PROOF_WORLDS: readonly GeneratedSeaWorld[] = [
  {
    id: 'ocean-archipelago',
    seed: 101,
    address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A3' }),
    allSea: false,
    starWarmthK: solarTemperatureK,
    gravityMS2: 9.81,
    bestWaterNm: 486,
    tropicalWarmthK: 299.6,
    coolShelfWarmthK: 285.8,
    salinityGKg: 35.0,
    calciteSaturation: 0.92,
    baseKdPerM: 0.065,
    swellHeightM: 1.35,
    swellPeriodS: 8.5,
    imaginedLife: false,
  },
  {
    id: 'all-sea-seamount',
    seed: 202,
    address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 4, 1, 9], body: 'A2' }),
    allSea: true,
    starWarmthK: 6040,
    gravityMS2: 8.85,
    bestWaterNm: 478,
    tropicalWarmthK: 300.4,
    coolShelfWarmthK: 286.4,
    salinityGKg: 36.2,
    calciteSaturation: 0.88,
    baseKdPerM: 0.055,
    swellHeightM: 1.85,
    swellPeriodS: 10.2,
    imaginedLife: false,
  },
  {
    id: 'k-dwarf-heavy-sea',
    seed: 303,
    address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 13, 1, 2, 5], body: 'A1' }),
    allSea: false,
    starWarmthK: 4450,
    gravityMS2: 12.2,
    bestWaterNm: 512,
    tropicalWarmthK: 298.8,
    coolShelfWarmthK: 285.2,
    salinityGKg: 33.8,
    calciteSaturation: 0.82,
    baseKdPerM: 0.072,
    swellHeightM: 1.25,
    swellPeriodS: 7.4,
    imaginedLife: false,
  },
];

function makeWorldHabitat(
  world: GeneratedSeaWorld,
  spec: {
    readonly depthM: Metres;
    readonly warmthK: Kelvin;
    readonly slopeDeg: number;
    readonly sandShare: UnitInterval;
    readonly shelterShare: UnitInterval;
    readonly isNight: boolean;
    readonly moment: Moment;
    readonly kdPerM?: number;
    readonly swellHeightM?: Metres;
    readonly swellPeriodS?: Seconds;
    readonly stressOverrideDhw?: number;
    readonly ventActive?: boolean;
    readonly ventStrength?: UnitInterval;
    readonly ventFluidWarmthK?: Kelvin;
    readonly imaginedLife?: boolean;
  },
): SeaHabitat {
  const depthM = Math.max(0.2, spec.depthM);
  const kdPerM = spec.kdPerM ?? world.baseKdPerM;
  const slopeRad = (spec.slopeDeg * Math.PI) / 180;
  const bedNormal: Vector3 = [Math.sin(slopeRad), 0, Math.cos(slopeRad)];
  const steep = 1 - Math.cos(slopeRad);
  const swell: SwellSpec = {
    heightM: spec.swellHeightM ?? world.swellHeightM,
    periodS: spec.swellPeriodS ?? world.swellPeriodS,
    headingRad: Math.PI,
    bedDepthM: Math.max(depthM + 0.5, 2),
    driftMS: [0.16, 0.04],
    gravityMS2: world.gravityMS2,
  };
  const orbitalMS = orbitalSpeedMS(swell, -depthM);
  const flow = Math.min(1, Math.max(0, (orbitalMS + 0.12) / 1.5) * (1 - 0.55 * spec.shelterShare));
  const rawLight = Math.exp(-kdPerM * depthM) * (0.30 + 0.70 * Math.min(1, bedNormal[2] * 1.05));
  const lightShare = spec.isNight ? 0 : Math.min(1, Math.max(0, rawLight));
  const bandIrradianceWm2 = spec.isNight
    ? flat(0)
    : band(nm => {
        const redDrop = 0.42 * Math.max(0, Math.min(1, (nm - 560) / 140));
        return (420 / BANDS) * Math.exp(-(kdPerM + redDrop) * depthM);
      });
  const depthZone: DepthZone = spec.ventActive
    ? 'hydrothermal-vent'
    : depthM > 1000
      ? 'bathypelagic'
      : depthM > 200
        ? 'mesopelagic'
        : depthM < 10
          ? 'littoral'
          : 'epipelagic';
  const wildZone: WildSeaZone = spec.ventActive
    ? 'vents'
    : depthM > 200
      ? 'dark'
      : spec.warmthK < 290
        ? 'stalks'
        : 'shallows';
  return {
    seed: childOf(world.seed, 'land', Math.round(depthM * 10)),
    address: world.address,
    moment: spec.moment,
    submerged: true,
    bodyKind: 'sea',
    liquidKind: 'water',
    depthM,
    bedHeightM: -depthM,
    bedNormal,
    steep,
    sandShare: spec.sandShare,
    rockId: world.allSea ? 'basalt' : 'limestone',
    lightShare,
    bandIrradianceWm2,
    kdPerM,
    clearnessM: 1 / kdPerM,
    bestWaterNm: world.bestWaterNm,
    isNight: spec.isNight,
    starWarmthK: world.starWarmthK,
    gravityMS2: world.gravityMS2,
    swell,
    flow,
    currentEastMS: 0.16,
    currentNorthMS: 0.04,
    warmthK: spec.warmthK,
    warmestMonthK: spec.warmthK + 1.8,
    coldestMonthK: spec.warmthK - 2.2,
    annualMeanK: spec.warmthK,
    salinityGKg: world.salinityGKg,
    calciteSaturation: world.calciteSaturation,
    oxygenShare: 0.92,
    iceCoverShare: 0,
    ventActive: spec.ventActive ?? false,
    ventStrength: spec.ventStrength ?? 0,
    ventFluidWarmthK: spec.ventFluidWarmthK ?? 635,
    depthZone,
    wildZone,
    habitable: true,
    imaginedLife: spec.imaginedLife ?? world.imaginedLife,
    shelterShare: spec.shelterShare,
    waveEnergyFactor: Math.min(1, swell.heightM / 3.2),
    ...spec.stressOverrideDhw !== undefined && { stressOverrideDhw: spec.stressOverrideDhw },
    missingFaces: [],
  };
}

function summarizeShot(
  worldId: string,
  scenario: ProofScenarioId,
  packet: ReefPicturePacket,
  image?: CpuReefImage,
): ProofShotSummary {
  return {
    worldId,
    scenario,
    address: packet.habitat.address,
    depthM: packet.habitat.depthM,
    warmthC: packet.habitat.warmthK - KELVIN_ZERO_C,
    isNight: packet.habitat.isNight,
    community: packet.cover.community,
    cover: packet.cover,
    dynamics: packet.dynamics,
    stats: packet.stats,
    fluorescenceWatts: packet.emission.fluorescenceWatts,
    bioluminescenceWatts: packet.emission.bioluminescenceWatts,
    thermalVentWatts: packet.emission.thermalVentWatts,
    ...image && { imageMetrics: image.metrics },
  };
}

export function buildWorldScenarioShot(
  world: GeneratedSeaWorld,
  scenario: ProofScenarioId,
  options: ProofRunOptions = {},
): ProofShotFull {
  const widthPx = options.widthPx ?? 96;
  const heightPx = options.heightPx ?? 60;
  const farM = options.farM ?? 14;
  const baseMoment = steps(0);

  let habitat: SeaHabitat;
  let eyeOffset: Vector3 = [2.0, -2.2, 1.35];
  let fovDeg = 60;
  let blueDiveLamp = false;
  let yellowBarrierFilter = false;
  let includeKelp: boolean | undefined;
  let includeSeagrass: boolean | undefined;
  let includeVent: boolean | undefined;

  switch (scenario) {
    case 'shallow-day':
      habitat = makeWorldHabitat(world, {
        depthM: 1.6,
        warmthK: world.tropicalWarmthK,
        slopeDeg: 10,
        sandShare: 0.04,
        shelterShare: 0,
        isNight: false,
        moment: baseMoment,
        stressOverrideDhw: 0,
      });
      eyeOffset = [1.8, -1.8, 0.75];
      break;
    case 'mid-day-healthy':
      habitat = makeWorldHabitat(world, {
        depthM: 7.5,
        warmthK: world.tropicalWarmthK,
        slopeDeg: 22,
        sandShare: 0.08,
        shelterShare: 0,
        isNight: false,
        moment: baseMoment,
        stressOverrideDhw: 0,
      });
      break;
    case 'mid-night-glow':
      habitat = makeWorldHabitat(world, {
        depthM: 7.5,
        warmthK: world.tropicalWarmthK,
        slopeDeg: 22,
        sandShare: 0.08,
        shelterShare: 0,
        isNight: true,
        moment: steps(43200),
        stressOverrideDhw: 0,
      });
      blueDiveLamp = true;
      yellowBarrierFilter = true;
      break;
    case 'mid-day-bleached':
      habitat = makeWorldHabitat(world, {
        depthM: 7.5,
        warmthK: world.tropicalWarmthK + 2.4,
        slopeDeg: 22,
        sandShare: 0.08,
        shelterShare: 0,
        isNight: false,
        moment: steps(0.5 * YEAR_S),
        stressOverrideDhw: 10.6,
      });
      break;
    case 'mid-day-recovered':
      habitat = makeWorldHabitat(world, {
        depthM: 7.5,
        warmthK: world.tropicalWarmthK,
        slopeDeg: 22,
        sandShare: 0.08,
        shelterShare: 0,
        isNight: false,
        moment: steps(3.5 * YEAR_S),
        stressOverrideDhw: 0.2,
      });
      break;
    case 'deep-day':
      habitat = makeWorldHabitat(world, {
        depthM: 26,
        warmthK: world.tropicalWarmthK - 2.6,
        slopeDeg: 68,
        sandShare: 0.02,
        shelterShare: 0,
        isNight: false,
        moment: baseMoment,
        stressOverrideDhw: 0,
      });
      eyeOffset = [3.6, -2.2, 1.4];
      break;
    case 'kelp-wood':
      habitat = makeWorldHabitat(world, {
        depthM: 9.0,
        warmthK: world.coolShelfWarmthK,
        slopeDeg: 8,
        sandShare: 0.06,
        shelterShare: 0.1,
        isNight: false,
        moment: baseMoment,
        kdPerM: 0.125,
        swellHeightM: 1.6,
        swellPeriodS: 11,
      });
      eyeOffset = [0.2, -4.0, 2.8];
      fovDeg = 72;
      includeKelp = true;
      break;
    case 'seagrass-bank':
      habitat = makeWorldHabitat(world, {
        depthM: 3.0,
        warmthK: world.tropicalWarmthK - 3.5,
        slopeDeg: 4,
        sandShare: 0.78,
        shelterShare: 0.65,
        isNight: false,
        moment: baseMoment,
        kdPerM: 0.09,
        swellHeightM: 0.45,
        swellPeriodS: 5.5,
      });
      eyeOffset = [0.1, -2.8, 0.85];
      fovDeg = 66;
      includeSeagrass = true;
      break;
    case 'hydrothermal-vent':
      habitat = makeWorldHabitat(world, {
        depthM: 2150,
        warmthK: 275.4,
        slopeDeg: 5,
        sandShare: 0,
        shelterShare: 0,
        isNight: true,
        moment: baseMoment,
        kdPerM: 0.03,
        swellHeightM: 0,
        swellPeriodS: 8,
        ventActive: true,
        ventStrength: 0.88,
        ventFluidWarmthK: 640,
      });
      eyeOffset = [0.2, -3.2, 1.5];
      includeVent = true;
      break;
  }

  const patch: SeaFloorPatch = patchFromHabitat(habitat);
  const lookBed = patch.at(patch.alongForX(0), 0, 0.25).p;
  const eyeGround = patch.at(patch.alongForX(lookBed[0] + eyeOffset[0]), lookBed[1] + eyeOffset[1], 0.25).p;
  const look: Vector3 = [lookBed[0], lookBed[1], lookBed[2] + (scenario === 'hydrothermal-vent' ? 1.0 : scenario === 'kelp-wood' ? 1.8 : 0.2)];
  const eye: Vector3 = [
    lookBed[0] + eyeOffset[0],
    lookBed[1] + eyeOffset[1],
    Math.max(lookBed[2], eyeGround[2]) + eyeOffset[2],
  ];
  const want: PlacementWant = {
    eye,
    look,
    fovDeg,
    widthPx: 900,
    farM,
    knobPx: 6,
    keep: (p, r) => Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) > r + 0.35,
  };
  const packet = buildReefPicture(patch, want, {
    blueDiveLamp,
    yellowBarrierFilter,
    includeKelp,
    includeSeagrass,
    includeVent,
    includeRubble: scenario === 'mid-day-healthy' || scenario === 'mid-day-bleached',
    detailedProps: options.detailedProps ?? false,
    maxShapesPerKind: options.maxShapesPerKind ?? 1,
    minColonyLevel: options.minColonyLevel ?? 3,
    ...options.farSourceLevel !== undefined && { farSourceLevel: options.farSourceLevel },
    bedFarM: Math.max(18, farM * 1.6),
    bedCellPx: options.bedCellPx ?? (options.detailedProps ? 5 : 18),
    ...options.shapePool && { shapePool: options.shapePool },
  });
  const image = options.renderCpu
    ? renderReefPictureCpu(packet, { eye, look, fovDeg, widthPx, heightPx }, {
        blueDiveLamp,
        yellowBarrierFilter,
        maxTriangles: options.maxTriangles ?? 600_000,
      })
    : undefined;

  const defaultHints: ReefRenderHints = {
    sunAzimuthDeg: 282,
    sunElevationDeg: 60,
    seaKdPerM: habitat.kdPerM,
    seaSilt: scenario === 'kelp-wood' ? 0.01 : scenario === 'seagrass-bank' ? 0.02 : scenario === 'hydrothermal-vent' ? 0.02 : 0,
    seaCdom: scenario === 'kelp-wood' || scenario === 'seagrass-bank' ? 0.01 : 0,
    waveSpeedMS: scenario === 'hydrothermal-vent' ? 0 : scenario === 'kelp-wood' || scenario === 'seagrass-bank' ? 3 : 4,
    dayScale: habitat.isNight || scenario === 'hydrothermal-vent' ? 0 : 1,
    blueExcitation: blueDiveLamp,
    yellowBarrierFilter,
    infrared800nm: false,
    lamps: blueDiveLamp
      ? [{ offsetLocalM: [0.5, 0.6, 0], powerW: 6 }, { offsetLocalM: [-0.6, 0.5, 0], powerW: 5 }]
      : scenario === 'hydrothermal-vent'
        ? [{ offsetLocalM: [1.3, 1.0, 0.2], powerW: 20 }, { offsetLocalM: [-1.4, 0.8, 0.1], powerW: 16 }]
        : [],
    whiteBalance: blueDiveLamp ? 0 : scenario === 'hydrothermal-vent' ? 0.92 : scenario === 'kelp-wood' ? 0.86 : 0.72,
    stops: blueDiveLamp ? -2.2 : scenario === 'hydrothermal-vent' ? -0.55 : scenario === 'kelp-wood' ? 0.25 : 0,
    lift: blueDiveLamp ? 0.1 : 0.15,
    punch: 1.0,
    ...(scenario === 'hydrothermal-vent' ? { cardDepthM: 0, warmLamp: 0.3 } : {}),
  };

  return {
    ...summarizeShot(world.id, scenario, packet, image),
    packet,
    ...image && { image },
    camera: { eye, look, fovDeg },
    renderHints: defaultHints,
  };
}

export function runWorldProof(world: GeneratedSeaWorld, options: ProofRunOptions = {}): WorldProofResult {
  const scenarios: readonly ProofScenarioId[] = [
    'shallow-day',
    'mid-day-healthy',
    'mid-day-bleached',
    'mid-day-recovered',
    'deep-day',
    'kelp-wood',
    'seagrass-bank',
    'hydrothermal-vent',
  ];
  const worldPool: ReefShapePool = options.shapePool ?? new Map();
  const built = new Map<ProofScenarioId, ProofShotFull>();
  for (const s of scenarios) built.set(s, buildWorldScenarioShot(world, s, { ...options, shapePool: worldPool }));
  const midHealthyFull = built.get('mid-day-healthy')!;
  const nightHab: SeaHabitat = {
    ...midHealthyFull.packet.habitat,
    isNight: true,
    lightShare: 0,
    bandIrradianceWm2: flat(0),
    moment: steps(43200),
  };
  const nightPacket = relightReefPicture(midHealthyFull.packet, nightHab, { blueDiveLamp: true });
  const nightImg = options.renderCpu
    ? renderReefPictureCpu(
        nightPacket,
        { ...midHealthyFull.camera, widthPx: options.widthPx ?? 96, heightPx: options.heightPx ?? 60 },
        { blueDiveLamp: true, yellowBarrierFilter: true, maxTriangles: options.maxTriangles ?? 180_000 },
      )
    : undefined;
  const nightSummary = summarizeShot(world.id, 'mid-night-glow', nightPacket, nightImg);
  const orderedIds: readonly ProofScenarioId[] = [
    'shallow-day',
    'mid-day-healthy',
    'mid-night-glow',
    'mid-day-bleached',
    'mid-day-recovered',
    'deep-day',
    'kelp-wood',
    'seagrass-bank',
    'hydrothermal-vent',
  ];
  const shots = orderedIds.map(id =>
    id === 'mid-night-glow' ? nightSummary : summarizeShot(world.id, id, built.get(id)!.packet, built.get(id)!.image),
  );

  const kelpHab = makeWorldHabitat(world, {
    depthM: 9.0,
    warmthK: world.coolShelfWarmthK,
    slopeDeg: 8,
    sandShare: 0.06,
    shelterShare: 0.1,
    isNight: false,
    moment: steps(0),
    kdPerM: 0.125,
    swellHeightM: 1.6,
    swellPeriodS: 11,
  });
  const kelpPatch = patchFromHabitat(kelpHab);
  const kelpLook = kelpPatch.at(kelpPatch.alongForX(0), 0, 0.2).p;
  const kelpWant: PlacementWant = {
    eye: [kelpLook[0] + 0.2, kelpLook[1] - 4.0, kelpLook[2] + 2.8],
    look: [kelpLook[0], kelpLook[1], kelpLook[2] + 1.8],
    fovDeg: 72,
    widthPx: 900,
    farM: 6,
  };
  const kelpT0 = buildReefPicture(kelpPatch, kelpWant, { timeS: 0, includeKelp: true, includeBed: false, includeFish: false, coverScale: 0 });
  const kelpT1 = buildReefPicture(kelpPatch, kelpWant, { timeS: 3.5, includeKelp: true, includeBed: false, includeFish: false, coverScale: 0 });
  let maxSwayDeltaM = 0;
  const count = Math.min(kelpT0.surfaces.meshes.length, kelpT1.surfaces.meshes.length);
  for (let mi = 0; mi < count; mi++) {
    const ma = kelpT0.surfaces.meshes[mi]!;
    const mb = kelpT1.surfaces.meshes[mi]!;
    const n = Math.min(ma.corners, mb.corners);
    for (let i = 0; i < n; i++) {
      const dx = ma.p[3 * i]! - mb.p[3 * i]!;
      const dy = ma.p[3 * i + 1]! - mb.p[3 * i + 1]!;
      const dz = ma.p[3 * i + 2]! - mb.p[3 * i + 2]!;
      const d = Math.hypot(dx, dy, dz);
      if (d > maxSwayDeltaM) maxSwayDeltaM = d;
    }
  }

  const earthCatalog = organismCatalog({
    imaginedLife: false,
    starWarmthK: world.starWarmthK,
    bestWaterNm: world.bestWaterNm,
    gravityMS2: world.gravityMS2,
    seed: world.seed,
  });
  const imaginedCatalog = organismCatalog({
    imaginedLife: true,
    starWarmthK: world.starWarmthK,
    bestWaterNm: world.bestWaterNm,
    gravityMS2: world.gravityMS2,
    seed: world.seed,
  });

  return {
    world,
    shots,
    kelpSwayDeltaM: maxSwayDeltaM,
    earthKindsCount: earthCatalog.length,
    imaginedKindsCount: imaginedCatalog.length - earthCatalog.length,
  };
}

// source: legacy reef-life/scenes.ts exact reference spot (x=33, y=7.5) and bleached (x=26, y=-9) for OLD-vs-NEW side-by-side comparison
export function runOldVsNewParity(options: ProofRunOptions = {}): OldVsNewParityResult {
  const widthPx = options.widthPx ?? 160;
  const heightPx = options.heightPx ?? 100;
  const world = PROOF_WORLDS[0]!;

  const makeRefShot = (
    scenario: ProofScenarioId,
    spotX: number,
    spotY: number,
    eyeDelta: Vector3,
    isNight: boolean,
    stressOverrideDhw: number,
    blueDiveLamp: boolean,
    fishCounts: Readonly<Record<string, number>>,
  ): ProofShotFull => {
    const hab = makeWorldHabitat(world, {
      depthM: 6.6,
      warmthK: 299.5,
      slopeDeg: 18,
      sandShare: 0.06,
      shelterShare: 0,
      isNight,
      moment: isNight ? steps(43200) : steps(0),
      kdPerM: 0.065,
      swellHeightM: 1.3,
      swellPeriodS: 8,
      stressOverrideDhw,
    });
    const refPatch = profileSeaFloorPatch({
      seed: 5,
      line: OLD_REFERENCE_PROFILE,
      swell: { heightM: 1.3, periodS: 8, headingRad: Math.PI, bedDepthM: 12, gravityMS2: 9.81 },
      kdPerM: 0.065,
      spursM: 15,
      rough: 1,
      wanderM: 14,
      habitat: { ...hab, seed: 5 },
    });
    const s = refPatch.alongForX(spotX);
    let maxZ = -99;
    for (const a of [-0.4, 0, 0.4]) {
      for (const b of [-0.4, 0, 0.4]) {
        maxZ = Math.max(maxZ, refPatch.at(s + a, spotY + b, 0.2).p[2]);
      }
    }
    const baseAt = refPatch.at(s, spotY, 0.2).p;
    const look: Vector3 = [baseAt[0], spotY, maxZ + 0.12];
    const eye: Vector3 = [look[0] + eyeDelta[0], look[1] + eyeDelta[1], look[2] + eyeDelta[2]];
    const fovDeg = 58;
    const want: PlacementWant = {
      eye,
      look,
      fovDeg,
      widthPx: 1200,
      farM: options.farM ?? 16,
      knobPx: 6,
      keep: (p, r) => Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) > r + 0.30,
    };
    const packet = buildReefPicture(refPatch, want, {
      blueDiveLamp,
      yellowBarrierFilter: blueDiveLamp,
      includeRubble: true,
      rubblePerM2: 3,
      fishCounts,
      fishCentreM: [look[0] - 0.35, look[1] + 0.25, look[2] + 0.50],
      fishRadiusM: 0.8,
      maxShapesPerKind: 1,
      minColonyLevel: options.minColonyLevel ?? 3,
      bedFarM: 24,
      bedCellPx: 16,
    });
    const image = options.renderCpu !== false
      ? renderReefPictureCpu(packet, { eye, look, fovDeg, widthPx, heightPx }, {
          blueDiveLamp,
          yellowBarrierFilter: blueDiveLamp,
          maxTriangles: options.maxTriangles ?? 220_000,
        })
      : undefined;
    return {
      ...summarizeShot('old-reference', scenario, packet, image),
      packet,
      ...image && { image },
      camera: { eye, look, fovDeg },
      renderHints: {
        sunAzimuthDeg: 282,
        sunElevationDeg: 60,
        seaKdPerM: 0.055,
        seaSilt: 0,
        seaCdom: 0,
        waveSpeedMS: 4,
        dayScale: isNight ? 0 : 1,
        blueExcitation: blueDiveLamp,
        yellowBarrierFilter: blueDiveLamp,
        infrared800nm: false,
        lamps: blueDiveLamp
          ? [{ offsetLocalM: [0.5, 0.6, 0], powerW: 6 }, { offsetLocalM: [-0.6, 0.5, 0], powerW: 5 }]
          : [],
        whiteBalance: blueDiveLamp ? 0 : 0.68,
        stops: blueDiveLamp ? -2.4 : 0,
        lift: 0.15,
        punch: 1.0,
      },
    };
  };

  const garden2m = makeRefShot(
    'mid-day-healthy',
    33,
    7.5,
    [1.35, -1.25, 0.80],
    false,
    0,
    false,
    { chromis: 18, anthias: 12, butterfly: 2, wrasse: 1 },
  );
  const nightRefHab: SeaHabitat = {
    ...garden2m.packet.habitat,
    isNight: true,
    lightShare: 0,
    bandIrradianceWm2: flat(0),
    moment: steps(43200),
  };
  const nightRefPacket = relightReefPicture(garden2m.packet, nightRefHab, { blueDiveLamp: true });
  const nightRefImage = options.renderCpu !== false
    ? renderReefPictureCpu(
        nightRefPacket,
        { ...garden2m.camera, widthPx, heightPx },
        { blueDiveLamp: true, yellowBarrierFilter: true, maxTriangles: options.maxTriangles ?? 220_000 },
      )
    : undefined;
  const gardenNight: ProofShotFull = {
    ...summarizeShot('old-reference', 'mid-night-glow', nightRefPacket, nightRefImage),
    packet: nightRefPacket,
    ...nightRefImage && { image: nightRefImage },
    camera: garden2m.camera,
    renderHints: {
      ...garden2m.renderHints,
      dayScale: 0,
      blueExcitation: true,
      yellowBarrierFilter: true,
      lamps: [{ offsetLocalM: [0.5, 0.6, 0], powerW: 6 }, { offsetLocalM: [-0.6, 0.5, 0], powerW: 5 }],
      whiteBalance: 0,
      stops: -2.4,
      lift: 0.1,
      cardDepthM: 0,
    },
  };
  const bleached = makeRefShot(
    'mid-day-bleached',
    26,
    -9,
    [2.4, -2.6, 1.3],
    false,
    11.5,
    false,
    { chromis: 8, butterfly: 2, sergeant: 3 },
  );

  const drifters = buildReferenceParityView('drifters', { ...options, detailedProps: false });

  return { garden2m, gardenNight, bleached, drifters };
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

// source: legacy reef-life/scenes.ts exact reference cameras and physical light conditions for OLD-vs-NEW side-by-side comparison
export function buildReferenceParityView(
  name: ReferenceViewName,
  options: ProofRunOptions = {},
): ProofShotFull {
  const widthPx = options.widthPx ?? 320;
  const heightPx = options.heightPx ?? 200;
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
    const packet = buildReefPicture(
      drifterPatch,
      { eye, look, fovDeg: 62, widthPx: 1600, farM: 12 },
      { includeBed: false, includeFish: false, includeDrifters: true, drifterSeedBase: 0, detailedProps: detailed },
    );
    const image = options.renderCpu !== false
      ? renderReefPictureCpu(packet, { eye, look, fovDeg: 62, widthPx, heightPx }, { exposure: 2.0, whiteBalance: 0 })
      : undefined;
    return {
      ...summarizeShot('old-reference', 'deep-day', packet, image),
      packet,
      ...image && { image },
      camera: { eye, look, fovDeg: 62 },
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
    const packet = buildReefPicture(
      kelpPatch,
      { eye, look, fovDeg, widthPx: 1600, farM: options.farM ?? 24, knobPx: 5, keep: (p, r) => Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) > r + 0.3 },
      {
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
    );
    const image = options.renderCpu !== false
      ? renderReefPictureCpu(packet, { eye, look, fovDeg, widthPx, heightPx }, { whiteBalance: 0.9 })
      : undefined;
    return {
      ...summarizeShot('old-reference', 'kelp-wood', packet, image),
      packet,
      ...image && { image },
      camera: { eye, look, fovDeg },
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
    const packet = buildReefPicture(
      bankPatch,
      { eye, look, fovDeg, widthPx: 1600, farM: options.farM ?? 14, coverScale: 0.35, keep: (p, r) => Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) > r + 0.3 },
      {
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
    );
    const image = options.renderCpu !== false
      ? renderReefPictureCpu(packet, { eye, look, fovDeg, widthPx, heightPx }, { whiteBalance: 0.6 })
      : undefined;
    return {
      ...summarizeShot('old-reference', 'seagrass-bank', packet, image),
      packet,
      ...image && { image },
      camera: { eye, look, fovDeg },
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
    const packet = buildReefPicture(
      ventPatch,
      { eye, look, fovDeg, widthPx: 1600, farM: 20 },
      { includeVent: true, includeFish: false, detailedProps: detailed, bedFarM: 30, bedCellPx: options.bedCellPx ?? 5 },
    );
    const image = options.renderCpu !== false
      ? renderReefPictureCpu(packet, { eye, look, fovDeg, widthPx, heightPx }, { whiteBalance: 0.92 })
      : undefined;
    return {
      ...summarizeShot('old-reference', 'hydrothermal-vent', packet, image),
      packet,
      ...image && { image },
      camera: { eye, look, fovDeg },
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
  const packet = buildReefPicture(refPatch, want, {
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
  });
  const image = options.renderCpu !== false
    ? renderReefPictureCpu(packet, { eye, look, fovDeg, widthPx, heightPx }, {
        blueDiveLamp: isNight,
        yellowBarrierFilter: isNight,
        infrared800nm: isInfrared,
        whiteBalance,
        maxTriangles: options.maxTriangles ?? 2_000_000,
      })
    : undefined;
  const scenario: ProofScenarioId = isNight ? 'mid-night-glow' : name === 'bleached' ? 'mid-day-bleached' : name === 'crest-surf' ? 'shallow-day' : 'mid-day-healthy';
  return {
    ...summarizeShot('old-reference', scenario, packet, image),
    packet,
    ...image && { image },
    camera: { eye, look, fovDeg },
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

export function runThreeWorldProof(options: ProofRunOptions = {}): readonly WorldProofResult[] {
  return PROOF_WORLDS.map(world => runWorldProof(world, options));
}

export { bleachingAndAgeState, coverAtSpot };

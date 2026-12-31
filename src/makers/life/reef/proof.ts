// source: legacy reef-life/scenes.ts, zone.ts; Tickets #169 and #182 multi-world sea proof
import type { Kelvin, Metres } from '../../../core/units';
import type { PlaceKey } from '../../../universe/address/place-key';
import { YEAR_S, steps } from '../../../universe/time/clock';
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
import { type GeneratedSeaWorld, PROOF_WORLDS, makeWorldHabitat } from './sea-worlds';
import { type ProofScenarioId, type ReefRenderHints, type ReefViewOptions, type ReferenceViewName, reefView } from './views';
import { organismCatalog } from './records';
import { flat } from './stuff';

const KELVIN_ZERO_C: Kelvin = 273.15;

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

export interface ProofRunOptions extends ReefViewOptions {
  readonly renderCpu?: boolean;
  readonly widthPx?: number;
  readonly heightPx?: number;
}

export interface OldVsNewParityResult {
  readonly garden2m: ProofShotFull;
  readonly gardenNight: ProofShotFull;
  readonly bleached: ProofShotFull;
  readonly drifters: ProofShotFull;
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

export function buildReferenceParityView(name: ReferenceViewName, options: ProofRunOptions = {}): ProofShotFull {
  const { scenario, patch, want, picture, develop, renderHints } = reefView(name, options);
  const { eye, look, fovDeg } = want;
  const packet = buildReefPicture(patch, want, picture);
  const image = options.renderCpu !== false
    ? renderReefPictureCpu(packet, { eye, look, fovDeg, widthPx: options.widthPx ?? 320, heightPx: options.heightPx ?? 200 }, develop)
    : undefined;
  return { ...summarizeShot('old-reference', scenario, packet, image), packet, ...image && { image }, camera: { eye, look, fovDeg }, renderHints };
}

export function runThreeWorldProof(options: ProofRunOptions = {}): readonly WorldProofResult[] {
  return PROOF_WORLDS.map(world => runWorldProof(world, options));
}

export { bleachingAndAgeState, coverAtSpot };

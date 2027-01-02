import { broken, failed, succeeded, unhandled, type Result } from '../../../core/result';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { seconds, steps, type Moment } from '../../../universe/time/clock';
import { QUADRUPED_BASE, ROPE_BASE, ROVER_BASE, SWIMMER_BASE, WINGED_FLYER_BASE } from '../../../makers/shared/motion/bases';
import { TAU, chance01, dcos, dsin, qEulerZyx, qMul, qTurn, vAdd, vLen, vScale, vSub, vUnit } from '../../../makers/shared/motion/det';
import { compileBody, type BodyRecord, type CompiledBody, type EnvironmentSpec } from '../../../makers/shared/motion/record';
import { boughBodyFromSkeleton } from '../../../makers/shared/motion/vary';
import type { LoopWay, MotionWay, PiecesWay } from '../../../makers/shared/motion/way';
import { makeWindField, type WindField } from '../../../makers/shared/motion/wind';
import type { ParticleSourceRecord } from '../../../makers/shared/particles/types';
import { PARTICLE_DESIGNS } from '../../../makers/shared/particles/designs';
import { validateParticleSource } from '../../../makers/shared/particles/validate';
import {
  coupledExhaustParticleSources,
  footfallParticleSources,
  rockFallParticleSources,
  waveSprayParticleSources,
  type MotionBirthContext,
} from '../../simulate/motion/births';
import type { ClothSpec } from '../../simulate/motion/cloth';
import { evaluateCoupledAt, type CoupledConvoySpec, type CoupledUnitSpec, type TrackSpline } from '../../simulate/motion/coupled';
import { evaluateBellPair, evaluateCrowdAt, evaluateCrowdPair, type BellSpec, type CrowdSpec } from '../../simulate/motion/crowd';
import { FlierDynamics, type FlierAct, type FlierSpec } from '../../simulate/motion/flier';
import { evaluatePieceAt, pieceContactEvents, rockFallSpecs, type FallingPieceSpec } from '../../simulate/motion/pieces';
import { WindWaveField } from '../../simulate/motion/plant';
import { chooseMotionLevel, poseBodyAt } from '../../simulate/motion/pose';
import type { MotionLevel } from '../../simulate/motion/reach';
import { MOTION_STEP_DT } from '../../simulate/motion/spring';
import { DEFAULT_WALKER_ORDER, WalkerDynamics, deerWalkerBuild, type WalkerFrame, type WalkerOrder } from '../../simulate/motion/walker';
import { evaluateWaterAt, type WaterSurfaceSpec } from '../../simulate/motion/water';
import { buildFlierSkinnedRecord, buildWalkerSkinnedRecord } from './mesh/articulation';
import {
  ALL_MOTION_PASSES,
  DEFAULT_MOTION_BUDGET,
  type ClothRenderRecord,
  type MotionAtmosphereSpec,
  type MotionLighting,
  type MotionPassSwitches,
  type MotionRenderFault,
  type MotionScene,
  type MotionWorkCounts,
  type ParticleRenderRecord,
  type PieceMeshTemplate,
  type PieceRenderRecord,
  type SkinnedMeshRecord,
  type StaticSurfaceRecord,
  type WaterRenderRecord,
} from './contract';
import {
  buildBellMesh,
  buildBodyMesh,
  buildFacetedPieceTemplate,
  buildGrassTuftsMesh,
  buildGroundPatchMesh,
  buildRailTrackMesh,
  buildStaticPoleMesh,
  type BodyPalette,
} from './mesh/builder';
import { summarizeMotionGrid, type MotionVectorSummary } from './overlay';
import { makeLookCamera, renderMotionReference } from './reference';

export const PROOF_SCENARIOS = ['herd', 'canopy-gale', 'coupled-rail', 'rock-fall'] as const;
export const FILM_SCENARIOS = ['walker', 'runner', 'flier', 'school', 'flock', 'bell', 'detail'] as const;
export const MOTION_SCENARIOS = [...PROOF_SCENARIOS, ...FILM_SCENARIOS] as const;
export type MotionScenarioName = (typeof MOTION_SCENARIOS)[number];

export interface ScenarioOptions {
  readonly seed?: number;
  readonly moment?: Moment;
  readonly width?: number;
  readonly height?: number;
  readonly shutterS?: number;
  readonly switches?: Partial<MotionPassSwitches>;
  readonly distanceScale?: number;
  readonly detailLevel?: MotionLevel;
}

export interface BuiltMotionScenario {
  readonly name: MotionScenarioName;
  readonly scene: MotionScene;
  readonly switches: MotionPassSwitches;
  readonly seed: number;
  readonly moment: Moment;
  readonly prevMoment: Moment;
  readonly shutterS: number;
  readonly levels: readonly MotionLevel[];
  readonly reasons: readonly string[];
  readonly particleSources: readonly ParticleSourceRecord[];
  readonly probeWorldNow: readonly Vec3[];
  readonly probeWorldPrev: readonly Vec3[];
}

export interface ScenarioMeasurement {
  readonly scenario: MotionScenarioName;
  readonly seed: number;
  readonly momentS: number;
  readonly shutterS: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly deterministic: boolean;
  readonly maxMotionErrorPx: number;
  readonly meanMotionErrorPx: number;
  readonly probeCount: number;
  readonly vectors: MotionVectorSummary;
  readonly counts: MotionWorkCounts;
  readonly lodLevels: readonly MotionLevel[];
  readonly particleSourceCount: number;
  readonly reasons: readonly string[];
}

// source: Earth clear-day Rayleigh-Mie sky (R/H = 750 Chapman airmass ratio, scaled for f32 sphere intersection at ground altitude, conservative albedo <= 0.95).
const EARTH_ATMOSPHERE: MotionAtmosphereSpec = {
  planetRadiusM: 60_000,
  scaleHeightM: 80,
  verticalTransmission: [0.94, 0.895, 0.77],
  verticalScatter: [0.046, 0.095, 0.235],
  asymmetryG: 0.24,
  horizonHazePerM: 0.0022,
};

const STUDIO_ATMOSPHERE: MotionAtmosphereSpec = {
  planetRadiusM: 60_000,
  scaleHeightM: 80,
  verticalTransmission: [0.945, 0.905, 0.8],
  verticalScatter: [0.048, 0.092, 0.21],
  asymmetryG: 0.14,
  horizonHazePerM: 0.0024,
};

const DAY_LIGHTING: MotionLighting = {
  sunDir: vUnit([0.48, -0.44, 0.76], [0.4, -0.4, 0.8]),
  sunIrradianceWm2: [8.8, 8.4, 7.6],
  skyRadianceWm2Sr: [0.85, 1.08, 1.38],
  groundBounceWm2Sr: [0.34, 0.38, 0.22],
  atmosphere: EARTH_ATMOSPHERE,
};

const STUDIO_GRID_LIGHTING: MotionLighting = {
  sunDir: vUnit([0.42, -0.38, 0.82], [0.4, -0.4, 0.8]),
  sunIrradianceWm2: [10.4, 10.2, 10.0],
  skyRadianceWm2Sr: [1.14, 1.32, 1.56],
  groundBounceWm2Sr: [0.84, 0.86, 0.88],
  atmosphere: STUDIO_ATMOSPHERE,
  gridCellM: 1,
};

// source: Jerlov (1976) coastal seawater diffuse attenuation (red absorbed ~4-6x faster than blue-green).
const UNDERWATER_LIGHTING: MotionLighting = {
  sunDir: vUnit([0.22, -0.18, 0.96], [0, 0, 1]),
  sunIrradianceWm2: [5.2, 7.8, 9.0],
  skyRadianceWm2Sr: [0.22, 0.66, 0.84],
  groundBounceWm2Sr: [0.22, 0.56, 0.68],
  underwaterAbsorptionPerM: [0.125, 0.036, 0.02],
  underwaterScatterWm2Sr: [0.16, 0.56, 0.74],
};

export function motionFaultText(fault: MotionRenderFault): string {
  switch (fault.kind) {
    case 'outside-law': return fault.says;
    case 'motion-limit': return `motion buffer ${fault.bytes} B exceeds limit ${fault.limitBytes} B`;
    case 'motion-device': return fault.message;
    default: return unhandled(fault);
  }
}

function mustCompile(record: BodyRecord): CompiledBody {
  const res = compileBody(record);
  if (!res.ok) broken(`motion scenario compile failed: ${res.error.kind}`);
  return res.value;
}

function makeBranchingBoughRecord(seed: number, scaleM: number): BodyRecord {
  const h = 3.2 * scaleM;
  const ends = new Float32Array([
    0, 0, 0, 0, 0, h * 0.48,
    0, 0, h * 0.48, 0.08 * scaleM, -0.05 * scaleM, h * 0.92,
    0, 0, h * 0.48, -0.95 * scaleM, 0.55 * scaleM, h * 0.84,
    -0.95 * scaleM, 0.55 * scaleM, h * 0.84, -1.65 * scaleM, 0.95 * scaleM, h * 1.12,
    0, 0, h * 0.48, 0.88 * scaleM, -0.62 * scaleM, h * 0.82,
    0.88 * scaleM, -0.62 * scaleM, h * 0.82, 1.55 * scaleM, -1.05 * scaleM, h * 1.08,
    0.08 * scaleM, -0.05 * scaleM, h * 0.92, 0.35 * scaleM, 0.75 * scaleM, h * 1.24,
    0.08 * scaleM, -0.05 * scaleM, h * 0.92, -0.45 * scaleM, -0.72 * scaleM, h * 1.2,
  ]);
  const radiiM = new Float32Array([
    0.16 * scaleM, 0.1 * scaleM, 0.072 * scaleM, 0.044 * scaleM,
    0.07 * scaleM, 0.042 * scaleM, 0.052 * scaleM, 0.048 * scaleM,
  ]);
  const built = boughBodyFromSkeleton(`bough-${seed}`, {
    levels: [{ errorM: 0.04, ends, radiiM }],
    leaves: new Float32Array(),
    crownM: [1.8 * scaleM, 1.8 * scaleM, h * 1.25],
  });
  if (!built.ok) broken(`motion scenario bough failed: ${built.error.kind}`);
  return built.value;
}

const FLAT_WHITE: Vec3 = [0.84, 0.85, 0.87];
const FLAT_MEADOW: Vec3 = [0.38, 0.48, 0.2];
const FLAT_SEABED: Vec3 = [0.45, 0.74, 0.72];
const FLAT_ROCK: Vec3 = [0.36, 0.32, 0.28];

function particleRecordsFrom(
  sources: readonly ParticleSourceRecord[],
  cameraOriginM: Vec3,
): ParticleRenderRecord[] {
  return sources.map((source, idx) => ({
    source,
    distanceToCameraM: Math.max(0.5, vLen(vSub(source.originM, cameraOriginM))),
    emitterId: 700 + idx,
  }));
}

function buildQuadrupedPalette(radialSides = 8, lengthRings = 3): BodyPalette {
  return {
    primary: [0.52, 0.39, 0.26],
    secondary: [0.34, 0.24, 0.16],
    belly: [0.76, 0.69, 0.56],
    extremity: [0.11, 0.09, 0.075],
    radialSides,
    lengthRings,
    roughness: 0.84,
  };
}

function addCrowdSkinned(
  skinned: SkinnedMeshRecord[],
  levels: MotionLevel[],
  probesNow: Vec3[],
  probesPrev: Vec3[],
  crowdSpec: CrowdSpec,
  baseRecord: BodyRecord,
  palette: BodyPalette,
  env: EnvironmentSpec,
  wind: WindField,
  moment: Moment,
  prevMoment: Moment,
  cameraOriginM: Vec3,
  focalPx: number,
  emitterOffset: number,
): { readonly nearCount: number; readonly midCount: number; readonly farCount: number; readonly centroidM: Vec3 } {
  const pairRes = evaluateCrowdPair(crowdSpec, moment, prevMoment);
  if (!pairRes.ok) broken(`motion scenario crowd failed: ${pairRes.error.kind}`);
  const nowMembers = pairRes.value.now.members;
  const prevMembers = pairRes.value.prev.members;
  const baseBody = mustCompile(baseRecord);
  const sharedGeom = buildBodyMesh(baseBody, palette);
  const wingSideByJoint = new Map<number, number>();
  const swimJoints = new Set<number>();
  for (const chain of baseBody.record.chains) {
    if (chain.role === 'wing') {
      for (const id of chain.joints) {
        const idx = baseBody.indexById.get(id);
        if (idx !== undefined) wingSideByJoint.set(idx, chain.side);
      }
    } else if (chain.role === 'swim') {
      for (const id of chain.joints) {
        const idx = baseBody.indexById.get(id);
        if (idx !== undefined && idx > 0) swimJoints.add(idx);
      }
    }
  }

  let nearCount = 0;
  let midCount = 0;
  let farCount = 0;
  let cx = 0, cy = 0, cz = 0;

  for (let i = 0; i < nowMembers.length; i++) {
    const mNow = nowMembers[i]!;
    const mPrev = prevMembers[i]!;
    cx += mNow.positionM[0];
    cy += mNow.positionM[1];
    cz += mNow.positionM[2];
    const distM = vLen(vSub(mNow.positionM, cameraOriginM));
    const choice = chooseMotionLevel(baseBody, distM, focalPx);
    levels.push(choice.level);
    if (choice.level === 'full') nearCount++;
    else if (choice.level === 'coarse') midCount++;
    else farCount++;

    if (crowdSpec.mode === 'herd') {
      const memberWay: LoopWay = {
        kind: 'loop',
        periodS: 18,
        phase0: (i * 0.083) % 1,
        knots: [
          { atM: [mNow.positionM[0] - 8, mNow.positionM[1]], share: 0 },
          { atM: [mNow.positionM[0] + 8, mNow.positionM[1] + 2], share: 0.5 },
          { atM: [mNow.positionM[0] - 8, mNow.positionM[1] + 4], share: 0.85 },
        ],
      };
      const poseNow = poseBodyAt(baseBody, memberWay, env, moment, { wind, distanceM: distM, focalPx });
      const posePrev = poseBodyAt(baseBody, memberWay, env, prevMoment, { wind, distanceM: distM, focalPx });
      skinned.push({
        id: `${crowdSpec.id}-${i}`,
        vertices: sharedGeom.vertices,
        indices: sharedGeom.indices,
        jointsNow: poseNow.engineJoints,
        jointsPrev: posePrev.engineJoints,
        emitterId: emitterOffset + i,
      });
      if (i < 4) {
        probesNow.push(poseNow.rootPosM);
        probesPrev.push(posePrev.rootPosM);
      }
      continue;
    }

    const scale = (crowdSpec.mode === 'school' ? 0.5 : 0.42) * mNow.sizeScale;
    const flapNow = crowdSpec.mode === 'flock' ? 0.74 * dsin(TAU * mNow.phase) * mNow.strokePower : TAU * mNow.phase;
    const flapPrev = crowdSpec.mode === 'flock' ? 0.74 * dsin(TAU * mPrev.phase) * mPrev.strokePower : TAU * mPrev.phase;
    const qNow = qEulerZyx(mNow.yawRad, mNow.pitchRad, mNow.rollRad);
    const qPrev = qEulerZyx(mPrev.yawRad, mPrev.pitchRad, mPrev.rollRad);
    const jNow = new Float32Array(baseBody.joints.length * 8);
    const jPrev = new Float32Array(baseBody.joints.length * 8);
    for (let j = 0; j < baseBody.joints.length; j++) {
      const cj = baseBody.joints[j]!;
      const wingSide = wingSideByJoint.get(j) ?? 0;
      const isSwimSeg = swimJoints.has(j);
      const localN = wingSide !== 0 ? qEulerZyx(0, 0, wingSide * flapNow) : isSwimSeg ? qEulerZyx(0.32 * dsin(flapNow + j * 0.8), 0, 0) : [0, 0, 0, 1] as const;
      const localP = wingSide !== 0 ? qEulerZyx(0, 0, wingSide * flapPrev) : isSwimSeg ? qEulerZyx(0.32 * dsin(flapPrev + j * 0.8), 0, 0) : [0, 0, 0, 1] as const;
      const wqN = qMul(qNow, localN);
      const wqP = qMul(qPrev, localP);
      const pivotN = vAdd(mNow.positionM, qTurn(vScale(cj.restWorldM, scale), qNow));
      const pivotP = vAdd(mPrev.positionM, qTurn(vScale(cj.restWorldM, scale), qPrev));
      const tN = vSub(pivotN, qTurn(vScale(cj.restWorldM, scale), wqN));
      const tP = vSub(pivotP, qTurn(vScale(cj.restWorldM, scale), wqP));
      const o = j * 8;
      jNow[o] = wqN[0]; jNow[o + 1] = wqN[1]; jNow[o + 2] = wqN[2]; jNow[o + 3] = wqN[3];
      jNow[o + 4] = tN[0]; jNow[o + 5] = tN[1]; jNow[o + 6] = tN[2]; jNow[o + 7] = scale;
      jPrev[o] = wqP[0]; jPrev[o + 1] = wqP[1]; jPrev[o + 2] = wqP[2]; jPrev[o + 3] = wqP[3];
      jPrev[o + 4] = tP[0]; jPrev[o + 5] = tP[1]; jPrev[o + 6] = tP[2]; jPrev[o + 7] = scale;
    }
    skinned.push({
      id: `${crowdSpec.id}-${i}`,
      vertices: sharedGeom.vertices,
      indices: sharedGeom.indices,
      jointsNow: jNow,
      jointsPrev: jPrev,
      emitterId: emitterOffset + i,
    });
    if (i < 6) {
      probesNow.push(mNow.positionM);
      probesPrev.push(mPrev.positionM);
    }
  }

  if (pairRes.value.now.hunterPosM && pairRes.value.prev.hunterPosM) {
    const hNow = pairRes.value.now.hunterPosM;
    const hPrev = pairRes.value.prev.hunterPosM;
    const hVel = crowdSpec.hunter?.velocityMps ?? [1, 0, 0];
    const hYaw = Math.atan2(hVel[1], hVel[0]);
    const hPitch = Math.atan2(hVel[2], Math.hypot(hVel[0], hVel[1]));
    const qH = qEulerZyx(hYaw, -hPitch, 0);
    const scale = crowdSpec.mode === 'school' ? 1.45 : 1.35;
    const jNow = new Float32Array(baseBody.joints.length * 8);
    const jPrev = new Float32Array(baseBody.joints.length * 8);
    for (let j = 0; j < baseBody.joints.length; j++) {
      const o = j * 8;
      jNow[o] = qH[0]; jNow[o + 1] = qH[1]; jNow[o + 2] = qH[2]; jNow[o + 3] = qH[3];
      jNow[o + 4] = hNow[0]; jNow[o + 5] = hNow[1]; jNow[o + 6] = hNow[2]; jNow[o + 7] = scale;
      jPrev[o] = qH[0]; jPrev[o + 1] = qH[1]; jPrev[o + 2] = qH[2]; jPrev[o + 3] = qH[3];
      jPrev[o + 4] = hPrev[0]; jPrev[o + 5] = hPrev[1]; jPrev[o + 6] = hPrev[2]; jPrev[o + 7] = scale;
    }
    const hunterGeom = buildBodyMesh(baseBody, {
      primary: [0.22, 0.34, 0.44],
      secondary: [0.12, 0.2, 0.28],
      belly: [0.8, 0.86, 0.9],
      radialSides: 8,
      lengthRings: 4,
      roughness: crowdSpec.mode === 'school' ? 0.14 : 0.65,
    });
    skinned.push({
      id: `${crowdSpec.id}-hunter`,
      vertices: hunterGeom.vertices,
      indices: hunterGeom.indices,
      jointsNow: jNow,
      jointsPrev: jPrev,
      emitterId: emitterOffset + nowMembers.length,
    });
    probesNow.push(hNow);
    probesPrev.push(hPrev);
  }

  const inv = 1 / Math.max(1, nowMembers.length);
  return { nearCount, midCount, farCount, centroidM: [cx * inv, cy * inv, cz * inv] };
}

export function buildMotionScenario(
  name: MotionScenarioName,
  options: ScenarioOptions = {},
): BuiltMotionScenario {
  const seed = options.seed ?? 42;
  const moment = options.moment ?? steps(5.2);
  const shutterS = Math.max(1 / 240, options.shutterS ?? 1 / 30);
  const prevMoment = moment - steps(shutterS);
  const width = options.width ?? 640;
  const height = options.height ?? 360;
  const switches: MotionPassSwitches = { ...ALL_MOTION_PASSES, ...(options.switches ?? {}) };
  const distScale = options.distanceScale ?? 1;

  const skinned: SkinnedMeshRecord[] = [];
  const cloths: ClothRenderRecord[] = [];
  const waters: WaterRenderRecord[] = [];
  const pieces: PieceRenderRecord[] = [];
  const statics: StaticSurfaceRecord[] = [];
  const levels: MotionLevel[] = [];
  const reasons: string[] = [];
  const probesNow: Vec3[] = [];
  const probesPrev: Vec3[] = [];
  let particleSources: ParticleSourceRecord[] = [];
  let lighting: MotionLighting = DAY_LIGHTING;
  let cameraNow = makeLookCamera([0, -6, 2.2], [0, 0, 1.0], width, height, 42);
  let cameraPrev = cameraNow;

  if (name === 'herd') {
    const groundHeightM = (xM: number, yM: number) => 0.12 * dsin(0.16 * xM) * dcos(0.14 * yM);
    const wind = makeWindField({ speedMps: 4.5, yawRad: 0.35, roughness: 0.12, seed });
    const env: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM, windSpeedMps: 4.5, windYawRad: 0.35, seed };
    const ctx: MotionBirthContext = { address: 'proof/herd', seed, gravityMps2: 9.81, fluidDensityKgM3: 1.225, wind, groundHeightAtOriginM: 0 };
    const herdSpec: CrowdSpec = {
      id: 'herd', mode: 'herd', count: 14, centerM: [-16, 0, 0], headingRad: 0.08, spreadM: [10, 6.5, 0.2],
      bodyLengthM: 1.4, bodyMassKg: 75, cruiseSpeedMps: 4.2, burstSpeedMps: 10.5, gravityMps2: 9.81, seed, groundHeightM,
    };
    const estX = -16 + 4.2 * seconds(moment);
    const camPos: Vec3 = [estX - 2.5 * distScale, -9.2 * distScale, 2.6 * distScale];
    cameraNow = makeLookCamera(camPos, [estX + 0.8, 0.6, 0.85], width, height, 40);
    cameraPrev = cameraNow;
    statics.push(
      buildGroundPatchMesh({ id: 'herd-ground', originM: [estX, 540, 0], widthM: 1800, lengthM: 1800, cols: 36, rows: 36, heightAt: groundHeightM, colorAt: () => FLAT_MEADOW, surfacePattern: 'meadow', roughness: 0.92 }),
      buildGrassTuftsMesh({ id: 'herd-grass', centerM: [estX, -1, 0], spanXM: 18, spanYM: 14, count: 160, seed: seed + 3, heightAt: groundHeightM }),
    );
    const summary = addCrowdSkinned(skinned, levels, probesNow, probesPrev, herdSpec, QUADRUPED_BASE, buildQuadrupedPalette(), env, wind, moment, prevMoment, camPos, cameraNow.projection.focalPx, 100);
    const quadBody = mustCompile(QUADRUPED_BASE);
    for (let i = 0; i < herdSpec.count && particleSources.length < 6; i++) {
      const mWay: LoopWay = {
        kind: 'loop', periodS: 14, phase0: (i * 0.083) % 1,
        knots: [{ atM: [estX - 6 + i * 0.7, -2 + (i % 4)], share: 0 }, { atM: [estX + 10 + i * 0.7, 2 + (i % 4)], share: 0.5 }, { atM: [estX + 2 + i * 0.7, 8 + (i % 4)], share: 0.85 }],
      };
      const pose = poseBodyAt(quadBody, mWay, env, moment, { wind });
      for (const src of footfallParticleSources(ctx, pose, moment, false)) {
        if (particleSources.length < 6) particleSources.push(src);
      }
    }
    reasons.push(`herd count=${herdSpec.count} speed=4.2 m/s lod(full=${summary.nearCount}, coarse=${summary.midCount}, mark=${summary.farCount}) particleSources=${particleSources.length}`);
  } else if (name === 'canopy-gale') {
    const groundHeightM = (xM: number, yM: number) => 0.08 * dsin(0.25 * xM + 0.2 * yM);
    const wind = makeWindField({ speedMps: 15.5, yawRad: 0.18, roughness: 0.28, canopyHeightM: 5, seed });
    const env: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM, windSpeedMps: 15.5, windYawRad: 0.18, seed };
    const windWaves = new WindWaveField(15.5, 0.18, 0.32, 0.55, seed);
    statics.push(
      buildGroundPatchMesh({ id: 'gale-ground', originM: [2, 540, 0], widthM: 1800, lengthM: 1800, cols: 32, rows: 32, heightAt: groundHeightM, colorAt: () => FLAT_MEADOW, surfacePattern: 'meadow', roughness: 0.92 }),
      buildGrassTuftsMesh({ id: 'gale-grass', centerM: [0, 0, 0], spanXM: 14, spanYM: 12, count: 160, seed: seed + 17, heightAt: groundHeightM, wind: windWaves, timeS: seconds(moment) }),
    );
    const camPos: Vec3 = [-7.8 * distScale, -9.2 * distScale, 3.0 * distScale];
    cameraNow = makeLookCamera(camPos, [0.4, 2.2, 2.2], width, height, 44);
    cameraPrev = cameraNow;
    const stemPalette: BodyPalette = { primary: [0.26, 0.17, 0.1], secondary: [0.18, 0.12, 0.07], belly: [0.22, 0.15, 0.09], foliage: [0.14, 0.3, 0.08], foliageClusters: 3, radialSides: 8, lengthRings: 4, roughness: 0.86 };
    const offsets: readonly [number, number, number][] = [
      [-3.0, -0.5, 1.05], [2.6, -0.4, 0.95], [0.4, 3.2, 1.15], [-4.8, 4.0, 0.92], [5.4, 4.6, 1.02],
      [-7.0, 12.5, 1.1], [0.8, 16.5, 1.0], [7.5, 19.5, 1.2], [2.0, 32.0, 1.15],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const [ox, oy, sc] = offsets[i]!;
      const body = mustCompile(makeBranchingBoughRecord(seed + i * 13, sc));
      const geom = buildBodyMesh(body, stemPalette);
      const way: MotionWay = { kind: 'still', atM: [ox, oy], yawRad: (i * 0.9) % TAU };
      const distM = vLen(vSub([ox, oy, 1.5], camPos));
      const poseNow = poseBodyAt(body, way, env, moment, { wind, distanceM: distM, focalPx: cameraNow.projection.focalPx });
      const posePrev = poseBodyAt(body, way, env, prevMoment, { wind, distanceM: distM, focalPx: cameraNow.projection.focalPx });
      levels.push(poseNow.level);
      skinned.push({ id: `stem-${i}`, vertices: geom.vertices, indices: geom.indices, jointsNow: poseNow.engineJoints, jointsPrev: posePrev.engineJoints, emitterId: 200 + i });
      if (i < 4) {
        probesNow.push(poseNow.joints.at(-1)!.worldEndM);
        probesPrev.push(posePrev.joints.at(-1)!.worldEndM);
      }
    }
    const ropeBody = mustCompile(ROPE_BASE);
    const ropeGeom = buildBodyMesh(ropeBody, { primary: [0.64, 0.54, 0.36], radialSides: 6, lengthRings: 3, roughness: 0.85 });
    const ropeWay: MotionWay = { kind: 'still', atM: [-1.4, -3.5], yawRad: 0.2 };
    const ropeNow = poseBodyAt(ropeBody, ropeWay, env, moment, { wind });
    const ropePrev = poseBodyAt(ropeBody, ropeWay, env, prevMoment, { wind });
    levels.push(ropeNow.level);
    skinned.push({ id: 'rope-0', vertices: ropeGeom.vertices, indices: ropeGeom.indices, jointsNow: ropeNow.engineJoints, jointsPrev: ropePrev.engineJoints, emitterId: 230 });

    statics.push(buildStaticPoleMesh('banner-mast', [-1.4, -3.5, groundHeightM(-1.4, -3.5)], 3.35, 0.055, [0.28, 0.2, 0.12]));
    const banner: ClothSpec = {
      id: 'gale-banner', originM: [-1.36, -3.5, 2.55], widthM: 2.6, heightM: 1.3, cols: 20, rows: 12,
      yawRad: 0.3, pinMode: 'left', arealMassKgM2: 0.14, bendingStiffnessNm: 0.008, dampingRatio: 0.14, seed: seed + 5,
    };
    cloths.push({ spec: banner, env, wind, albedo: [0.64, 0.11, 0.08], emitterId: 240 });

    const leafTemplate: PieceMeshTemplate = {
      positionsM: [[-0.08, 0, 0], [0, 0.045, 0.004], [0.09, 0, 0], [0, -0.045, 0.004]],
      normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]],
      indices: [0, 1, 2, 0, 2, 3],
    };
    for (let i = 0; i < 16; i++) {
      const releaseS = Math.max(0, seconds(moment) - (0.3 + 2.4 * chance01(seed, 'gale.leaf-t', i)));
      const leafSpec: FallingPieceSpec = {
        id: `leaf-${i}`, kind: 'leaf',
        originM: [-3 + 6 * chance01(seed, 'gale.leaf-x', i), -1 + 5 * chance01(seed, 'gale.leaf-y', i), 2.5 + 2.2 * chance01(seed, 'gale.leaf-z', i)],
        velocity0Mps: [0, 0, 0], radiusM: 0.05, arealMassKgM2: 0.09, restitution: 0.1, friction: 0.6,
        releaseMoment: steps(releaseS), seed: seed + 90 + i,
      };
      pieces.push({ spec: leafSpec, env, wind, albedo: [0.54, 0.5, 0.18], template: leafTemplate, emitterId: 250 + i });
    }
    const sandDesign = PARTICLE_DESIGNS['blowing-sand'];
    if (sandDesign) {
      const src: ParticleSourceRecord = {
        address: 'proof/canopy-gale/dust', seed: seed + 303, designId: sandDesign.id,
        epoch: moment - steps(4), durationS: null, peakRatePerS: 120, activeRateShare: 0.6,
        originM: [-3, -1, 0.4], fluidDensityKgM3: 1.225, gravityMps2: [0, 0, -9.81],
        parts: sandDesign.parts,
        wind: { referenceWindMps: wind.meanMps, gustAmplitudeMps: 4.2, roughnessLengthM: 0.08 },
        surface: { groundHeightAtOriginM: 0, groundSlopeX: 0, groundSlopeY: 0, waterLevelM: null },
      };
      if (validateParticleSource(src).ok) particleSources.push(src);
    }
    reasons.push(`canopy-gale wind=15.5 m/s stems=${offsets.length} cloth=${banner.cols}x${banner.rows} leaves=16 levels=[${levels.join(',')}]`);
  } else if (name === 'coupled-rail') {
    lighting = { ...DAY_LIGHTING, gridCellM: 2 };
    const track: TrackSpline = {
      id: 'main-curve', closed: true,
      knots: [
        { posM: [-26, -6, 0.08], bankRad: 0.04 }, { posM: [-8, -9, 0.08], bankRad: 0.06 }, { posM: [10, -4, 0.08], bankRad: 0.08 },
        { posM: [24, 8, 0.08], bankRad: 0.09 }, { posM: [18, 22, 0.08], bankRad: 0.07 }, { posM: [-4, 24, 0.08], bankRad: 0.05 },
        { posM: [-24, 14, 0.08], bankRad: 0.06 },
      ],
    };
    const wind = makeWindField({ speedMps: 3.5, yawRad: 0.8, roughness: 0.08, seed });
    const env: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM: () => 0, windSpeedMps: 3.5, windYawRad: 0.8, seed };
    const ctx: MotionBirthContext = { address: 'proof/coupled-rail', seed, gravityMps2: 9.81, fluidDensityKgM3: 1.225, wind, groundHeightAtOriginM: 0 };
    statics.push(
      buildGroundPatchMesh({ id: 'rail-bed', originM: [0, 540, 0], widthM: 1800, lengthM: 1800, cols: 24, rows: 24, heightAt: () => 0, colorAt: () => FLAT_MEADOW, surfacePattern: 'meadow', roughness: 0.92 }),
      buildRailTrackMesh('steel-track', track, 1.15, 160),
    );
    const unitBody = mustCompile(ROVER_BASE);
    const units: CoupledUnitSpec[] = Array.from({ length: 5 }, (_, idx) => ({
      id: `car-${idx}`,
      body: unitBody,
      lengthM: 2.8,
      wheelRadiusM: 0.24,
      bogieSpanM: 1.44,
      gapM: 0.55,
    }));
    const convoySpec: CoupledConvoySpec = {
      id: 'express', track, units, startArcM: 4, speedMps: 11.5, originMoment: 0n,
    };
    const nowRes = evaluateCoupledAt(convoySpec, env, moment);
    const prevRes = evaluateCoupledAt(convoySpec, env, prevMoment);
    if (!nowRes.ok) broken(`motion scenario convoy failed: ${nowRes.error.kind}`);
    if (!prevRes.ok) broken(`motion scenario convoy failed: ${prevRes.error.kind}`);
    const lead = nowRes.value.units[0]!;
    const camPos: Vec3 = [lead.pose.rootPosM[0] + 6.8 * distScale, lead.pose.rootPosM[1] - 9.8 * distScale, 3.2 * distScale];
    cameraNow = makeLookCamera(camPos, [lead.pose.rootPosM[0] - 3.6, lead.pose.rootPosM[1] + 0.4, 0.9], width, height, 40);
    cameraPrev = cameraNow;
    const locoPal: BodyPalette = { primary: [0.09, 0.28, 0.16], secondary: [0.86, 0.8, 0.64], belly: [0.12, 0.13, 0.15], extremity: [0.16, 0.17, 0.19], radialSides: 12, lengthRings: 4, carriageCoach: true, leadCoach: true };
    const carPal: BodyPalette = { primary: [0.48, 0.14, 0.12], secondary: [0.86, 0.8, 0.64], belly: [0.12, 0.13, 0.15], extremity: [0.16, 0.17, 0.19], radialSides: 12, lengthRings: 4, carriageCoach: true };
    const locoGeom = buildBodyMesh(unitBody, locoPal);
    const carGeom = buildBodyMesh(unitBody, carPal);
    for (let i = 0; i < nowRes.value.units.length; i++) {
      const uN = nowRes.value.units[i]!;
      const uP = prevRes.value.units[i]!;
      levels.push(uN.pose.level);
      const geom = i === 0 ? locoGeom : carGeom;
      skinned.push({ id: `carriage-${i}`, vertices: geom.vertices, indices: geom.indices, jointsNow: uN.pose.engineJoints, jointsPrev: uP.pose.engineJoints, emitterId: 300 + i });
      probesNow.push(uN.pose.rootPosM);
      probesPrev.push(uP.pose.rootPosM);
    }
    particleSources = [...coupledExhaustParticleSources(ctx, nowRes.value)];
    reasons.push(`coupled-rail units=${units.length} speed=11.5 m/s leadArc=${lead.arcM.toFixed(1)} m wheelSpinRad=${lead.wheelSpinRad.toFixed(2)} rad`);
  } else if (name === 'rock-fall') {
    const slopeTan = 0.42;
    const slopeNormal = vUnit([slopeTan, 0, 1], [0, 0, 1]);
    const slopeOrigin: Vec3 = [0, 0, 0];
    const groundHeightM = (xM: number, yM: number) => {
      const base = -slopeTan * xM;
      const ridge = 0.34 * dsin(0.28 * yM + 0.15 * xM) + 0.18 * dcos(0.55 * yM - 0.32 * xM) + 0.1 * dsin(1.1 * xM + 0.9 * yM);
      return Math.max(-1.4, base + ridge * Math.max(0.2, Math.min(1, (-xM + 2.5) / 6)));
    };
    const wind = makeWindField({ speedMps: 6.5, yawRad: 0.2, roughness: 0.16, seed });
    const env: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM, windSpeedMps: 6.5, windYawRad: 0.2, seed };
    const ctx: MotionBirthContext = { address: 'proof/rock-fall', seed, gravityMps2: 9.81, fluidDensityKgM3: 1.225, wind, groundHeightAtOriginM: 0, waterLevelM: -0.25 };
    statics.push(buildGroundPatchMesh({ id: 'rock-slope', originM: [-14, 18, 0], widthM: 64, lengthM: 96, cols: 56, rows: 56, heightAt: groundHeightM, colorAt: () => FLAT_ROCK, surfacePattern: 'rock', roughness: 0.9 }));
    const rocksRes = rockFallSpecs({
      id: 'rockfall', count: 18, ridgeOriginM: [-7.5, 0, 4.9], ridgeSpanM: [1.8, 5.4, 0.9],
      slopeNormal, slopeOriginM: slopeOrigin, releaseMoment: moment - steps(1.65), releaseSpreadS: 0.45,
      radiusRangeM: [0.22, 0.56], restitution: 0.44, friction: 0.52, seed,
    });
    if (!rocksRes.ok) broken(`motion scenario rockfall failed: ${rocksRes.error.kind}`);
    const rocks = rocksRes.value;
    const allEvents = rocks.flatMap(spec => {
      const evRes = pieceContactEvents(spec, env, moment + steps(1.2));
      return evRes.ok ? evRes.value : [];
    });
    const activeEvents = allEvents.filter(e => Math.abs(seconds(moment - e.moment)) < 0.9);
    particleSources = [...rockFallParticleSources(ctx, activeEvents.slice(0, 8))];
    for (let i = 0; i < rocks.length; i++) {
      const spec = rocks[i]!;
      const tmpl = buildFacetedPieceTemplate(spec.seed);
      const shade = 0.18 + 0.14 * chance01(spec.seed, 'rock.col', i);
      pieces.push({ spec, env, wind, albedo: [shade * 1.14, shade * 1.0, shade * 0.86], template: tmpl, emitterId: 400 + i });
      const stN = evaluatePieceAt(spec, env, wind, moment);
      const stP = evaluatePieceAt(spec, env, wind, prevMoment);
      if (stN.ok && stP.ok && i < 6) {
        probesNow.push(stN.value.positionM);
        probesPrev.push(stP.value.positionM);
      }
    }
    const basin: WaterSurfaceSpec = {
      id: 'basin', originM: [120, 120, -0.25], widthM: 260, lengthM: 420, cols: 44, rows: 44,
      depthM: 5.5, windSpeedMps: 11.5, windYawRad: 0.35, fetchM: 900, gravityMps2: 9.81, seed: seed + 19,
    };
    const waterState = evaluateWaterAt(basin, moment);
    if (waterState.ok) {
      levels.push(waterState.value.level);
      particleSources.push(...waveSprayParticleSources(ctx, waterState.value, moment, 4));
    }
    waters.push({ spec: basin, albedo: [0.025, 0.16, 0.24], foamAlbedo: [0.84, 0.9, 0.95], emitterId: 450 });
    cameraNow = makeLookCamera([-1 * distScale, -13.5 * distScale, 4.2 * distScale], [0.8, 0, 1.0], width, height, 44);
    cameraPrev = cameraNow;
    reasons.push(`rock-fall pieces=${rocks.length} impacts=${allEvents.length} activeEjectaSources=${particleSources.length} waterWaves=${waterState.ok ? waterState.value.activeWaves : 0}`);
  } else if (name === 'walker' || name === 'runner') {
    const isRunner = name === 'runner';
    const groundHeightM = (xM: number, yM: number) => 0.04 * dsin(xM * 0.75) * dcos(yM * 0.55 + 0.8);
    const wind = makeWindField({ speedMps: isRunner ? 3.5 : 2.0, yawRad: 0.3, roughness: 0.1, seed });
    const env: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM, windSpeedMps: isRunner ? 3.5 : 2.0, windYawRad: 0.3, seed };
    const rawNowS = seconds(moment);
    const rawPrevS = seconds(prevMoment);
    const cycleS = 14;
    const simNowS = rawNowS >= 0 && rawNowS <= cycleS ? rawNowS : ((rawNowS % cycleS) + cycleS) % cycleS;
    const simPrevS = Math.max(0, simNowS - Math.max(1 / 240, rawNowS - rawPrevS));
    const build = deerWalkerBuild(0.95, 64);
    const orderAt = (t: number): WalkerOrder => {
      if (isRunner) {
        if (t < 1.0) return { ...DEFAULT_WALKER_ORDER, graze: 1 };
        if (t < 1.75) return { ...DEFAULT_WALKER_ORDER, alert: 1 };
        return { ...DEFAULT_WALKER_ORDER, speedMps: 10.5, hurry: 1, alert: 0.7 };
      }
      if (t < 0.8) return DEFAULT_WALKER_ORDER;
      if (t < 5.2) return { ...DEFAULT_WALKER_ORDER, speedMps: 1.15 };
      if (t < 11.2) return { ...DEFAULT_WALKER_ORDER, graze: 1 };
      return DEFAULT_WALKER_ORDER;
    };
    const walker = new WalkerDynamics(build, seed, 9.81, 0, 0, 0, groundHeightM);
    const warmS = 2.0;
    walker.run(warmS, groundHeightM, () => ({ ...DEFAULT_WALKER_ORDER, graze: isRunner ? 1 : 0 }));
    walker.run(warmS + simPrevS + MOTION_STEP_DT, groundHeightM, t => orderAt(t - warmS));
    const framePrev = walker.frame(warmS + simPrevS);
    walker.run(warmS + simNowS + MOTION_STEP_DT, groundHeightM, t => orderAt(t - warmS));
    const frameNow = walker.frame(warmS + simNowS);

    levels.push('full');
    const deerRecord = buildWalkerSkinnedRecord(name, build, frameNow, framePrev, {
      coatTop: [0.49, 0.31, 0.17],
      coatDark: [0.32, 0.19, 0.1],
      coatBelly: [0.7, 0.58, 0.42],
      rumpPatch: [0.95, 0.93, 0.88],
      hoofDown: [0.11, 0.09, 0.075],
      hoofAir: [0.11, 0.09, 0.075],
      radialSides: 14,
      roughness: 0.82,
    }, 500);
    skinned.push(deerRecord);
    probesNow.push(frameNow.trunkM, ...(frameNow.feet[0] ? [frameNow.feet[0].posM] : []));
    probesPrev.push(framePrev.trunkM, ...(framePrev.feet[0] ? [framePrev.feet[0].posM] : []));
    const center = frameNow.trunkM;
    const windWaves = new WindWaveField(isRunner ? 3.5 : 2.0, 0.3, 0.2, 0.2, seed);
    statics.push(
      buildGroundPatchMesh({ id: `${name}-meadow`, originM: [center[0], center[1] + 540, 0], widthM: 1800, lengthM: 1800, cols: 40, rows: 40, heightAt: groundHeightM, colorAt: () => FLAT_MEADOW, surfacePattern: 'meadow', roughness: 0.92 }),
      buildGrassTuftsMesh({ id: `${name}-tufts`, centerM: [center[0], center[1] - 0.3, 0], spanXM: 8.5, spanYM: 6.5, count: 280, seed: seed + 11, heightAt: groundHeightM, wind: windWaves, timeS: simNowS }),
    );
    const sideDist = (isRunner ? 4.3 : 3.5) * distScale;
    cameraNow = makeLookCamera([center[0] + 0.55, center[1] - sideDist, center[2] + 0.32], [center[0] + 0.15, center[1], center[2] - 0.06], width, height, 34);
    cameraPrev = cameraNow;
    if (isRunner) {
      const quadBody = mustCompile(QUADRUPED_BASE);
      const runWay: PiecesWay = { kind: 'pieces', originMoment: 0n, waypoints: [{ atS: 0, posM: [-40, 0] }, { atS: 20, posM: [176, 0] }] };
      const poseForDust = poseBodyAt(quadBody, runWay, env, moment, { wind });
      const ctx: MotionBirthContext = { address: 'film/runner', seed, gravityMps2: 9.81, fluidDensityKgM3: 1.225, wind, groundHeightAtOriginM: 0 };
      particleSources = [...footfallParticleSources(ctx, poseForDust, moment, false)];
    }
    const gNow = walker.gait(walker.speedMps);
    reasons.push(`${name} speed=${walker.speedMps.toFixed(2)} m/s froude=${gNow.froude.toFixed(2)} stride=${gNow.strideM.toFixed(2)} m`);
  } else if (name === 'flier') {
    lighting = { ...STUDIO_GRID_LIGHTING, gridCellM: 0.5 };
    // source: rosse_motion film/src/tests_film.rs crow & bird_film script.
    const flierSpec: FlierSpec = { massKg: 0.5, spanM: 0.95, areaM2: 0.14, legM: 0.14, glide: 0.35, bounds: false, soft: 0.08, skin: false };
    const air = { gravityMps2: 9.81, airDensityKgM3: 1.225 };
    const rawNowS = seconds(moment);
    const rawPrevS = seconds(prevMoment);
    const cycleS = 11;
    const simNowS = rawNowS >= 0 && rawNowS <= cycleS ? rawNowS : ((rawNowS % cycleS) + cycleS) % cycleS;
    const simPrevS = Math.max(0, simNowS - Math.max(1 / 240, rawNowS - rawPrevS));
    const actAt = (t: number): FlierAct => {
      if (t < 1.0) return { kind: 'stand' };
      if (t < 3.0) return { kind: 'up' };
      if (t < 6.5) return { kind: 'to', targetM: [60, 60, 5], speedMps: 10.0 };
      return { kind: 'land', targetM: [40, 29, 0] };
    };
    const bird = new FlierDynamics(flierSpec, air, seed, [0, 0, 0], 0);
    bird.run(simPrevS + MOTION_STEP_DT, actAt);
    const posePrev = bird.frame(simPrevS);
    bird.run(simNowS + MOTION_STEP_DT, actAt);
    const poseNow = bird.frame(simNowS);
    levels.push('full');
    const birdRecord = buildFlierSkinnedRecord('flier-body', flierSpec, poseNow, posePrev, {
      bodyTop: [0.24, 0.27, 0.33],
      bodyBelly: [0.38, 0.41, 0.48],
      wingTip: [0.17, 0.2, 0.25],
      beak: [0.84, 0.56, 0.16],
      legs: [0.74, 0.46, 0.16],
      roughness: 0.62,
    }, 520);
    skinned.push(birdRecord);
    probesNow.push(poseNow.posM);
    probesPrev.push(posePrev.posM);
    const c = poseNow.posM;
    statics.push(buildGroundPatchMesh({ id: 'flier-grid', originM: [c[0], c[1], 0], widthM: 600, lengthM: 600, cols: 16, rows: 16, heightAt: () => 0, colorAt: () => FLAT_WHITE, surfacePattern: 'grid', roughness: 0.88 }));
    cameraNow = makeLookCamera(
      [c[0] + 0.55 * distScale, c[1] - 1.85 * distScale, Math.max(0.32, c[2] + 0.32)],
      [c[0], c[1], c[2]],
      width, height, 34,
    );
    cameraPrev = cameraNow;
    reasons.push(`flier speed=${vLen(poseNow.velMps).toFixed(2)} m/s wingPower=${poseNow.power.toFixed(2)} altitude=${c[2].toFixed(2)} m`);
  } else if (name === 'school') {
    lighting = UNDERWATER_LIGHTING;
    const wind = makeWindField({ speedMps: 0.5, yawRad: 0, roughness: 0.05, seed });
    const env: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1025, groundHeightM: () => 0, windSpeedMps: 0.5, windYawRad: 0, seed };
    const schoolSpeed = 0.85;
    const passSec = 4.6;
    const passX = schoolSpeed * passSec;
    const schoolSpec: CrowdSpec = {
      id: 'school', mode: 'school', count: 300, centerM: [0, 3.5, 1.55], headingRad: 0, spreadM: [2.4, 1.7, 0.95],
      bodyLengthM: 0.24, cruiseSpeedMps: schoolSpeed, burstSpeedMps: 3.1, gravityMps2: 9.81, seed,
      hunter: { originM: [passX - 4.2, 3.5, 1.48], velocityMps: [3.2, 0.1, 0.0], startMoment: steps(passSec - 1.3), fearRadiusM: 1.55 },
    };
    const estCenterX = schoolSpeed * seconds(moment);
    const camPos: Vec3 = [estCenterX, -4.4 * distScale, 1.95];
    cameraNow = makeLookCamera(camPos, [estCenterX + 0.2, 3.5, 1.45], width, height, 46);
    cameraPrev = cameraNow;
    statics.push(buildGroundPatchMesh({ id: 'seabed', originM: [estCenterX, 8, 0], widthM: 90, lengthM: 90, cols: 28, rows: 28, heightAt: (x, y) => 0.05 * dsin(0.8 * x) * dcos(0.7 * y), colorAt: () => FLAT_SEABED, surfacePattern: 'seabed', roughness: 0.88 }));
    const fishPalette: BodyPalette = { primary: [0.14, 0.24, 0.32], secondary: [0.09, 0.17, 0.24], belly: [0.78, 0.84, 0.88], radialSides: 5, lengthRings: 2, roughness: 0.14 };
    const summary = addCrowdSkinned(skinned, levels, probesNow, probesPrev, schoolSpec, SWIMMER_BASE, fishPalette, env, wind, moment, prevMoment, camPos, cameraNow.projection.focalPx, 600);
    reasons.push(`school members=${schoolSpec.count} hunter=1 lod(full=${summary.nearCount}, coarse=${summary.midCount}, mark=${summary.farCount})`);
  } else if (name === 'flock') {
    lighting = { ...STUDIO_GRID_LIGHTING, gridCellM: 5.0 };
    const wind = makeWindField({ speedMps: 4.0, yawRad: 0.25, roughness: 0.12, seed });
    const env: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM: () => 0, windSpeedMps: 4.0, windYawRad: 0.25, seed };
    // source: rosse_motion film/src/odd.rs flock — 220 birds wheeling at R = 32 m, z = 22 m, hawk stooping at 20 m/s.
    const orbitR = 32.0;
    const flockSpeed = 12.0;
    const passSec = 4.6;
    const baseFlockSpec: CrowdSpec = {
      id: 'flock', mode: 'flock', count: 220, centerM: [0, 0, 22.0], headingRad: 0, spreadM: [10.0, 8.0, 4.5],
      bodyLengthM: 0.4, bodyMassKg: 0.25, wingSpanM: 0.65, wingAreaM2: 0.068, cruiseSpeedMps: flockSpeed, burstSpeedMps: 17.0,
      gravityMps2: 9.81, seed, orbitRadiusM: orbitR,
    };
    const aimRes = evaluateCrowdAt(baseFlockSpec, steps(passSec));
    let strikeCenter: Vec3 = [orbitR * dcos((flockSpeed * passSec) / orbitR), orbitR * dsin((flockSpeed * passSec) / orbitR), 22.0];
    if (aimRes.ok && aimRes.value.members.length > 0) {
      const nM = aimRes.value.members.length;
      strikeCenter = [
        aimRes.value.members.reduce((a, m) => a + m.positionM[0], 0) / nM,
        aimRes.value.members.reduce((a, m) => a + m.positionM[1], 0) / nM,
        aimRes.value.members.reduce((a, m) => a + m.positionM[2], 0) / nM,
      ];
    }
    const hawkDir = vUnit([-0.75, -0.55, -0.35], [-1, 0, 0]);
    const hawkVel = vScale(hawkDir, 20.0);
    const flockSpec: CrowdSpec = {
      ...baseFlockSpec,
      hunter: { originM: vSub(strikeCenter, vScale(hawkVel, 0.7)), velocityMps: hawkVel, startMoment: steps(passSec - 0.7), fearRadiusM: 5.0 },
    };
    const estAng = (flockSpeed * seconds(moment)) / orbitR;
    const estCenter: Vec3 = [orbitR * dcos(estAng), orbitR * dsin(estAng), 22.0];
    const estInward = vUnit([-estCenter[0], -estCenter[1], 0], [0, -1, 0]);
    const estCamPos: Vec3 = [estCenter[0] + estInward[0] * 21.0 * distScale, estCenter[1] + estInward[1] * 21.0 * distScale, estCenter[2] + 3.0];
    cameraNow = makeLookCamera(estCamPos, estCenter, width, height, 44);
    const birdPal: BodyPalette = { primary: [0.22, 0.24, 0.29], secondary: [0.15, 0.17, 0.21], belly: [0.42, 0.45, 0.5], radialSides: 4, lengthRings: 1, roughness: 0.68 };
    const summary = addCrowdSkinned(skinned, levels, probesNow, probesPrev, flockSpec, WINGED_FLYER_BASE, birdPal, env, wind, moment, prevMoment, estCamPos, cameraNow.projection.focalPx, 1000);
    const c = summary.centroidM;
    const inward = vUnit([-c[0], -c[1], 0], [0, -1, 0]);
    cameraNow = makeLookCamera([c[0] + inward[0] * 21.0 * distScale, c[1] + inward[1] * 21.0 * distScale, c[2] + 3.0], c, width, height, 44);
    cameraPrev = cameraNow;
    statics.push(buildGroundPatchMesh({ id: 'flock-grid', originM: [c[0], c[1], 0], widthM: 360, lengthM: 360, cols: 16, rows: 16, heightAt: () => 0, colorAt: () => FLAT_WHITE, surfacePattern: 'grid', roughness: 0.88 }));
    reasons.push(`flock members=${flockSpec.count} hunter=1 lod(full=${summary.nearCount}, coarse=${summary.midCount}, mark=${summary.farCount})`);
  } else if (name === 'bell') {
    lighting = UNDERWATER_LIGHTING;
    statics.push(buildGroundPatchMesh({ id: 'bell-seabed', originM: [0, 3, 0], widthM: 40, lengthM: 40, cols: 24, rows: 24, heightAt: (x, y) => 0.04 * dsin(1.2 * x) * dcos(1.1 * y), colorAt: () => FLAT_SEABED, surfacePattern: 'seabed' }));
    const bellSpec: BellSpec = {
      id: 'bell-42cm', originM: [0, 0, 0.92], upDir: [0, 0, 1], widthM: 0.42, fineness: 0.52,
      fluidDensityKgM3: 1025, tentacleCount: 18, tentacleLengthM: 0.62, tentacleSegments: 14, seed,
    };
    const bellPairRes = evaluateBellPair(bellSpec, moment, prevMoment);
    if (!bellPairRes.ok) broken(`motion scenario bell failed: ${bellPairRes.error.kind}`);
    const bellNow = bellPairRes.value.now;
    const bellPrev = bellPairRes.value.prev;
    const mesh = buildBellMesh(bellNow, bellPrev, [0.82, 0.56, 0.76], [0.9, 0.64, 0.74], 28);
    levels.push('full');
    skinned.push({ id: 'bell', vertices: mesh.vertices, indices: mesh.indices, jointsNow: mesh.jointsNow, jointsPrev: mesh.jointsPrev, emitterId: 1300, translucent: true });
    probesNow.push(bellNow.positionM);
    probesPrev.push(bellPrev.positionM);
    cameraNow = makeLookCamera([0.08, -1.24 * distScale, bellNow.positionM[2] + 0.06], [bellNow.positionM[0], bellNow.positionM[1], bellNow.positionM[2] - 0.14], width, height, 42);
    cameraPrev = cameraNow;
    reasons.push(`bell width=0.42 m phase=${bellNow.phase.toFixed(3)} contraction=${bellNow.contraction.toFixed(3)} tentacles=${bellNow.tentacles.length}`);
  } else {
    lighting = { ...STUDIO_GRID_LIGHTING, gridCellM: 0.5 };
    const build = deerWalkerBuild(0.95, 64);
    const flatLand = () => 0;
    const rawNowS = seconds(moment);
    const rawPrevS = seconds(prevMoment);
    const cycleS = 14;
    const simNowS = rawNowS >= 0 && rawNowS <= cycleS ? rawNowS : ((rawNowS % cycleS) + cycleS) % cycleS;
    const simPrevS = Math.max(0, simNowS - Math.max(1 / 240, rawNowS - rawPrevS));
    const walkOrder = (): WalkerOrder => ({ ...DEFAULT_WALKER_ORDER, speedMps: 1.35 });
    const walker = new WalkerDynamics(build, seed, 9.81, 0, 0, 0, flatLand);
    const warmS = 2.0;
    walker.run(warmS + simPrevS + MOTION_STEP_DT, flatLand, walkOrder);
    let framePrev: WalkerFrame = walker.frame(warmS + simPrevS);
    const markPrev = walker.mark(0);
    walker.run(warmS + simNowS + MOTION_STEP_DT, flatLand, walkOrder);
    let frameNow: WalkerFrame = walker.frame(warmS + simNowS);
    const markNow = walker.mark(0);

    const center = frameNow.trunkM;
    // source: rosse_motion film/src/tests_film.rs detail_film — fov 30 deg, low eye offset [0.1 d, -d, 0.12 d].
    const dCam = 3.0 * distScale;
    const camPos: Vec3 = [center[0] + 0.1 * dCam, center[1] - dCam, 0.55 + 0.12 * dCam];
    cameraNow = makeLookCamera(camPos, [center[0], center[1], 0.55], width, height, 30);
    cameraPrev = cameraNow;
    const distM = vLen(vSub([center[0], center[1], 0.55], camPos));
    const level: MotionLevel = options.detailLevel ?? (distM < 12 ? 'full' : distM < 45 ? 'coarse' : 'mark');
    if (level !== 'full') {
      const plainWalker = new WalkerDynamics(build, seed, 9.81, 0, 0, 0, flatLand);
      framePrev = plainWalker.plain(markPrev, flatLand);
      frameNow = plainWalker.plain(markNow, flatLand);
    }
    levels.push(level);
    const clayRecord = buildWalkerSkinnedRecord('detail-body', build, frameNow, framePrev, {
      coatTop: [0.68, 0.5, 0.35],
      coatDark: [0.6, 0.42, 0.28],
      coatBelly: [0.68, 0.5, 0.35],
      hoofDown: [0.84, 0.14, 0.08],
      hoofAir: [0.16, 0.36, 0.82],
      clayMode: true,
      radialSides: level === 'mark' ? 8 : 12,
      roughness: 0.72,
    }, 1400);
    skinned.push(clayRecord);
    probesNow.push(frameNow.trunkM);
    probesPrev.push(framePrev.trunkM);
    statics.push(buildGroundPatchMesh({ id: 'detail-grid', originM: [center[0], center[1] + 540, 0], widthM: 1800, lengthM: 1800, cols: 16, rows: 16, heightAt: () => 0, colorAt: () => FLAT_WHITE, surfacePattern: 'grid', roughness: 0.88 }));
    reasons.push(`detail level=${level} distanceM=${distM.toFixed(2)} m speed=${walker.speedMps.toFixed(2)} m/s`);
  }

  const particleRecords = particleRecordsFrom(particleSources, cameraNow.originM);
  const scene: MotionScene = {
    moment,
    prevMoment,
    camera: { now: cameraNow, prev: cameraPrev, shutterS },
    lighting,
    skinned,
    cloths,
    waters,
    pieces,
    particles: particleRecords,
    statics,
  };

  return { name, scene, switches, seed, moment, prevMoment, shutterS, levels, reasons, particleSources, probeWorldNow: probesNow, probeWorldPrev: probesPrev };
}

export function measureMotionScenario(
  name: MotionScenarioName,
  options: ScenarioOptions = {},
): Result<ScenarioMeasurement, MotionRenderFault> {
  const built = buildMotionScenario(name, options);
  const rendered = renderMotionReference(built.scene, built.switches, DEFAULT_MOTION_BUDGET);
  if (!rendered.ok) return rendered;
  const jumped = buildMotionScenario(name, { ...options, moment: built.moment + steps(1000) });
  const jumpedRender = renderMotionReference(jumped.scene, jumped.switches, DEFAULT_MOTION_BUDGET);
  if (!jumpedRender.ok) return jumpedRender;
  const returned = buildMotionScenario(name, options);
  const returnedRender = renderMotionReference(returned.scene, returned.switches, DEFAULT_MOTION_BUDGET);
  if (!returnedRender.ok) return returnedRender;

  const hitA = rendered.value.output.surfaceHits.data;
  const hitB = returnedRender.value.output.surfaceHits.data;
  let deterministic = hitA.length === hitB.length;
  if (deterministic) {
    for (let i = 0; i < hitA.length; i++) {
      if (hitA[i] !== hitB[i]) { deterministic = false; break; }
    }
  }

  const { camera } = built.scene;
  const { width, height, focalPx } = camera.now.projection;
  const prevFocalPx = camera.prev.projection.focalPx;
  const { surfaceHits } = rendered.value.output;
  let maxErr = 0;
  let sumErr = 0;
  let probeCount = 0;
  const flagsView = new Uint32Array(surfaceHits.data.buffer);
  const { deformedVerts, tiles, packed } = rendered.value.deformed;
  const stridePx = Math.max(1, Math.floor((width * height) / 640));

  for (let pix = 0; pix < width * height && probeCount < 64; pix += stridePx) {
    const o = pix * 16;
    const distM = surfaceHits.data[o]!;
    if (!(distM > 0 && distM < 1e37) || (flagsView[o + 7]! & 1) === 0) continue;
    const mvX = surfaceHits.data[o + 1]!, mvY = surfaceHits.data[o + 2]!;
    if (Math.hypot(mvX, mvY) < 0.05) continue;
    const px = pix % width;
    const py = Math.floor(pix / width);
    const tx = Math.floor(px / tiles.tilePx);
    const ty = Math.floor(py / tiles.tilePx);
    const tileIdx = ty * tiles.tilesX + tx;
    const start = tiles.tileData[4 * tileIdx + 1]!;
    const count = tiles.tileData[4 * tileIdx + 2]!;
    const ray = vUnit([px + 0.5 - 0.5 * width, py + 0.5 - 0.5 * height, focalPx], [0, 0, 1]);

    let bestDist = 1e38;
    let bestTri = -1;
    let b0 = 0, b1 = 0, b2 = 0;
    for (let k = 0; k < count; k++) {
      const tri = tiles.tileData[start + k]!;
      const v0 = 16 * packed.triangles[4 * tri]!;
      const v1 = 16 * packed.triangles[4 * tri + 1]!;
      const v2 = 16 * packed.triangles[4 * tri + 2]!;
      const ax = deformedVerts[v0]!, ay = deformedVerts[v0 + 1]!, az = deformedVerts[v0 + 2]!;
      const e1x = deformedVerts[v1]! - ax, e1y = deformedVerts[v1 + 1]! - ay, e1z = deformedVerts[v1 + 2]! - az;
      const e2x = deformedVerts[v2]! - ax, e2y = deformedVerts[v2 + 1]! - ay, e2z = deformedVerts[v2 + 2]! - az;
      const pxV = ray[1] * e2z - ray[2] * e2y;
      const pyV = ray[2] * e2x - ray[0] * e2z;
      const pzV = ray[0] * e2y - ray[1] * e2x;
      const det = e1x * pxV + e1y * pyV + e1z * pzV;
      if (Math.abs(det) < 1e-12) continue;
      const inv = 1 / det;
      const u = (-ax * pxV - ay * pyV - az * pzV) * inv;
      if (u < 0 || u > 1) continue;
      const qx = -ay * e1z + az * e1y;
      const qy = -az * e1x + ax * e1z;
      const qz = -ax * e1y + ay * e1x;
      const v = (ray[0] * qx + ray[1] * qy + ray[2] * qz) * inv;
      if (v < 0 || u + v > 1) continue;
      const dHit = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (dHit > 1e-4 && dHit < bestDist) {
        bestDist = dHit;
        bestTri = tri;
        b0 = 1 - u - v;
        b1 = u;
        b2 = v;
      }
    }
    if (bestTri < 0) continue;
    const v0 = 16 * packed.triangles[4 * bestTri]!;
    const v1 = 16 * packed.triangles[4 * bestTri + 1]!;
    const v2 = 16 * packed.triangles[4 * bestTri + 2]!;
    const nX = b0 * deformedVerts[v0]! + b1 * deformedVerts[v1]! + b2 * deformedVerts[v2]!;
    const nY = b0 * deformedVerts[v0 + 1]! + b1 * deformedVerts[v1 + 1]! + b2 * deformedVerts[v2 + 1]!;
    const nZ = Math.max(1e-4, b0 * deformedVerts[v0 + 2]! + b1 * deformedVerts[v1 + 2]! + b2 * deformedVerts[v2 + 2]!);
    const pX = b0 * deformedVerts[v0 + 4]! + b1 * deformedVerts[v1 + 4]! + b2 * deformedVerts[v2 + 4]!;
    const pY = b0 * deformedVerts[v0 + 5]! + b1 * deformedVerts[v1 + 5]! + b2 * deformedVerts[v2 + 5]!;
    const pZ = Math.max(1e-4, b0 * deformedVerts[v0 + 6]! + b1 * deformedVerts[v1 + 6]! + b2 * deformedVerts[v2 + 6]!);
    const expX = (focalPx * nX) / nZ - (prevFocalPx * pX) / pZ;
    const expY = (focalPx * nY) / nZ - (prevFocalPx * pY) / pZ;
    const err = Math.hypot(mvX - expX, mvY - expY);
    maxErr = Math.max(maxErr, err);
    sumErr += err;
    probeCount++;
  }

  return succeeded({
    scenario: name,
    seed: built.seed,
    momentS: seconds(built.moment),
    shutterS: built.shutterS,
    widthPx: width,
    heightPx: height,
    deterministic,
    maxMotionErrorPx: maxErr,
    meanMotionErrorPx: probeCount > 0 ? sumErr / probeCount : 0,
    probeCount,
    vectors: summarizeMotionGrid(surfaceHits),
    counts: rendered.value.output.counts,
    lodLevels: built.levels,
    particleSourceCount: built.particleSources.length,
    reasons: built.reasons,
  });
}

export function isMotionScenario(value: string): value is MotionScenarioName {
  return (MOTION_SCENARIOS as readonly string[]).includes(value);
}

export function parseScenarioName(value: string | undefined): Result<MotionScenarioName, { readonly kind: 'usage'; readonly say: string }> {
  const chosen = value ?? 'herd';
  if (!isMotionScenario(chosen)) {
    return failed({ kind: 'usage', say: `Unknown motion scenario '${chosen}'. Choose one of: ${MOTION_SCENARIOS.join(', ')}.` });
  }
  return succeeded(chosen);
}

export function motionSwitchesFromFlags(flags: Readonly<Record<string, string | boolean>>): Partial<MotionPassSwitches> {
  const off = (key: string): boolean => {
    const val = flags[key];
    return val === true || (typeof val === 'string' && val !== 'false' && val !== '0');
  };
  return {
    ...(off('no-bones') ? { bones: false } : {}),
    ...(off('no-cloth') ? { cloth: false } : {}),
    ...(off('no-water') ? { water: false } : {}),
    ...(off('no-pieces') ? { pieces: false } : {}),
    ...(off('no-particles') ? { particles: false } : {}),
    ...(off('no-raster') ? { raster: false } : {}),
    ...(off('no-shadows') ? { shadows: false } : {}),
    ...(off('no-blur') ? { blur: false } : {}),
  };
}

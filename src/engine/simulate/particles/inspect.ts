import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import type { ParticleFault } from '../../../makers/shared/particles/faults';
import { seconds, type Moment } from '../../../universe/time/clock';
import { PARTICLE_DESIGNS, findParticleDesign } from '../../../makers/shared/particles/designs';
import { settledMatterAt, type SettledMatterReading } from '../../../makers/shared/particles/settled';
import type { ParticleSourceRecord, Vector3M, Vector3Mps } from '../../../makers/shared/particles/types';
import { activeParticleWindow, singleParticleTiming } from '../../../makers/shared/particles/window';
import { particleEvaluate, particleSlotTiming, particleWindAt } from './law.twin';
import { particleSum, type ParticleGroup, type ParticleSum } from './levels';
import {
  SOURCE_CFG_FLOATS,
  SOURCE_HEADER_WORDS,
  SOURCE_TIMING_WORDS,
  packSourceConfigInto,
  packTimingWordsInto,
} from './pack';
import { planParticleWork } from './work';
import { particleThermalBands, type ParticleThermalBand } from './spectrum';

export type ParticleStatus =
  | 'unborn'
  | 'alive'
  | 'thinned-by-rate'
  | 'ended-by-age'
  | 'ended-by-ground'
  | 'ended-by-water'
  | 'outside-source-duration';

export type ParticleSolverKind =
  | 'none'
  | 'closed-orbit'
  | 'closed-ballistic'
  | 'closed-linear-drag'
  | 'clock-grid-steps';

export interface ParticleInspection {
  readonly particleAddress: string;
  readonly sourceAddress: string;
  readonly designId: string;
  readonly number: bigint;
  readonly moment: Moment;
  readonly bornMoment: Moment;
  readonly ageS: number;
  readonly lifetimeS: number;
  readonly status: ParticleStatus;
  readonly solver: ParticleSolverKind;
  readonly positionM: Vector3M;
  readonly velocityMps: Vector3Mps;
  readonly wayTailM: Vector3M;
  readonly diameterM: number;
  readonly massKg: number;
  readonly coverM2: number;
  readonly emissivePowerW: number;
  readonly temperatureK: number;
  readonly windAtPositionMps: Vector3Mps;
  readonly workSteps: number;
  readonly why: string;
}

const SOLVER_NAMES: readonly ParticleSolverKind[] = [
  'none',
  'closed-orbit',
  'closed-ballistic',
  'closed-linear-drag',
  'clock-grid-steps',
];

const STATUS_NAMES: readonly ParticleStatus[] = [
  'unborn',
  'alive',
  'thinned-by-rate',
  'ended-by-age',
  'ended-by-ground',
  'ended-by-water',
];

export function inspectParticle(
  source: ParticleSourceRecord,
  particleNumber: bigint,
  now: Moment,
): Result<ParticleInspection, ParticleFault> {
  const timingRes = singleParticleTiming(source, particleNumber, now);
  if (!timingRes.ok) return timingRes;
  const timing = timingRes.value;

  const cfg = new Array<number>(SOURCE_CFG_FLOATS).fill(0);
  const headerWords = new Array<number>(SOURCE_HEADER_WORDS).fill(0);
  const timingWords = new Array<number>(SOURCE_TIMING_WORDS).fill(0);
  packSourceConfigInto(source, cfg, 0, headerWords, 0);
  packTimingWordsInto(
    {
      slotStepSplit: timing.slotStepSplit,
      nowMinusBase: timing.nowMinusSlot,
      gridStepExp: timing.gridStepExp,
      baseGridRemainder: timing.slotGridRemainder,
      baseWindRemainder: timing.slotWindRemainder,
    },
    timingWords,
    0,
  );

  const [numLo, numHi] = timing.numberWords;
  const slotInfo = particleSlotTiming(
    headerWords[0]!,
    numLo,
    numHi,
    0,
    timingWords,
    timing.gridStepS,
  );
  const ageS = slotInfo[0]!;
  const bornClockS = slotInfo[1]!;
  const firstGridDtS = slotInfo[2]!;
  const rateDraw = slotInfo[3]!;
  const jitterShare = slotInfo[4]!;

  const jitterTicks = (timing.slotStepTicks * BigInt(Math.round(jitterShare * 65536))) >> 16n;
  const bornMoment = timing.slotMoment + jitterTicks;

  const about = {
    particleAddress: `${source.address}#${particleNumber}`,
    sourceAddress: source.address,
    designId: source.designId,
    number: particleNumber,
    moment: now,
    bornMoment,
  };
  if (!timing.withinDuration) {
    return succeeded({
      ...about,
      ageS: seconds(now - bornMoment),
      lifetimeS: 0,
      status: 'outside-source-duration',
      solver: 'none',
      positionM: source.originM,
      velocityMps: [0, 0, 0],
      wayTailM: source.originM,
      diameterM: 0,
      massKg: 0,
      coverM2: 0,
      emissivePowerW: 0,
      temperatureK: 0,
      windAtPositionMps: [0, 0, 0],
      workSteps: 0,
      why: `Particle ${particleNumber} falls outside source '${source.address}' active duration (${source.durationS} s).`,
    });
  }

  const out = particleEvaluate(
    cfg,
    headerWords,
    numLo,
    numHi,
    ageS,
    bornClockS,
    timing.gridStepS,
    firstGridDtS,
    rateDraw,
  );

  const statusCode = Math.round(out[1]!);
  const solverCode = Math.round(out[2]!);
  const status = STATUS_NAMES[statusCode]!;
  const solver = SOLVER_NAMES[solverCode]!;

  const positionM: Vector3M = [out[3]!, out[4]!, out[5]!];
  const velocityMps: Vector3Mps = [out[6]!, out[7]!, out[8]!];
  const shutterS = source.parts.optical.wayShutterS;
  const wayTailM: Vector3M = [
    positionM[0] - velocityMps[0] * shutterS,
    positionM[1] - velocityMps[1] * shutterS,
    positionM[2] - velocityMps[2] * shutterS,
  ];
  const diameterM = out[9]!;
  const lifetimeS = out[10]!;
  const emissivePowerW = out[11]!;
  const temperatureK = out[12]!;
  const workSteps = Math.round(out[13]!);

  const shapeFactor = source.parts.body.flatPlate ? 0.18 : 1;
  const orientFactor = source.parts.body.flatPlate ? 0.5 : 1;
  const massKg = diameterM > 0
    ? source.parts.body.particleDensityKgM3 * (Math.PI / 6) * diameterM ** 3 * shapeFactor
    : 0;
  const coverM2 = diameterM > 0 ? (Math.PI / 4) * diameterM ** 2 * orientFactor : 0;

  const windRaw = particleWindAt(positionM, Math.fround(bornClockS + Math.max(0, ageS)), cfg, headerWords[0]!);
  const windAtPositionMps: Vector3Mps = [windRaw[0]!, windRaw[1]!, windRaw[2]!];

  const why = explainParticleState({
    source,
    particleNumber,
    ageS,
    lifetimeS,
    status,
    solver,
    positionM,
    velocityMps,
    windAtPositionMps,
    workSteps,
  });

  return succeeded({
    ...about,
    ageS,
    lifetimeS,
    status,
    solver,
    positionM,
    velocityMps,
    wayTailM,
    diameterM,
    massKg,
    coverM2,
    emissivePowerW,
    temperatureK,
    windAtPositionMps,
    workSteps,
    why,
  });
}

type Explained = Pick<ParticleInspection, 'ageS' | 'lifetimeS' | 'status' | 'solver' | 'positionM' | 'velocityMps' | 'windAtPositionMps' | 'workSteps'>;

function explainParticleState(info: Explained & { readonly source: ParticleSourceRecord; readonly particleNumber: bigint }): string {
  const { source, particleNumber, ageS, lifetimeS, status, solver, positionM, velocityMps, windAtPositionMps, workSteps } = info;
  const fmt = (v: readonly [number, number, number]) => `[${v[0].toFixed(3)}, ${v[1].toFixed(3)}, ${v[2].toFixed(3)}]`;
  switch (status) {
    case 'unborn':
      return `Particle ${particleNumber} of '${source.address}' (${source.designId}) will be born in ${(-ageS).toFixed(3)} s.`;
    case 'thinned-by-rate':
      return `Particle ${particleNumber} of '${source.address}' was thinned out because active rate share is ${source.activeRateShare.toFixed(2)}.`;
    case 'ended-by-age':
      return `Particle ${particleNumber} of '${source.address}' lived ${lifetimeS.toFixed(3)} s and ended by age ${(ageS - lifetimeS).toFixed(3)} s ago.`;
    case 'ended-by-ground':
      return `Particle ${particleNumber} of '${source.address}' met ground at ${fmt(positionM)} m after ${lifetimeS.toFixed(3)} s via ${solver} (${workSteps} step${workSteps === 1 ? '' : 's'}).`;
    case 'ended-by-water':
      return `Particle ${particleNumber} of '${source.address}' met water surface at ${fmt(positionM)} m after ${lifetimeS.toFixed(3)} s via ${solver} (${workSteps} step${workSteps === 1 ? '' : 's'}).`;
    case 'outside-source-duration':
      return `Particle ${particleNumber} is outside source '${source.address}' active duration.`;
    case 'alive': {
      const forces: string[] = [];
      const gMag = Math.hypot(...source.gravityMps2);
      if (gMag > 0) forces.push(`gravity ${gMag.toFixed(3)} m/s^2`);
      if (source.fluidDensityKgM3 > 0) forces.push(`buoyancy in ${source.fluidDensityKgM3.toFixed(2)} kg/m^3 fluid`);
      if (source.parts.body.terminalSpeedMps > 0 && source.fluidDensityKgM3 > 0) {
        forces.push(`drag toward wind ${fmt(windAtPositionMps)} m/s`);
      }
      if (Math.abs(source.parts.forces.thermalLiftMps) > 0) forces.push(`lift ${source.parts.forces.thermalLiftMps.toFixed(2)} m/s`);
      if (Math.abs(source.parts.forces.orbitRadPerS) > 0) forces.push(`orbit ${source.parts.forces.orbitRadPerS.toExponential(2)} rad/s`);
      const radMag = Math.hypot(...source.parts.forces.lightAccelerationMps2);
      if (radMag > 0) forces.push(`light pressure ${radMag.toExponential(2)} m/s^2`);
      return `Particle ${particleNumber} of '${source.address}' (${source.designId}) is alive at ${fmt(positionM)} m moving ${fmt(velocityMps)} m/s at age ${ageS.toFixed(3)}/${lifetimeS.toFixed(3)} s, solved by ${solver} in ${workSteps} step${workSteps === 1 ? '' : 's'} under ${forces.join(', ')}.`;
    }
    default:
      return unhandled(status);
  }
}

export interface ParticleBench {
  readonly stands: string;
  readonly inspection?: ParticleInspection;
  readonly thermalBands?: readonly ParticleThermalBand[];
  readonly numbers?: { readonly first: string; readonly end: string; readonly count: number };
  readonly group?: ParticleGroup;
  readonly sum?: ParticleSum;
  readonly settled?: SettledMatterReading;
  readonly work?: { readonly evaluatedSlots: number; readonly mostSolverSteps: number; readonly markBytes: number; readonly wayLineBytes: number };
}

const ON_A_BENCH = 'on a test ground in a steady wind of 2.7 m/s, not in the universe: no world makes particles yet';

function benchSource(designId: string): Result<ParticleSourceRecord, ParticleFault> {
  const design = findParticleDesign(designId);
  if (!design) return failed({ kind: 'unknown-design', designId });
  const { emission, body, forces, termination } = design.parts;
  return succeeded({
    address: `bench/${design.id}`,
    seed: 424242,
    designId: design.id,
    epoch: 0n,
    durationS: null,
    peakRatePerS: emission.baseRatePerS,
    activeRateShare: 1,
    originM: [0, 0, emission.halfExtentM[2] + 0.5],
    fluidDensityKgM3: body.defaultFluidDensityKgM3,
    gravityMps2: forces.defaultGravityMps2,
    parts: design.parts,
    wind: { referenceWindMps: [2.5, -1, 0], gustAmplitudeMps: 0.6, roughnessLengthM: 0.02 },
    surface: { groundHeightAtOriginM: 0, groundSlopeX: 0, groundSlopeY: 0, waterLevelM: termination.underwater ? 12 : null },
  });
}

export function inspectBench(designId: string, moment: Moment, particleNumber?: bigint): Result<ParticleBench, ParticleFault> {
  const source = benchSource(designId);
  if (!source.ok) return source;
  const window = activeParticleWindow(source.value, moment);
  if (!window.ok) return window;
  const { firstNumber, endNumber, candidateCount } = window.value;
  const inspection = inspectParticle(source.value, particleNumber ?? (firstNumber + endNumber) / 2n, moment);
  if (!inspection.ok) return inspection;
  return succeeded({
    stands: ON_A_BENCH,
    inspection: inspection.value,
    ...(inspection.value.temperatureK > 0 && {
      thermalBands: particleThermalBands(inspection.value.temperatureK, inspection.value.emissivePowerW),
    }),
    numbers: { first: String(firstNumber), end: String(endNumber), count: candidateCount },
    settled: settledMatterAt(source.value, moment),
  });
}

export function levelsOnBench(designId: string, moment: Moment, distanceToCameraM: number, focalPx = 900): Result<ParticleBench, ParticleFault> {
  const source = benchSource(designId);
  if (!source.ok) return source;
  const work = planParticleWork([{ source: source.value, distanceToCameraM }], moment, focalPx);
  if (!work.ok) return work;
  const { evaluatedSlots, mostSolverSteps, markBytes, wayLineBytes } = work.value;
  return succeeded({
    stands: ON_A_BENCH,
    group: work.value.plans[0]!.group,
    sum: particleSum(source.value),
    work: { evaluatedSlots, mostSolverSteps, markBytes, wayLineBytes },
  });
}

export const particleDesignNames = (): string[] => Object.keys(PARTICLE_DESIGNS);

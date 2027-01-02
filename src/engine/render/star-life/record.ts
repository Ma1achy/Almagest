import { kepler3 } from '../../../core/physics/orbits/period';
import { failed, succeeded, type Result } from '../../../core/result';
import { PHYSICS } from '../../../makers/life/star-life/constants';
import {
  assembleStarLifeFace,
  type StarLifeArcSummary,
  type StarLifeFace,
  type StarLifeOriginInfo,
  type StarLifeSourceWorldInfo,
} from '../../../makers/life/star-life/face';
import type { Stage } from '../../../makers/life/star-life/rules';
import type { ArcAsk } from '../../../makers/life/star-life/flight/arc';
import { seededStarArcField } from '../../../makers/life/star-life/flight/field-lines';
import { PETROVA_FILTER, type LineFilter, type PetrovaEye, type PetrovaScene } from '../../../makers/life/star-life/growth/filter';
import type { ArcMagneticField, Vec3 } from '../../../makers/life/star-life/growth/surface-noise';
import { PcgGenerator } from '../../../makers/life/star-life/random';
import { evaluateHostSuitability, type StarHost } from '../../../makers/life/star-life/spread/host';
import type { StarLived } from '../../simulate/worlds/scene';
import { phase, rate, SECOND, type Moment } from '../../../universe/time/clock';

export { seededStarArcField };

export interface PetrovaStarRecord {
  readonly address: string;
  readonly starSeed: number;
  readonly radiusM: number;
  readonly massKg: number;
  readonly kelvin: number;
  readonly magneticDipoleG: number;
  readonly spotCoverShare: number;
  readonly field?: ArcMagneticField;
}

export interface PetrovaQuarryRecord {
  readonly id: string;
  readonly orbitAu: number;
  readonly radiusM: number;
  readonly orbitAngleAtEpochRad: number;
  readonly yearDays: number;
}

export interface PetrovaFaceData {
  readonly stage: Stage;
  readonly coverMean: number;
  readonly origin: StarLifeOriginInfo | null;
  readonly sourceWorld: StarLifeSourceWorldInfo | null;
  readonly arc: StarLifeArcSummary;
  readonly suitability: { readonly imaginedEnabled: boolean };
}

export function petrovaFaceData(face: StarLifeFace | PetrovaFaceData): PetrovaFaceData {
  return {
    stage: face.stage,
    coverMean: face.coverMean,
    origin: face.origin ? { ...face.origin } : null,
    sourceWorld: face.sourceWorld ? { ...face.sourceWorld } : null,
    arc: { ...face.arc },
    suitability: { imaginedEnabled: face.suitability.imaginedEnabled },
  };
}

export interface PetrovaSystemRecord {
  readonly address: string;
  readonly star: PetrovaStarRecord;
  readonly quarry: PetrovaQuarryRecord;
  readonly face: PetrovaFaceData;
  readonly epoch: Moment;
  readonly lineFilter: LineFilter;
  readonly strandCount: number;
  readonly veilsEnabled: boolean;
}

const lived = new WeakMap<StarLived, StarLifeFace>(), records = new WeakMap<StarLived, PetrovaSystemRecord>();
// source: ESTIMATE, the line of a star follows its record from an epoch, and its cells breed over months
export const STAR_LIFE_LASTS: Moment = 86400n * SECOND;

export function faceOfLived(life: StarLived): StarLifeFace {
  let face = lived.get(life);
  if (!face) {
    const { host, arrival, epoch } = life;
    lived.set(life, face = assembleStarLifeFace({ host, suitability: evaluateHostSuitability(host, { imagined: 1, peoples: 0 }), arrival, moment: epoch }));
  }
  return face;
}
export function recordOfLived(address: string, life: StarLived): PetrovaSystemRecord | undefined {
  const held = records.get(life);
  if (held?.address === address) return held;
  const { host, epoch, orbitAngleAtEpochRad } = life, made = systemRecordFromHost({ address, host, face: faceOfLived(life), epoch, orbitAngleAtEpochRad });
  if (made.ok) records.set(life, made.value);
  return made.ok ? made.value : undefined;
}

export interface SystemCameraFrame {
  readonly eyeM: Vec3;
  readonly rows: readonly [right: Vec3, up: Vec3, ahead: Vec3];
  readonly focalPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface PetrovaViewAtMoment {
  readonly eye: PetrovaEye;
  readonly scene: PetrovaScene;
  readonly skyAxes: readonly [Vec3, Vec3, Vec3];
  readonly stillEyeRadii: Vec3;
  readonly orbitTurnRad: number;
}

export type PetrovaRecordFault =
  | { readonly kind: 'imagined-life-off'; readonly address: string }
  | { readonly kind: 'no-active-arc'; readonly address: string; readonly why: string };

const DEFAULT_STRANDS = 1500;

export function systemRecordFromHost(options: {
  readonly address: string;
  readonly host: StarHost;
  readonly face: StarLifeFace | PetrovaFaceData;
  readonly orbitAngleAtEpochRad?: number;
  readonly epoch?: Moment;
  readonly lineFilter?: LineFilter;
  readonly strandCount?: number;
  readonly veilsEnabled?: boolean;
  readonly field?: ArcMagneticField;
}): Result<PetrovaSystemRecord, PetrovaRecordFault> {
  const { address, host, face } = options;
  if (!face.suitability.imaginedEnabled) {
    return failed({ kind: 'imagined-life-off', address });
  }
  if (!face.sourceWorld || !(face.coverMean > 0) || !(face.arc.outboundCellsPerS > 0)) {
    return failed({ kind: 'no-active-arc', address, why: 'No active Petrova migration arc at this date.' });
  }
  const quarryWorld = host.worlds[face.sourceWorld.index];
  if (!quarryWorld) {
    return failed({ kind: 'no-active-arc', address, why: 'Quarry world missing from host system.' });
  }
  const orbitM = quarryWorld.orbitAu * PHYSICS.astronomicalUnitM;
  const yearDays = kepler3(orbitM, host.massKg) / PHYSICS.dayS;
  const gen = new PcgGenerator([host.starSeed >>> 0, face.sourceWorld.index + 17]);
  const orbitAngleAtEpochRad = options.orbitAngleAtEpochRad ?? (2 * Math.PI * gen.random() - Math.PI);
  return succeeded({
    address,
    star: {
      address,
      starSeed: host.starSeed,
      radiusM: host.radiusM,
      massKg: host.massKg,
      kelvin: host.temperatureK,
      magneticDipoleG: host.magneticDipoleG,
      spotCoverShare: host.spotCoverShare,
      field: options.field,
    },
    quarry: {
      id: quarryWorld.id,
      orbitAu: quarryWorld.orbitAu,
      radiusM: quarryWorld.radiusM,
      orbitAngleAtEpochRad,
      yearDays,
    },
    face: petrovaFaceData(face),
    epoch: options.epoch ?? 0n,
    lineFilter: options.lineFilter ?? PETROVA_FILTER,
    strandCount: options.strandCount ?? DEFAULT_STRANDS,
    veilsEnabled: options.veilsEnabled ?? true,
  });
}

export function arcAskForRecord(record: PetrovaSystemRecord): Result<ArcAsk, PetrovaRecordFault> {
  const { face, star, quarry } = record;
  if (!face.suitability.imaginedEnabled) {
    return failed({ kind: 'imagined-life-off', address: record.address });
  }
  if (!(face.coverMean > 0) || !(face.arc.outboundCellsPerS > 0) || !(face.arc.flightDurationS > 0)) {
    return failed({ kind: 'no-active-arc', address: record.address, why: 'No cells in flight along the Petrova arc.' });
  }
  const field = star.field ?? seededStarArcField(star);
  const seed = ((face.origin?.originSeed ?? 1) ^ star.starSeed) >>> 0 || 1;
  return succeeded({
    field,
    radiusM: star.radiusM,
    seed,
    strands: record.strandCount,
    planet: quarry.orbitAngleAtEpochRad,
    au: quarry.orbitAu,
    planetM: quarry.radiusM,
    yearDays: quarry.yearDays,
    out: face.arc.outboundCellsPerS,
    back: face.arc.inboundCellsPerS,
    flight: face.arc.flightDurationS,
    powerOut: face.arc.petrovaPowerOutW,
    powerBack: face.arc.petrovaPowerBackW,
  });
}

export function orbitTurnRadAt(record: PetrovaSystemRecord, now: Moment): number {
  return 2 * Math.PI * phase(now - record.epoch, rate(record.quarry.yearDays * PHYSICS.dayS));
}

export function petrovaViewAt(
  record: PetrovaSystemRecord,
  camera: SystemCameraFrame,
  now: Moment,
  flyingScale?: { readonly out: number; readonly back: number },
): PetrovaViewAtMoment {
  const starR = record.star.radiusM;
  const stillEyeRadii: Vec3 = [camera.eyeM[0] / starR, camera.eyeM[1] / starR, camera.eyeM[2] / starR];
  const turn = orbitTurnRadAt(record, now);
  const cosT = Math.cos(turn);
  const sinT = Math.sin(turn);
  const rotateBack = (v: Vec3): Vec3 => [cosT * v[0] + sinT * v[1], cosT * v[1] - sinT * v[0], v[2]];
  const distRadii = record.quarry.orbitAu * PHYSICS.astronomicalUnitM / starR;
  const angle = record.quarry.orbitAngleAtEpochRad;
  const worldRadii: Vec3 = [distRadii * Math.cos(angle), distRadii * Math.sin(angle), 0];
  return {
    stillEyeRadii,
    skyAxes: camera.rows,
    orbitTurnRad: turn,
    eye: {
      eye: rotateBack(stillEyeRadii),
      rows: [rotateBack(camera.rows[0]), rotateBack(camera.rows[1]), rotateBack(camera.rows[2])],
      focal: camera.focalPx,
      width: camera.widthPx,
      height: camera.heightPx,
    },
    scene: {
      cover: record.face.coverMean,
      kelvin: record.star.kelvin,
      world: worldRadii,
      worldRadius: record.quarry.radiusM / starR,
      days: record.face.arc.flightDurationS / PHYSICS.dayS,
      ...(flyingScale ? { flying: flyingScale } : {}),
    },
  };
}

import type { Recipe } from '../../../makers/shared/records/form';
import type { Moment } from '../../../universe/time/clock';
import {
  evaluateWorkLifecycleAt,
  sumWorkParts,
  workTimeline,
  type SpaceWorkRecord,
  type WorkLifecycleSnapshot,
  type WorkPart,
  type WorkTimelineEvent,
} from '../../../makers/built/space-works';

export interface DissectedPartRow {
  readonly id: string;
  readonly kind: WorkPart['kind'];
  readonly label: string;
  readonly reason: string;
  readonly materialId: string;
  readonly count: number;
  readonly massKg: number;
  readonly powerInW: number;
  readonly powerOutW: number;
  readonly heatInW: number;
  readonly heatOutW: number;
  readonly temperatureK: number;
  readonly volumeM3: number;
  readonly workingStressPa?: number;
  readonly strengthLimitPa: number;
  readonly stressShare?: number;
  readonly addedAtYears: number;
  readonly jointCount: number;
}

export interface DissectedWorkReport {
  readonly id: string;
  readonly address: string;
  readonly name: string;
  readonly family: SpaceWorkRecord['family'];
  readonly want: SpaceWorkRecord['want'];
  readonly peopleId: string;
  readonly imagined: boolean;
  readonly brokenRule?: string;
  readonly recipe: Recipe;
  readonly mended: readonly string[];
  readonly parts: readonly DissectedPartRow[];
  readonly balance: {
    readonly dryMassKg: number;
    readonly wetMassKg: number;
    readonly summedPartMassKg: number;
    readonly massErrorKg: number;
    readonly powerGeneratedW: number;
    readonly powerConsumedW: number;
    readonly powerBalanceErrorW: number;
    readonly heatInW: number;
    readonly heatOutW: number;
    readonly heatBalanceErrorW: number;
    readonly radiatorAreaM2: number;
    readonly radiatorTempK: number;
    readonly sinkTempK: number;
    readonly allJointsWithinCapacity: boolean;
    readonly allStressesWithinLimit: boolean;
    readonly balanced: boolean;
  };
  readonly lifecycle?: WorkLifecycleSnapshot;
}

export function dissectSpaceWork(
  work: SpaceWorkRecord,
  atMoment?: Moment,
): DissectedWorkReport {
  const sums = sumWorkParts(work.parts);
  let allJointsOk = true;
  let allStressesOk = true;

  const rows: DissectedPartRow[] = work.parts.map(part => {
    const stressShare = part.workingStressPa === undefined ? undefined : part.workingStressPa / Math.max(1, part.strengthLimitPa);
    if (stressShare !== undefined && stressShare > 1.001) allStressesOk = false;
    for (const j of part.joints) {
      if (j.loadN > j.capacityN * 1.001) allJointsOk = false;
    }
    return {
      id: part.id,
      kind: part.kind,
      label: part.label,
      reason: part.reason,
      materialId: part.materialId,
      count: part.count,
      massKg: part.massKg,
      powerInW: part.powerInW,
      powerOutW: part.powerOutW,
      heatInW: part.heatInW,
      heatOutW: part.heatOutW,
      temperatureK: part.temperatureK,
      volumeM3: part.volumeM3,
      workingStressPa: part.workingStressPa,
      strengthLimitPa: part.strengthLimitPa,
      stressShare,
      addedAtYears: part.addedAtYears,
      jointCount: part.joints.length,
    };
  });

  const massErrorKg = Math.abs(sums.massKg - work.totalWetMassKg);
  const powerBalanceErrorW = Math.abs(sums.powerOutW - sums.powerInW);
  const heatBalanceErrorW = Math.abs(sums.heatOutW - sums.heatInW);
  const tolPower = Math.max(1e-3, sums.powerOutW * 1e-6);
  const tolHeat = Math.max(1e-3, sums.heatInW * 1e-6);
  const tolMass = Math.max(1e-3, work.totalWetMassKg * 1e-6);

  return {
    id: work.id,
    address: work.address,
    name: work.name,
    family: work.family,
    want: work.want,
    peopleId: work.peopleId,
    imagined: work.imagined,
    brokenRule: work.brokenRule,
    recipe: work.recipe,
    mended: work.mended,
    parts: rows,
    balance: {
      dryMassKg: work.totalDryMassKg,
      wetMassKg: work.totalWetMassKg,
      summedPartMassKg: sums.massKg,
      massErrorKg,
      powerGeneratedW: sums.powerOutW,
      powerConsumedW: sums.powerInW,
      powerBalanceErrorW,
      heatInW: sums.heatInW,
      heatOutW: sums.heatOutW,
      heatBalanceErrorW,
      radiatorAreaM2: work.thermal.radiatorAreaM2,
      radiatorTempK: work.thermal.radiatorTempK,
      sinkTempK: work.thermal.sinkTempK,
      allJointsWithinCapacity: allJointsOk,
      allStressesWithinLimit: allStressesOk,
      balanced:
        massErrorKg <= tolMass &&
        powerBalanceErrorW <= tolPower &&
        heatBalanceErrorW <= tolHeat &&
        allJointsOk &&
        allStressesOk,
    },
    lifecycle: atMoment !== undefined ? evaluateWorkLifecycleAt(work, atMoment) : undefined,
  };
}

export interface WorkTimelineReport {
  readonly workId: string;
  readonly address: string;
  readonly name: string;
  readonly foundedMoment: string;
  readonly buildDurationYears: number;
  readonly events: readonly WorkTimelineEvent[];
}

export function inspectWorkTimeline(work: SpaceWorkRecord): WorkTimelineReport {
  return {
    workId: work.id,
    address: work.address,
    name: work.name,
    foundedMoment: work.foundedMoment.toString(),
    buildDurationYears: work.buildDurationYears,
    events: workTimeline(work),
  };
}

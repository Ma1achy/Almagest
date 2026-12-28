import { succeeded, type Result } from '../../../../../core/result';
import type { SpaceWorkFault } from '../../faults';
import type { SpaceDesignBase } from '../bases';
import { readBodyPath } from '../body-path';
import { availableDrivesFor, driveForSpeed, type DriveSpec } from './drives';
import { solvePowerSupply, solveRadiatorBalance } from '../laws';
import type { StructuralMaterial } from '../materials';
import {
  sumWorkParts,
  type PartJoint,
  type PropulsionSummary,
  type WorkPart,
} from '../parts';
import type { PeopleSmallFace } from '../people-face';
import { solveRocketBudget } from './index';
import type { SynthesisEnvironment } from '../synthesize';
import { RADIATOR_EMISSIVITY, STANDARD_GRAVITY_MS2, clampRange, type Kelvin, type SquareMetres, type Watts } from '../../units';

export interface DriveAndThermalResult {
  readonly propulsion: PropulsionSummary;
  readonly chosenDrive: DriveSpec;
  readonly propellantMassKg: number;
  readonly radiator: { readonly areaM2: SquareMetres; readonly radiatorTempK: Kelvin; readonly heatOutW: Watts };
}

function chooseDriveForBase(
  base: SpaceDesignBase,
  drives: readonly DriveSpec[],
  deltaVAskedMs: number,
  primaryFuelTag: string | undefined,
): DriveSpec {
  const requestedDriveTag = readBodyPath(base.body, 'craft.drive');
  if (requestedDriveTag === 'anti') return drives.find(d => d.id === 'antimatter-pion') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
  if (requestedDriveTag === 'fusion') {
    return (
      drives.find(d => d.id === (deltaVAskedMs > 1.0e6 ? 'interstellar-fusion' : 'fusion-torch')) ??
      drives.find(d => d.id === 'interstellar-fusion') ??
      drives[drives.length - 1]!
    );
  }
  if (requestedDriveTag === 'pulse') return drives.find(d => d.id === 'nuclear-pulse') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
  if (requestedDriveTag === 'nuclear') return drives.find(d => d.id === 'nuclear-thermal') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
  if (requestedDriveTag === 'electric') return drives.find(d => d.id === 'solar-electric') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
  if (requestedDriveTag === 'sail') return drives.find(d => d.id === 'solar-sail') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
  if (requestedDriveTag === 'beam') return drives.find(d => d.id === 'laser-beam-sail') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
  if (requestedDriveTag === 'bent') return drives.find(d => d.id === 'rule-bent') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
  if (primaryFuelTag === 'alcohol') return drives.find(d => d.id === 'alcohol-lox') ?? drives[0]!;
  if (primaryFuelTag === 'kero') return drives.find(d => d.id === 'kerosene-lox') ?? drives[0]!;
  if (primaryFuelTag === 'methane') return drives.find(d => d.id === 'methane-lox') ?? drives[0]!;
  if (primaryFuelTag === 'hydrogen') return drives.find(d => d.id === 'hydrogen-lox') ?? drives[0]!;
  if (primaryFuelTag === 'storable') return drives.find(d => d.id === 'storable-hypergolic') ?? drives[0]!;
  if (primaryFuelTag === 'solid') return drives.find(d => d.id === 'solid-grain') ?? drives[0]!;
  if (primaryFuelTag === 'nuclear') return drives.find(d => d.id === 'nuclear-thermal') ?? drives[0]!;
  if (base.family !== 'ship') {
    return (
      drives.find(d => d.id === 'solar-electric') ??
      drives.find(d => d.id === 'storable-hypergolic') ??
      drives[0]!
    );
  }
  if (deltaVAskedMs <= 12000) {
    return (
      drives.find(d => d.id === 'nuclear-thermal') ??
      drives.find(d => d.id === 'methane-lox') ??
      drives.find(d => d.id === 'kerosene-lox') ??
      drives[0]!
    );
  }
  return driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
}

export function buildDriveAndThermalParts(
  base: SpaceDesignBase,
  people: PeopleSmallFace,
  env: SynthesisEnvironment,
  hullMaterial: StructuralMaterial,
  starFluxWm2: number,
  buildDurationYears: number,
  designLifeYears: number,
  allowImagined: boolean,
  powerPlan: ReturnType<typeof solvePowerSupply>,
  parts: WorkPart[],
  initialOrder: number,
  mended: string[],
): Result<DriveAndThermalResult, SpaceWorkFault> {
  let order = initialOrder;
  const stepYears = (idx: number, total: number) => (buildDurationYears * idx) / Math.max(1, total);
  const prePropSums = sumWorkParts(parts);

  // source: src/makers/built/made/rust/src/craft/size.rs Need.to == "high" sounding-rocket burnout speed and ship.rs need.speed / need.burn
  const deltaVAskedMs = (() => {
    const rawSpeed = readBodyPath(base.body, 'need.speed');
    if (typeof rawSpeed === 'number' && rawSpeed > 0) return rawSpeed;
    const rawTo = readBodyPath(base.body, 'need.to');
    const rawMore = readBodyPath(base.body, 'need.more');
    if (typeof rawMore === 'number' && rawMore > 0) {
      if (rawTo === 'high') {
        return Math.sqrt(2 * STANDARD_GRAVITY_MS2 * rawMore) * 1.25;
      }
      return rawMore;
    }
    if (base.family === 'ship') return 3400;
    return Math.max(45, env.stationKeepingDeltaVMsPerYear * Math.min(designLifeYears, 10));
  })();

  const rawPushAccelMs2 = readBodyPath(base.body, 'need.push');
  const baseBurnDurationS = (() => {
    if (typeof rawPushAccelMs2 === 'number' && rawPushAccelMs2 > 0) {
      return Math.max(60, deltaVAskedMs / rawPushAccelMs2);
    }
    const rawBurnDays = readBodyPath(base.body, 'need.burn');
    if (typeof rawBurnDays === 'number' && rawBurnDays > 0) return Math.max(60, rawBurnDays * 86400);
    const rawDays = readBodyPath(base.body, 'need.days');
    if (typeof rawDays === 'number' && rawDays > 10) return Math.max(900, rawDays * 0.1 * 86400);
    return base.family === 'ship' ? 900 : 7200;
  })();

  const drives = availableDrivesFor(people.techLevel, people.elements, allowImagined, false);
  const rawFuelList = readBodyPath(base.body, 'craft.fuel');
  const primaryFuelTag = Array.isArray(rawFuelList) && typeof rawFuelList[0] === 'string' ? rawFuelList[0] : undefined;
  const chosenDrive = chooseDriveForBase(base, drives, deltaVAskedMs, primaryFuelTag);

  // source: Stuhlinger 1964 Ion Propulsion for Space Flight power-limited rocket max acceleration a_max = 2 * alpha / ve
  const powerLimitedMinBurnS = chosenDrive.propellantless
    ? 60
    : (deltaVAskedMs * chosenDrive.vacExhaustMs) / Math.max(1, 0.55 * chosenDrive.enginePowerPerKgW);
  const burnDurationS =
    chosenDrive.id === 'solar-sail'
      ? Math.max(baseBurnDurationS, deltaVAskedMs / ((3e-4 * starFluxWm2) / 1361))
      : chosenDrive.id === 'laser-beam-sail'
        ? Math.max(baseBurnDurationS, deltaVAskedMs / 25)
        : Math.max(baseBurnDurationS, powerLimitedMinBurnS);
  const stageCountFromFuel = Array.isArray(rawFuelList) && rawFuelList.length > 0 ? rawFuelList.length : undefined;
  const payloadForPropKg = Math.max(120, prePropSums.massKg);
  const rocketRes = solveRocketBudget(
    chosenDrive,
    {
      payloadKg: payloadForPropKg,
      deltaVMs: deltaVAskedMs,
      burnDurationS,
      surfaceGravityMs2: 0,
      surfaceLaunch: false,
      sinkTempK: env.sinkTempK,
      starFluxWm2,
      hullTechFactor: clampRange(1.25 - 0.55 * people.techLevel, 0.55, 1.25),
      radiatorKgPerM2: 7.5,
      stages:
        stageCountFromFuel ??
        (base.family === 'ship' && deltaVAskedMs > chosenDrive.vacExhaustMs * 1.9 ? 2 : 1),
    },
    allowImagined,
  );
  if (!rocketRes.ok) return rocketRes;
  const rb = rocketRes.value;
  const propulsion: PropulsionSummary = {
    driveId: rb.driveId,
    stages: rb.stages,
    deltaVMs: deltaVAskedMs,
    exhaustVelocityMs: rb.exhaustVelocityMs,
    propellantMassKg: rb.propellantMassKg,
    tankVolumeM3: rb.tankVolumeM3,
    thrustN: rb.thrustN,
    deliveredMomentumNs: rb.deliveredMomentumNs,
  };

  if (rb.propellantMassKg > 0.5) {
    const tankRadiusM = Math.max(0.45, Math.cbrt((3 * rb.tankVolumeM3) / (8 * Math.PI)));
    const tankLenM = Math.max(1.0, rb.tankVolumeM3 / (Math.PI * tankRadiusM * tankRadiusM));
    parts.push({
      id: 'tank-0',
      kind: 'tank',
      label: `${chosenDrive.name} propellant tanks`,
      reason: `holds ${Math.round(rb.propellantMassKg)} kg (${rb.tankVolumeM3.toFixed(1)} m3) for ${Math.round(deltaVAskedMs)} m/s delta-v`,
      materialId: hullMaterial.id,
      count: rb.stages,
      offsetM: [0, -14, 0],
      boxM: [2 * tankRadiusM, tankLenM, 2 * tankRadiusM],
      spanM: Math.max(2 * tankRadiusM, tankLenM),
      massKg: rb.tankMassKg + rb.propellantMassKg,
      powerInW: 0,
      powerOutW: 0,
      heatInW: 0,
      heatOutW: 0,
      temperatureK: 190,
      volumeM3: rb.tankVolumeM3,
      areaM2: 2 * Math.PI * tankRadiusM * tankLenM,
      strengthLimitPa: hullMaterial.workingStressPa,
      installedOrder: ++order,
      addedAtYears: stepYears(2, 8),
      joints: [],
    });
  }

  parts.push({
    id: 'engine-0',
    kind: 'engine',
    label: `${chosenDrive.name} thrusters`,
    reason: `delivers ${Math.round(rb.thrustN)} N thrust and ${rb.deliveredMomentumNs.toExponential(2)} N*s impulse`,
    materialId: hullMaterial.id,
    count: Math.max(2, people.symmetry === 'five' ? 5 : 4),
    offsetM: [0, -17, 0],
    boxM: [2.2, 3.0, 2.2],
    spanM: 3.0,
    massKg: Math.max(18, rb.engineMassKg),
    powerInW: 0,
    powerOutW: 0,
    heatInW: base.family === 'ship' ? rb.wasteHeatW * 0.05 : 0,
    heatOutW: 0,
    temperatureK: rb.radiatorTempK,
    volumeM3: Math.max(1.5, rb.engineMassKg / 450),
    areaM2: 8,
    strengthLimitPa: hullMaterial.workingStressPa,
    installedOrder: ++order,
    addedAtYears: stepYears(2, 8),
    joints: [],
  });

  const preTruss = sumWorkParts(parts);
  const backboneLenM = Math.max(12, preTruss.maxSpanM * 1.12);
  const trussWidthM = Math.max(1.2, backboneLenM * 0.04);
  const trussMassKg = Math.max(35, preTruss.massKg * 0.032);
  const trussJoints: PartJoint[] = parts.map(p => {
    const loadN = Math.max(500, p.massKg * 0.04);
    return {
      id: `truss-to-${p.id}`,
      toPartId: p.id,
      style: people.joinStyle,
      loadN,
      capacityN: Math.max(5000, hullMaterial.workingStressPa * 0.05, loadN * 1.8),
    };
  });
  parts.push({
    id: 'truss-0',
    kind: 'truss',
    label: `${people.joinStyle} spine truss`,
    reason: `ties ${parts.length + 1} modules across ${Math.round(backboneLenM)} m without bending under burn or spin loads`,
    materialId: hullMaterial.id,
    count: 1,
    offsetM: [0, 0, 0],
    boxM: [trussWidthM, backboneLenM, trussWidthM],
    spanM: backboneLenM,
    massKg: trussMassKg,
    powerInW: 0,
    powerOutW: 0,
    heatInW: 0,
    heatOutW: 0,
    temperatureK: 270,
    volumeM3: trussWidthM * trussWidthM * backboneLenM * 0.12,
    areaM2: 4 * trussWidthM * backboneLenM * 0.25,
    strengthLimitPa: hullMaterial.workingStressPa,
    installedOrder: 1,
    addedAtYears: 0,
    joints: trussJoints,
  });

  let totalHeatBeforeRadiatorW = 0;
  let totalPowerConsumedW = 0;
  for (const part of parts) {
    totalHeatBeforeRadiatorW += part.heatInW;
    totalPowerConsumedW += part.powerInW;
  }

  if (!powerPlan.useNuclearReactor && Math.abs(totalPowerConsumedW - powerPlan.powerOutW) > 1e-6) {
    const idx = parts.findIndex(p => p.id === 'collector-0');
    if (idx >= 0) {
      const col = parts[idx]!;
      const scale = totalPowerConsumedW / Math.max(1e-6, col.powerOutW);
      const extraHeatW = col.heatInW * (scale - 1);
      totalHeatBeforeRadiatorW += extraHeatW;
      parts[idx] = {
        ...col,
        powerOutW: totalPowerConsumedW,
        areaM2: col.areaM2 * scale,
        massKg: Math.max(1, col.massKg * scale),
        heatInW: col.heatInW * scale,
      };
    }
  } else if (powerPlan.useNuclearReactor && Math.abs(totalPowerConsumedW - powerPlan.powerOutW) > 1e-6) {
    const idx = parts.findIndex(p => p.id === 'collector-reactor-0');
    if (idx >= 0) {
      const core = parts[idx]!;
      const scale = totalPowerConsumedW / Math.max(1e-6, core.powerOutW);
      const extraHeatW = core.heatInW * (scale - 1);
      totalHeatBeforeRadiatorW += extraHeatW;
      parts[idx] = {
        ...core,
        powerOutW: totalPowerConsumedW,
        massKg: Math.max(40, core.massKg * scale),
        heatInW: core.heatInW * scale,
      };
    }
  }

  const preferredRadK =
    (readBodyPath(base.body, 'craft.trad') as number | undefined) ??
    (people.medium === 'water' ? 284 : 305);
  const radRes = solveRadiatorBalance(totalHeatBeforeRadiatorW, preferredRadK, env.sinkTempK);
  if (!radRes.ok) return radRes;
  const rad = radRes.value;
  if (rad.radiatorTempK > preferredRadK + 1) {
    mended.push(`raised radiator temperature from ${Math.round(preferredRadK)} K to ${Math.round(rad.radiatorTempK)} K above sink ${Math.round(env.sinkTempK)} K`);
  }
  const radWings = 2;
  const radSpanM = Math.max(1.5, Math.sqrt((rad.areaM2 / radWings) * 2.8));
  const radWidthM = Math.max(0.8, rad.areaM2 / (radWings * radSpanM));
  parts.push({
    id: 'radiator-0',
    kind: 'radiator',
    label: 'edge-on black-body radiator fins',
    reason: `radiates ${Math.round(rad.heatOutW / 1000)} kW as gray body (eps=${RADIATOR_EMISSIVITY}) at ${Math.round(rad.radiatorTempK)} K into ${Math.round(env.sinkTempK)} K sink`,
    materialId: hullMaterial.id,
    count: radWings,
    offsetM: [0, 0, -radSpanM * 0.55],
    boxM: [radWidthM, 0.2, radSpanM * 2],
    spanM: radSpanM * 2,
    massKg: Math.max(8, rad.areaM2 * 6.8),
    powerInW: 0,
    powerOutW: 0,
    heatInW: 0,
    heatOutW: rad.heatOutW,
    temperatureK: rad.radiatorTempK,
    volumeM3: rad.areaM2 * 0.02,
    areaM2: rad.areaM2,
    strengthLimitPa: hullMaterial.workingStressPa,
    installedOrder: ++order,
    addedAtYears: stepYears(2, 8),
    joints: [],
  });

  return succeeded({ propulsion, chosenDrive, propellantMassKg: rb.propellantMassKg, radiator: rad });
}

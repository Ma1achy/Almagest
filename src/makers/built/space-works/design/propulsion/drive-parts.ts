import { chooseDriveForBase } from './preference';
import { installationYears } from '../parts';
import { jointRating } from '../../../kit/strain';
import { succeeded, type Result } from '../../../../../core/result';
import { unavailableWorkMaterial, type SpaceWorkFault } from '../../faults';
import type { SpaceDesignBase } from '../bases';
import { readBodyPath } from '../body-path';
import { availableDrivesFor, type DriveSpec } from './drives';
import { solvePowerSupply, solveRadiatorBalance } from '../laws';
import type { StructuralMaterial } from '../materials';
import {
  sumWorkParts,
  type PartJoint,
  type PropulsionSummary,
  type WorkPart,
} from '../parts';
import type { PeopleSmallFace } from '../people-face';
import { SUNLIGHT_WM2, rocketFittings, solveRocketBudget } from './index';
import type { SynthesisEnvironment } from '../synthesize';
import { RADIATOR_EMISSIVITY, STANDARD_GRAVITY_MS2, type Kelvin, type SquareMetres, type Watts } from '../../units';

export interface DriveAndThermalResult {
  readonly propulsion: PropulsionSummary;
  readonly chosenDrive: DriveSpec;
  readonly propellantMassKg: number;
  readonly radiator: { readonly areaM2: SquareMetres; readonly radiatorTempK: Kelvin; readonly heatOutW: Watts };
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
    if (base.provisions.deltaVMps !== undefined) return base.provisions.deltaVMps;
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
    return base.provisions.burnS;
  })();

  const drives = availableDrivesFor(people.techLevel, people.elements, allowImagined, false);
  const rawFuelList = readBodyPath(base.body, 'craft.fuel');
  const primaryFuelTag = Array.isArray(rawFuelList) && typeof rawFuelList[0] === 'string' ? rawFuelList[0] : undefined;
  const chosenDrive = chooseDriveForBase(base, drives, deltaVAskedMs, primaryFuelTag);
  if (!chosenDrive) return unavailableWorkMaterial('propulsion', people.techLevel);

  // source: Stuhlinger 1964 Ion Propulsion for Space Flight power-limited rocket max acceleration a_max = 2 * alpha / ve
  const powerLimitedMinBurnS = chosenDrive.propellantless
    ? 60
    : (deltaVAskedMs * chosenDrive.vacExhaustMs) / Math.max(1, 0.55 * chosenDrive.enginePowerPerKgW);
  const burnDurationS =
    chosenDrive.film
      ? Math.max(baseBurnDurationS, deltaVAskedMs / ((chosenDrive.film.accelerationAtSunMS2 * starFluxWm2) / SUNLIGHT_WM2))
      : chosenDrive.beamAccelerationMS2
        ? Math.max(baseBurnDurationS, deltaVAskedMs / chosenDrive.beamAccelerationMS2)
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
      ...rocketFittings(people.techLevel),
      stages:
        stageCountFromFuel ??
        (base.provisions.staged && deltaVAskedMs > chosenDrive.vacExhaustMs * 1.9 ? 2 : 1),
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
      addedAtYears: installationYears(buildDurationYears, 2),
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
    heatInW: rb.wasteHeatW * base.provisions.heatShare,
    heatOutW: 0,
    temperatureK: rb.radiatorTempK,
    volumeM3: Math.max(1.5, rb.engineMassKg / 450),
    areaM2: 8,
    strengthLimitPa: hullMaterial.workingStressPa,
    installedOrder: ++order,
    addedAtYears: installationYears(buildDurationYears, 2),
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
      ...jointRating(loadN, hullMaterial.workingStressPa, 0.05, 5000),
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

  const demand = sumWorkParts(parts);
  let totalHeatBeforeRadiatorW = demand.heatInW;
  if (Math.abs(demand.powerInW - powerPlan.powerOutW) > 1e-6) {
    const index = parts.findIndex(part => part.powerOutW > 0);
    const source = parts[index];
    if (!source) return unavailableWorkMaterial('power supply', people.techLevel);
    const scale = demand.powerInW / source.powerOutW;
    totalHeatBeforeRadiatorW += source.heatInW * (scale - 1);
    parts[index] = {
      ...source, powerOutW: demand.powerInW,
      areaM2: powerPlan.useNuclearReactor ? source.areaM2 : source.areaM2 * scale,
      massKg: Math.max(powerPlan.useNuclearReactor ? 40 : 1, source.massKg * scale),
      heatInW: source.heatInW * scale,
    };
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
    addedAtYears: installationYears(buildDurationYears, 2),
    joints: [],
  });

  return succeeded({ propulsion, chosenDrive, propellantMassKg: rb.propellantMassKg, radiator: rad });
}

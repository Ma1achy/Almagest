import { gripRating } from '../../kit/hold';
import { workFittings } from './fittings';
import { failed, succeeded, type Result } from '../../../../core/result';
import { untouched } from '../../../shared/records/design/bases';
import type { Vector3 } from '../../../../universe/systems/record';
import { unavailableWorkMaterial, type SpaceWorkFault } from '../faults';
import { askAlienMachineBuild, madeCoreAskForBase } from '../made-asks';
import type { SpaceDesignBase } from './bases';
import { readBodyPath } from './body-path';
import { buildDriveAndThermalParts } from './propulsion/drive-parts';
import { buildHabitatParts } from './habitat-parts';
import { buildServiceParts } from './service-parts';
import { starFluxAtDistanceWm2 } from './laws';
import { availableMaterialsFor, bestMaterialForTension } from './materials';
import {
  sumWorkParts,
  type OrbitalPlacement,
  type SpaceWorkRecord,
  type ThermalBalance,
} from './parts';
import {
  listKnownBasePeoples,
  peopleSmallFaceFromBase,
  type PeopleSmallFace,
} from './people-face';
import {
  SOLAR_LUMINOSITY_W,
  clampRange,
  clampRatio,
  type Kelvin,
  type Metres,
  type Ratio,
  type Watts,
} from '../units';

export interface SynthesisEnvironment {
  readonly starLuminosityW: Watts;
  readonly distanceToStarM: Metres;
  readonly eclipseShare: Ratio;
  readonly sinkTempK: Kelvin;
  readonly placement: OrbitalPlacement;
  readonly stationKeepingDeltaVMsPerYear: number;
}

export function synthesizeSpaceWorkParts(
  base: SpaceDesignBase,
  people: PeopleSmallFace,
  env: SynthesisEnvironment,
  address: string,
  foundedMoment: SpaceWorkRecord['foundedMoment'],
  buildDurationYears: number,
  designLifeYears: number,
  allowImagined: boolean,
): Result<SpaceWorkRecord, SpaceWorkFault> {
  if (base.imagined && !allowImagined) {
    return failed({
      kind: 'imagined-disabled',
      id: base.id,
      brokenRule: base.brokenRule ?? 'imagined base design',
    });
  }

  if (base.provisions.checkHands) {
    const rests = readBodyPath(base.body, 'rests');
    const handsRaw = readBodyPath(base.body, 'hands');
    const hands = typeof handsRaw === 'number' && handsRaw > 0 ? handsRaw : 1;
    const rawLevel = readBodyPath(base.body, 'level');
    const level = typeof rawLevel === 'number' ? rawLevel : 1;
    if (level >= 4 && !allowImagined) {
      return failed({
        kind: 'imagined-disabled',
        id: base.id,
        brokenRule: base.brokenRule ?? 'level-4 alien machine bends a physical rule',
      });
    }
    const uses = readBodyPath(base.body, 'uses');
    if (Array.isArray(uses)) {
      if (uses.includes('fire') && people.medium === 'water') {
        return failed({ kind: 'ability-shut', abilityId: 'fire', reason: 'no fire under water' });
      }
      if (uses.includes('smooth water') && people.medium !== 'water') {
        return failed({ kind: 'ability-shut', abilityId: 'smooth water', reason: 'requires water medium' });
      }
    }
    if (rests === 'held') {
      const builtThing = askAlienMachineBuild(base);
      if (!builtThing.ok) return builtThing;
      const weighedKg = builtThing.value.massKg;
      const mediumDensity = people.medium === 'water' ? 1025 : 1.2;
      // source: the space-work base audit uses a 2400 kg/m³ solid and up to two limbs per hand station.
      const rating = gripRating(weighedKg, { gravityMS2: people.homeGravityMs2, forceN: people.gripForceN,
        hands: Math.min(people.limbs, Math.max(2, hands * 2)) }, Math.max(0.05, 1 - mediumDensity / 2400));
      if (rating.loadN > rating.capacityN) return failed({ kind: 'grip-overloaded', ...rating });
    }
  }

  const mended: string[] = [...(base.mended ?? [])];
  const materials = availableMaterialsFor(people.techLevel, people.elements, allowImagined);
  const hullMaterial = bestMaterialForTension(people.techLevel, people.elements, allowImagined, people.joinStyle);
  const shieldMaterial = materials[0];
  if (!hullMaterial || !shieldMaterial) return unavailableWorkMaterial('structure and shielding', people.techLevel);
  const starFluxWm2 = starFluxAtDistanceWm2(env.starLuminosityW, env.distanceToStarM);

  const rawCrew = readBodyPath(base.body, 'need.crew');
  const crew = typeof rawCrew === 'number' && rawCrew >= 0
    ? Math.round(rawCrew)
    : base.provisions.crew;
  const perPersonW = (() => {
    const rawEach = readBodyPath(base.body, 'need.each');
    if (typeof rawEach === 'number' && rawEach > 0) return rawEach;
    return clampRange(people.powerPerPersonW * 0.65, 1800, 35000);
  })();
  const workLoadW = (() => {
    const rawWork = readBodyPath(base.body, 'need.work');
    if (typeof rawWork === 'number' && rawWork >= 0) return rawWork;
    return base.provisions.fixedWorkW ?? Math.max(8000, crew * 3200);
  })();
  const pressurePa = (() => {
    const rawP = readBodyPath(base.body, 'need.pressure');
    if (typeof rawP === 'number' && rawP > 0) return rawP;
    return crew > 0 ? people.breathPressurePa : 0;
  })();

  const habRes = buildHabitatParts(
    base,
    people,
    env,
    hullMaterial,
    shieldMaterial,
    starFluxWm2,
    crew,
    perPersonW,
    workLoadW,
    pressurePa,
    buildDurationYears,
    designLifeYears,
    allowImagined,
    mended,
  );
  if (!habRes.ok) return habRes;
  const { parts, spinState, internalPowerW, farmAreaM2, powerPlan } = habRes.value;
  const { order, berthCount, collectorAbsorbedHeatW } = buildServiceParts(
    base,
    people,
    env,
    hullMaterial,
    starFluxWm2,
    crew,
    internalPowerW,
    farmAreaM2,
    buildDurationYears,
    powerPlan,
    spinState,
    parts,
    habRes.value.order,
  );

  const driveRes = buildDriveAndThermalParts(
    base,
    people,
    env,
    hullMaterial,
    starFluxWm2,
    buildDurationYears,
    designLifeYears,
    allowImagined,
    powerPlan,
    parts,
    order,
    mended,
  );
  if (!driveRes.ok) return driveRes;
  const { propulsion, chosenDrive, propellantMassKg, radiator: rad } = driveRes.value;

  const fitted = workFittings(parts, foundedMoment);
  if (!fitted.ok) return fitted;
  const totals = sumWorkParts(parts);
  const dryMassKg = Math.max(1, fitted.value.massKg - propellantMassKg);
  const boundingBoxM: Vector3 = totals.boxM;
  const collectorPart = parts.find(p => p.powerOutW > 0 && p.areaM2 > 0 && !powerPlan.useNuclearReactor);
  const collectorAreaM2 = collectorPart ? collectorPart.areaM2 : 0;

  const thermal: ThermalBalance = {
    starFluxWm2,
    eclipseShare: env.eclipseShare,
    sinkTempK: env.sinkTempK,
    radiatorTempK: rad.radiatorTempK,
    internalPowerW: totals.powerOutW,
    absorbedSunlightW: collectorAbsorbedHeatW,
    totalHeatInW: totals.heatInW,
    totalHeatOutW: totals.heatOutW,
    radiatorAreaM2: rad.areaM2,
    collectorAreaM2,
  };

  const workImagined =
    base.imagined ||
    people.imagined ||
    chosenDrive.imagined ||
    parts.some(p => p.materialId === 'long-carbon-nanotube' || p.materialId === 'hoopstuff');

  return succeeded({
    id: `${base.id}-${(base.seed >>> 0).toString(16)}`,
    address,
    name: base.name,
    family: base.family,
    subKind: base.sourceGroup,
    want: base.wants[0] ?? 'live',
    peopleId: people.id,
    seed: base.seed,
    foundedMoment,
    buildDurationYears,
    designLifeYears,
    keptByPeople: people.activeAtMoment,
    abandonedAfterYears: people.activeAtMoment ? undefined : buildDurationYears + designLifeYears * 0.6,
    crewCapacity: crew,
    berthCount,
    medium: people.medium,
    internalPressurePa: pressurePa,
    placement: env.placement,
    parts,
    totalDryMassKg: dryMassKg,
    totalWetMassKg: totals.massKg,
    totalVolumeM3: totals.volumeM3,
    boundingBoxM,
    spanM: totals.maxSpanM,
    powerGeneratedW: totals.powerOutW,
    powerConsumedW: totals.powerInW,
    heatInW: totals.heatInW,
    heatOutW: totals.heatOutW,
    dimmedStarlightW: collectorAreaM2 * starFluxWm2,
    spin: spinState,
    thermal,
    propulsion,
    recipe: base.recipe ?? untouched(`${base.sourceGroup}:${base.id}`),
    mended,
    madeCoreLine: madeCoreAskForBase(base),
    imagined: workImagined,
    brokenRule: base.brokenRule ?? chosenDrive.brokenRule,
  });
}

export interface BaseAuditReport {
  readonly baseId: string;
  readonly family: SpaceDesignBase['family'];
  readonly sourceGroup: SpaceDesignBase['sourceGroup'];
  readonly imagined: boolean;
  readonly result: Result<SpaceWorkRecord, SpaceWorkFault>;
}

export function auditSpaceBase(base: SpaceDesignBase, allowImagined: boolean): BaseAuditReport {
  const peopleLookup = peopleSmallFaceFromBase(base.peopleId);
  const defaultPeople = listKnownBasePeoples().find(p => !p.imagined) ?? listKnownBasePeoples()[0];
  const basePeople = peopleLookup.ok ? peopleLookup.value : defaultPeople;
  if (!basePeople) {
    return {
      baseId: base.id,
      family: base.family,
      sourceGroup: base.sourceGroup,
      imagined: base.imagined,
      result: failed({ kind: 'unknown-base', id: base.peopleId }),
    };
  }
  const elevatedPeople: PeopleSmallFace = {
    ...basePeople,
    techLevel: Math.max(basePeople.techLevel, base.imagined ? 0.98 : 0.93),
  };
  const sunFlux = (readBodyPath(base.body, 'place.sun') as number | undefined) ?? 1361;
  const distM = Math.sqrt(SOLAR_LUMINOSITY_W / (4 * Math.PI * Math.max(10, sunFlux)));
  const sinkK = (readBodyPath(base.body, 'place.sink') as number | undefined) ?? 200;
  const shade = clampRatio((readBodyPath(base.body, 'place.shade') as number | undefined) ?? 0.32);

  const placement: OrbitalPlacement = {
    hostBodyId: 'audit-world',
    orbitUse: 'low',
    orbit: { a: 6.78e6, e: 0.001, inc: 0.4, node: 0, peri: 0, phase: 0 },
    altitudeM: 4.1e5,
    orbitalRadiusM: 6.78e6,
    periodS: 5560,
    airDensityAtOrbitKgM3: 1e-12,
    scaleHeightM: 58000,
    magnetosphereProtected: true,
  };

  const result = synthesizeSpaceWorkParts(
    base,
    elevatedPeople,
    {
      starLuminosityW: SOLAR_LUMINOSITY_W,
      distanceToStarM: distM,
      eclipseShare: shade,
      sinkTempK: sinkK,
      placement,
      stationKeepingDeltaVMsPerYear: 28,
    },
    `audit/${base.sourceGroup}/${base.id}`,
    0n,
    3,
    25,
    allowImagined,
  );
  return {
    baseId: base.id,
    family: base.family,
    sourceGroup: base.sourceGroup,
    imagined: base.imagined,
    result,
  };
}

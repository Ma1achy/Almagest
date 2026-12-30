import { failed, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { looseMassKg, type Body, type StarSystem, type Vector3 } from '../../../universe/systems/record';
import { buildStationsForPeople, type SpaceWorkBrief } from './design/briefs';
import type { SpaceWorkFault } from './faults';
import {
  collectorAtSwarmAddress,
  evaluateGreatWorkAtMoment,
  planSystemGreatWorks,
  type GreatWorkRecord,
  type GreatWorkStateAtMoment,
  type SwarmCollectorAtMoment,
} from './great';
import { planSystemGroundSlots, type GroundSpaceSlot } from './ground-slots';
import { workStands, evaluateWorkLifecycleAt, type WorkLifecycleSnapshot } from './lifecycle';
import {
  evaluatePlacementAtMoment,
  systemTotalStarLuminosityW,
  type OrbitalStateAtMoment,
} from './orbits';
import type { SpaceWorkRecord, WorkPart } from './design/parts';
import type { WorldPeopleRecord } from '../settlements/people';
import { makersAt, type PeopleSmallFace } from './design/people-face';
import {
  clampRatio,
  wattsToKardashev,
  type Kelvin,
  type Kilograms,
  type Metres,
  type Ratio,
  type Watts,
} from './units';

export interface SwarmShellLevelSummary {
  readonly swarmId: string;
  readonly shellIndex: number;
  readonly addressPrefix: string;
  readonly radiusM: Metres;
  readonly inclinationRad: number;
  readonly capacityCollectors: number;
  readonly builtCollectors: number;
  readonly activeMassKg: Kilograms;
  readonly activePowerW: Watts;
  readonly activeHeatOutW: Watts;
  readonly temperatureK: Kelvin;
}

export interface EvaluatedStationWork {
  readonly record: SpaceWorkRecord;
  readonly lifecycle: WorkLifecycleSnapshot;
  readonly orbitState: OrbitalStateAtMoment;
  readonly activeMassKg: Kilograms;
  readonly activePowerW: Watts;
  readonly activeHeatOutW: Watts;
  readonly activeDimmedStarlightW: Watts;
}

export interface EvaluatedGreatWork {
  readonly record: GreatWorkRecord;
  readonly state: GreatWorkStateAtMoment;
}

export interface SingleWorkMultiLevelView {
  readonly address: string;
  readonly mark: {
    readonly positionM: Vector3;
    readonly spanM: Metres;
    readonly massKg: Kilograms;
    readonly powerW: Watts;
    readonly heatOutW: Watts;
  };
  readonly box: {
    readonly positionM: Vector3;
    readonly boundingBoxM: Vector3;
    readonly massKg: Kilograms;
    readonly powerW: Watts;
    readonly heatOutW: Watts;
  };
  readonly parts: {
    readonly items: readonly WorkPart[];
    readonly sumMassKg: Kilograms;
    readonly sumPowerOutW: Watts;
    readonly sumPowerInW: Watts;
    readonly sumHeatInW: Watts;
    readonly sumHeatOutW: Watts;
  };
}

export interface SystemSpaceWorks {
  readonly systemAddress: string;
  readonly moment: Moment;
  readonly present: boolean;
  readonly peoples: readonly PeopleSmallFace[];
  readonly briefs: readonly SpaceWorkBrief[];
  readonly stations: readonly EvaluatedStationWork[];
  readonly greatWorks: readonly EvaluatedGreatWork[];
  readonly swarmShells: readonly SwarmShellLevelSummary[];
  readonly groundSlots: readonly GroundSpaceSlot[];
  readonly refusals: readonly { readonly item: string; readonly fault: SpaceWorkFault }[];
  readonly availableSystemMassKg: Kilograms;
  readonly uncommittedSystemMassKg: Kilograms;
  readonly totalStationMassKg: Kilograms;
  readonly totalGreatWorkMassKg: Kilograms;
  readonly totalGroundSlotMassKg: Kilograms;
  readonly totalBuiltMassKg: Kilograms;
  readonly naturalStarLuminosityW: Watts;
  readonly totalDimmedStarlightW: Watts;
  readonly visibleStarLuminosityW: Watts;
  readonly dimmedShare: Ratio;
  readonly totalWasteHeatW: Watts;
  readonly systemKardashev: number;
}

export function standingStations(works: SystemSpaceWorks): readonly EvaluatedStationWork[] {
  return works.stations.filter(({ lifecycle }) => workStands(lifecycle.stage));
}

export interface RegionSpaceWorksSummary {
  readonly regionAddress: string;
  readonly moment: Moment;
  readonly systemCount: number;
  readonly inhabitedSystemCount: number;
  readonly peopleCount: number;
  readonly stationCount: number;
  readonly greatWorkCount: number;
  readonly swarmShellCount: number;
  readonly groundSlotCount: number;
  readonly totalBuiltMassKg: Kilograms;
  readonly totalNaturalStarlightW: Watts;
  readonly totalDimmedStarlightW: Watts;
  readonly totalVisibleStarlightW: Watts;
  readonly totalWasteHeatW: Watts;
  readonly maxKardashev: number;
}

export function singleWorkMultiLevelView(
  evaluated: EvaluatedStationWork,
): SingleWorkMultiLevelView {
  let sumMassKg = 0;
  let sumPowerOutW = 0;
  let sumPowerInW = 0;
  let sumHeatInW = 0;
  let sumHeatOutW = 0;
  for (const part of evaluated.record.parts) {
    sumMassKg += part.massKg;
    sumPowerOutW += part.powerOutW;
    sumPowerInW += part.powerInW;
    sumHeatInW += part.heatInW;
    sumHeatOutW += part.heatOutW;
  }
  return {
    address: evaluated.record.address,
    mark: {
      positionM: evaluated.orbitState.systemPositionM,
      spanM: evaluated.record.spanM,
      massKg: sumMassKg,
      powerW: sumPowerOutW,
      heatOutW: sumHeatOutW,
    },
    box: {
      positionM: evaluated.orbitState.systemPositionM,
      boundingBoxM: evaluated.record.boundingBoxM,
      massKg: sumMassKg,
      powerW: sumPowerOutW,
      heatOutW: sumHeatOutW,
    },
    parts: {
      items: evaluated.record.parts,
      sumMassKg,
      sumPowerOutW,
      sumPowerInW,
      sumHeatInW,
      sumHeatOutW,
    },
  };
}

export interface PeopleHere { readonly body: Body; readonly record: WorldPeopleRecord }

export function evaluateSystemSpaceWorks(system: StarSystem, systemAddress: string, at: Moment, here: readonly PeopleHere[], allowImagined: boolean): SystemSpaceWorks {
  const naturalStarLuminosityW = systemTotalStarLuminosityW(system), availableSystemMassKg = looseMassKg(system, here[0]?.body);
  const peoples: PeopleSmallFace[] = [], briefs: SpaceWorkBrief[] = [], stations: EvaluatedStationWork[] = [], greatWorks: EvaluatedGreatWork[] = [], swarmShells: SwarmShellLevelSummary[] = [], groundSlots: GroundSpaceSlot[] = [], refusals: { item: string; fault: SpaceWorkFault }[] = [];
  let leftKg = availableSystemMassKg, peoplesPowerW = 0;

  for (const { body, record } of here) {
    const now = makersAt(record, at, system.spec.elements), made = buildStationsForPeople(system, body, record, systemAddress, allowImagined), kept: SpaceWorkRecord[] = [];
    if (now) { peoples.push(now); peoplesPowerW += now.totalPowerW; }
    briefs.push(...made.briefs);
    refusals.push(...made.refusals.map(r => ({ item: r.briefId, fault: r.fault })));
    for (const work of made.works) {
      if (work.totalWetMassKg > leftKg) { refusals.push({ item: work.id, fault: { kind: 'insufficient-system-mass', workKind: work.family, neededKg: work.totalWetMassKg, availableKg: leftKg } }); continue; }
      leftKg -= work.totalWetMassKg;
      kept.push(work);
      const lifecycle = evaluateWorkLifecycleAt(work, at), stands = workStands(lifecycle.stage);
      stations.push({ record: work, lifecycle, orbitState: evaluatePlacementAtMoment(system, work.placement, at, lifecycle.currentOrbitalRadiusM), activeMassKg: lifecycle.currentMassKg, activePowerW: lifecycle.activePowerW, activeHeatOutW: lifecycle.activeHeatOutW,
        activeDimmedStarlightW: stands ? work.dimmedStarlightW * lifecycle.builtShare * lifecycle.intactShare : 0 });
    }
    const great = planSystemGreatWorks(system, body, record, systemAddress, leftKg, allowImagined);
    leftKg = great.remainingMassKg;
    refusals.push(...great.refusals.map(r => ({ item: `${body.id}:${r.kind}`, fault: r.fault })));
    for (const work of great.works) {
      const state = evaluateGreatWorkAtMoment(work, at);
      greatWorks.push({ record: work, state });
      for (const [i, shell] of (work.swarmShells ?? []).entries()) {
        const built = state.builtCollectorsByShell[i] ?? 0, powerW = built * shell.singleCollectorPowerW;
        swarmShells.push({ swarmId: work.id, shellIndex: i, addressPrefix: shell.addressPrefix, radiusM: shell.radiusM, inclinationRad: shell.inclinationRad, capacityCollectors: shell.capacityCollectors, builtCollectors: built, activeMassKg: built * shell.singleCollectorMassKg, activePowerW: powerW, activeHeatOutW: powerW, temperatureK: shell.equilibriumTempK });
      }
    }
    const slots = planSystemGroundSlots(system, body, record, kept, great.works, systemAddress, at);
    if (!slots.ok) {
      refusals.push({ item: body.id + ' ground works', fault: slots.error });
      continue;
    }
    for (const slot of slots.value) {
      if (slot.massKg > leftKg) {
        refusals.push({ item: slot.address, fault: { kind: 'insufficient-system-mass', workKind: slot.kind, neededKg: slot.massKg, availableKg: leftKg } });
        continue;
      }
      leftKg -= slot.massKg;
      if (slot.foundedMoment <= at) groundSlots.push(slot);
    }
  }

  const sum = <T>(items: readonly T[], of: (item: T) => number) => items.reduce((n, item) => n + of(item), 0);
  const totalStationMassKg = sum(stations, s => s.activeMassKg), totalGreatWorkMassKg = sum(greatWorks, g => g.state.activeMassKg), totalGroundSlotMassKg = sum(groundSlots, g => g.activeAtMoment ? g.massKg : 0);
  const totalDimmedStarlightW = Math.min(naturalStarLuminosityW, sum(stations, s => s.activeDimmedStarlightW) + sum(greatWorks, g => g.state.activeDimmedStarlightW));
  return {
    systemAddress, moment: at, present: here.length > 0, peoples, briefs, stations, greatWorks, swarmShells, groundSlots, refusals, availableSystemMassKg, uncommittedSystemMassKg: leftKg, totalStationMassKg, totalGreatWorkMassKg, totalGroundSlotMassKg,
    totalBuiltMassKg: totalStationMassKg + totalGreatWorkMassKg + totalGroundSlotMassKg, naturalStarLuminosityW, totalDimmedStarlightW, visibleStarLuminosityW: naturalStarLuminosityW - totalDimmedStarlightW, dimmedShare: clampRatio(totalDimmedStarlightW / Math.max(1, naturalStarLuminosityW)),
    totalWasteHeatW: sum(stations, s => s.activeHeatOutW) + sum(greatWorks, g => g.state.activeHeatOutW), systemKardashev: wattsToKardashev(peoplesPowerW),
  };
}

export function querySwarmCollectorByAddress(
  system: StarSystem,
  systemWorks: SystemSpaceWorks,
  collectorAddress: string,
): Result<SwarmCollectorAtMoment, SpaceWorkFault> {
  const match = /^(.*)\/shell\/(\d+)\/collector\/(\d+)$/.exec(collectorAddress);
  if (!match) {
    return failed({
      kind: 'unknown-address',
      address: collectorAddress,
      reason: 'expected <swarmAddress>/shell/<shellIndex>/collector/<collectorIndex>',
    });
  }
  const swarmAddr = match[1]!;
  const shellIdx = Number(match[2]!);
  const colIdx = Number(match[3]!);
  const foundSwarm = systemWorks.greatWorks.find(
    gw => gw.record.kind === 'stellar-swarm' && gw.record.address === swarmAddr,
  );
  if (!foundSwarm) {
    return failed({
      kind: 'unknown-address',
      address: collectorAddress,
      reason: `no stellar swarm at ${swarmAddr}`,
    });
  }
  return collectorAtSwarmAddress(system, foundSwarm.record, shellIdx, colIdx, systemWorks.moment);
}

export function summarizeRegionSpaceWorks(
  regionAddress: string,
  evaluatedSystems: readonly SystemSpaceWorks[],
  atMoment: Moment,
): RegionSpaceWorksSummary {
  let inhabitedSystemCount = 0;
  let peopleCount = 0;
  let stationCount = 0;
  let greatWorkCount = 0;
  let swarmShellCount = 0;
  let groundSlotCount = 0;
  let totalBuiltMassKg = 0;
  let totalNaturalStarlightW = 0;
  let totalDimmedStarlightW = 0;
  let totalVisibleStarlightW = 0;
  let totalWasteHeatW = 0;
  let maxKardashev = 0;

  for (const sys of evaluatedSystems) {
    if (sys.present) inhabitedSystemCount++;
    peopleCount += sys.peoples.length;
    stationCount += sys.stations.length;
    greatWorkCount += sys.greatWorks.length;
    swarmShellCount += sys.swarmShells.length;
    groundSlotCount += sys.groundSlots.length;
    totalBuiltMassKg += sys.totalBuiltMassKg;
    totalNaturalStarlightW += sys.naturalStarLuminosityW;
    totalDimmedStarlightW += sys.totalDimmedStarlightW;
    totalVisibleStarlightW += sys.visibleStarLuminosityW;
    totalWasteHeatW += sys.totalWasteHeatW;
    if (sys.systemKardashev > maxKardashev) maxKardashev = sys.systemKardashev;
  }

  return {
    regionAddress,
    moment: atMoment,
    systemCount: evaluatedSystems.length,
    inhabitedSystemCount,
    peopleCount,
    stationCount,
    greatWorkCount,
    swarmShellCount,
    groundSlotCount,
    totalBuiltMassKg,
    totalNaturalStarlightW,
    totalDimmedStarlightW,
    totalVisibleStarlightW,
    totalWasteHeatW,
    maxKardashev,
  };
}


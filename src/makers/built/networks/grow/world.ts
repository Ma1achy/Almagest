import { clamp } from '../../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../../core/result';
import { placeKey, placeParts } from '../../../../universe/address/place-key';
import type { WorldCivilisation } from '../../settlements/world';
import { choosePeopleNetSuite, type PeopleNetChoice } from '../choice';
import { buildRegionInfrastructure, type RegionInfrastructure } from './region';
import {
  buildStarSectorInfrastructure,
  unifiedScaleForKardashev,
  type StarSectorFace,
  type StarSectorInfrastructure,
} from './space';
import { buildWorldScaleNets } from './world-nets';
import { buildSystemInfrastructure, type SystemInfrastructure, type SystemSpace } from './system';
import type { TownInfrastructure } from './town/context';
import type {
  InfrastructureFault,
  InfrastructureSlot,
  Net,
  NetKindId,
  NetScale,
  SolvedNet,
  WorldEnvironmentImpact,
} from '../types';

export interface WorldInfrastructureOptions {
  readonly space?: SystemSpace;
  readonly starSector?: StarSectorFace;
  readonly cutIds?: ReadonlySet<string>;
}

export interface WorldInfrastructure {
  readonly bodyAddress: string;
  readonly systemAddress: string;
  readonly worldCiv: WorldCivilisation;
  readonly choice: PeopleNetChoice;
  readonly unifiedAtScale: NetScale;
  readonly regions: readonly RegionInfrastructure[];
  readonly worldNets: readonly Net[];
  readonly worldSolvedByKind: Readonly<Partial<Record<NetKindId, SolvedNet>>>;
  readonly system: SystemInfrastructure;
  readonly stars: StarSectorInfrastructure | null;
  readonly slots: readonly InfrastructureSlot[];
  readonly environment: WorldEnvironmentImpact;
  readonly totalTownDemandByKind: Readonly<Partial<Record<NetKindId, number>>>;
  readonly totalTownDeliveredByKind: Readonly<Partial<Record<NetKindId, number>>>;
}

export function buildWorldInfrastructure(
  worldCiv: WorldCivilisation | null,
  peoplesRarity: number,
  options: WorldInfrastructureOptions = {},
): Result<WorldInfrastructure, InfrastructureFault> {
  const towns = infrastructureByTown(worldCiv, peoplesRarity, options);
  let next = towns.next();
  while (!next.done) next = towns.next();
  return next.value;
}

export function* infrastructureByTown(
  worldCiv: WorldCivilisation | null,
  peoplesRarity: number,
  options: WorldInfrastructureOptions = {},
): Generator<void, Result<WorldInfrastructure, InfrastructureFault>> {
  if (peoplesRarity <= 0 && !worldCiv) {
    return failed({ kind: 'peoples-off' });
  }
  if (!worldCiv) {
    return failed({
      kind: 'absent-on-world',
      bodyAddress: 'unknown',
      why: 'peoples are absent on this world at the current rarity and causes',
    });
  }

  const choice = choosePeopleNetSuite(
    worldCiv.record,
    worldCiv.causes,
    worldCiv.snapshot,
  );

  const regions: RegionInfrastructure[] = [];
  for (const reg of worldCiv.regions) {
    regions.push(yield* buildRegionInfrastructure(
      reg,
      worldCiv.causes,
      worldCiv.record,
      worldCiv.snapshot,
      options.cutIds,
    ));
  }

  const worldScale = buildWorldScaleNets(
    worldCiv.causes.bodyAddress,
    regions,
    worldCiv.causes,
    worldCiv.record,
    worldCiv.snapshot,
    options.cutIds,
  );

  const { bodyAddress } = worldCiv.causes;
  const parts = placeParts(bodyAddress);
  const parentPrefix = bodyAddress.split('/').slice(0, -1).join('/');
  const starAddress = parts.ok && parts.value.star ? placeKey({ galaxy: parts.value.galaxy, star: parts.value.star }) : undefined;
  const systemAddress = options.space?.works.systemAddress ?? starAddress ?? (parentPrefix || `${bodyAddress}/system`);

  const system = buildSystemInfrastructure(
    systemAddress,
    worldCiv.causes,
    worldCiv.record,
    worldCiv.snapshot.moment,
    choice,
    options.space ?? null,
    options.cutIds,
  );

  const stars = options.starSector
    ? buildStarSectorInfrastructure(
        options.starSector,
        worldCiv.record,
        worldCiv.snapshot.moment,
        worldCiv.snapshot.elapsedYears,
        options.cutIds,
      )
    : null;

  const unifiedAtScale = unifiedScaleForKardashev(
    worldCiv.snapshot.kardashev,
    Boolean(stars && stars.nets.length > 0),
  );

  const totalTownDemandByKind: Partial<Record<NetKindId, number>> = {};
  const totalTownDeliveredByKind: Partial<Record<NetKindId, number>> = {};
  for (const kind of choice.activeKinds) {
    totalTownDemandByKind[kind] = regions.reduce((s, r) => s + (r.totalDemandByKind[kind] ?? 0), 0);
    totalTownDeliveredByKind[kind] = regions.reduce((s, r) => s + (r.totalDeliveredByKind[kind] ?? 0), 0);
  }

  const slots: InfrastructureSlot[] = [
    ...regions.flatMap(r => r.slots),
    ...system.slots,
    ...(stars?.slots ?? []),
  ];

  const nightLightPowerW = regions.reduce((s, r) => s + r.nightLightPowerW, 0);
  const beamedPowerW = (system.solvedByKind.power?.totalUserDelivered ?? 0) * 1000;
  const wasteHeatPowerW = regions.reduce((s, r) => s + r.wasteHeatPowerW, 0) + beamedPowerW;
  const smokeFluxKgS = regions.reduce((s, r) => s + r.smokeFluxKgS, 0);

  // source: planet surface area 4 * pi * R^2.
  const planetAreaM2 = Math.max(1, 4 * Math.PI * worldCiv.causes.radiusM * worldCiv.causes.radiusM);
  const thermalHeatFluxWm2 = wasteHeatPowerW / planetAreaM2;
  const nightSkyGlowWm2 = nightLightPowerW / planetAreaM2;

  const waterWithdrawnLps = regions.reduce(
    (s, r) => s + r.towns.reduce((ts, t) => ts + (t.solvedByKind.water?.totalSourceIn ?? 0), 0),
    0,
  );
  const riverWithdrawalM3S = waterWithdrawnLps * 1e-3;

  let canalDiversionLps = 0;
  let untreatedWasteLps = 0;
  let totalWasteLps = 0;
  let damCount = 0;
  let barrierLengthM = 0;
  let totalRegionAreaM2 = 0;

  for (const reg of regions) {
    totalRegionAreaM2 += 4 * reg.grid.halfExtentM * reg.grid.halfExtentM;
    for (const net of reg.nets) {
      if (net.kind === 'ways' || net.kind === 'walls') {
        for (const l of net.links) {
          if (l.subkind === 'rail' || l.subkind === 'canal' || l.subkind === 'dyke' || l.subkind === 'storm-wall') {
            barrierLengthM += l.lengthM;
          }
        }
      }
      if (net.kind === 'water') {
        damCount += net.nodes.filter(n => n.subkind === 'dam' && n.state !== 'ruined').length;
      }
    }
    for (const town of reg.towns) {
      const wSolved = town.solvedByKind.water;
      if (wSolved) {
        for (const l of wSolved.net.links) {
          if (l.subkind === 'canal-to-field') {
            canalDiversionLps += wSolved.linkFlows[l.id]?.flowIn ?? 0;
          }
        }
        damCount += wSolved.net.nodes.filter(n => n.subkind === 'dam' && n.state !== 'ruined').length;
      }
      const wasteSolved = town.solvedByKind.waste;
      if (wasteSolved) {
        const inflow = wasteSolved.totalSourceIn;
        totalWasteLps += inflow;
        const cleanNode = wasteSolved.net.nodes.find(n => n.subkind === 'clean-works' && n.state === 'working');
        const cleanedShare = cleanNode ? cleanNode.treatmentShare : 0;
        untreatedWasteLps += inflow * (1 - cleanedShare);
      }
    }
  }

  const canalDiversionM3S = canalDiversionLps * 1e-3;
  const untreatedEffluentM3S = untreatedWasteLps * 1e-3;
  const returnFlowM3S = Math.max(0, totalWasteLps * 1e-3);
  const damStorageM3 = damCount * 2.4e6;
  const corridorDensityPerM = barrierLengthM / Math.max(1e6, totalRegionAreaM2);
  const habitatFragmentationShare = clamp(corridorDensityPerM * 850, 0, 1);
  const waterQualityShare = clamp(1 - untreatedEffluentM3S / Math.max(0.05, riverWithdrawalM3S + 0.2), 0, 1);

  const environment: WorldEnvironmentImpact = {
    nightLightPowerW,
    wasteHeatPowerW,
    thermalHeatFluxWm2,
    smokeFluxKgS,
    riverWithdrawalM3S,
    canalDiversionM3S,
    returnFlowM3S,
    untreatedEffluentM3S,
    damStorageM3,
    habitatFragmentationShare,
    waterQualityShare,
    nightSkyGlowWm2,
  };

  return succeeded({
    bodyAddress: worldCiv.causes.bodyAddress,
    systemAddress,
    worldCiv,
    choice,
    unifiedAtScale,
    regions,
    worldNets: worldScale.nets,
    worldSolvedByKind: worldScale.solvedByKind,
    system,
    stars,
    slots,
    environment,
    totalTownDemandByKind,
    totalTownDeliveredByKind,
  });
}

export function findTownInfrastructure(
  worldInfra: WorldInfrastructure,
  townAddress: string,
): TownInfrastructure | null {
  for (const reg of worldInfra.regions) {
    for (const town of reg.towns) {
      if (town.townAddress === townAddress) return town;
    }
  }
  return null;
}

export function allNetsInWorld(worldInfra: WorldInfrastructure): readonly Net[] {
  return [
    ...(worldInfra.stars?.nets ?? []),
    ...worldInfra.system.nets,
    ...worldInfra.worldNets,
    ...worldInfra.regions.flatMap(r => r.nets),
    ...worldInfra.regions.flatMap(r => r.towns.flatMap(t => t.nets)),
  ];
}

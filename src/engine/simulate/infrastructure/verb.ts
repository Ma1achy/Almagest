import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import {
  allNetsInWorld,
  findNetKindRecord,
  findTownInfrastructure,
  simulateCut,
  traceTapToSource,
  type InfrastructureFault,
  type Net,
  type NetKindId,
  type SolvedNet,
  type WorldInfrastructure,
} from '../../../makers/built/infrastructure';
import type { InfrastructureCostReport } from '../../run/level/cost';

export type InfrastructureVerbAction =
  | 'summary'
  | 'net'
  | 'trace'
  | 'cut'
  | 'years'
  | 'slots'
  | 'why';

export interface InfrastructureVerbRequest {
  readonly action: InfrastructureVerbAction;
  readonly address?: string;
  readonly netKind?: string;
  readonly targetId?: string;
  readonly cutIds?: readonly string[];
}

export interface InfrastructureVerbAnswer {
  readonly action: InfrastructureVerbAction;
  readonly data: unknown;
  readonly why: readonly string[];
}

export function sayInfrastructureFault(fault: InfrastructureFault): string {
  switch (fault.kind) {
    case 'peoples-off':
      return 'peoples and their infrastructure are off at rarity 0';
    case 'absent-on-world':
      return `no infrastructure on ${fault.bodyAddress}: ${fault.why}`;
    case 'unknown-address':
      return `no infrastructure scope or work at address ${fault.address}`;
    case 'unknown-net-kind':
      return `unknown net kind ${fault.netKind}`;
    case 'unknown-node':
      return `unknown node ${fault.nodeId} in ${fault.netId}`;
    case 'unknown-link':
      return `unknown link or node ${fault.linkId} in ${fault.netId}`;
    case 'invalid-action':
      return `unknown infrastructure action ${fault.action}; use summary, net, trace, cut, years, slots or why`;
    default:
      return unhandled(fault);
  }
}

function findScopeNets(
  world: WorldInfrastructure,
  address: string | undefined,
): {
  readonly nets: readonly Net[];
  readonly solvedByKind: Readonly<Partial<Record<NetKindId, SolvedNet>>>;
  readonly centreDir: readonly [number, number, number];
} | null {
  if (!address || address === world.bodyAddress) {
    const firstTown = world.regions[0]?.towns[0];
    if (firstTown && !address) {
      return {
        nets: firstTown.nets,
        solvedByKind: firstTown.solvedByKind,
        centreDir: world.regions[0]!.centreDir,
      };
    }
    return {
      nets: world.worldNets,
      solvedByKind: world.worldSolvedByKind,
      centreDir: world.regions[0]?.centreDir ?? [1, 0, 0],
    };
  }
  if (address === world.systemAddress) {
    return {
      nets: world.system.nets,
      solvedByKind: world.system.solvedByKind,
      centreDir: [1, 0, 0],
    };
  }
  if (world.stars && address === world.stars.sectorAddress) {
    return {
      nets: world.stars.nets,
      solvedByKind: world.stars.solvedByKind,
      centreDir: [1, 0, 0],
    };
  }
  for (const reg of world.regions) {
    if (reg.regionAddress === address) {
      return { nets: reg.nets, solvedByKind: reg.solvedByKind, centreDir: reg.centreDir };
    }
    for (const town of reg.towns) {
      if (town.townAddress === address) {
        return { nets: town.nets, solvedByKind: town.solvedByKind, centreDir: reg.centreDir };
      }
    }
  }
  return null;
}

export function runInfrastructureVerb(
  request: InfrastructureVerbRequest,
  world: WorldInfrastructure | null,
  peoplesRarity = 1,
  costReport?: InfrastructureCostReport,
): Result<InfrastructureVerbAnswer, InfrastructureFault> {
  if (!world) {
    if (peoplesRarity <= 0) return failed({ kind: 'peoples-off' });
    return failed({
      kind: 'absent-on-world',
      bodyAddress: request.address ?? 'current-world',
      why: 'peoples are absent on this world',
    });
  }

  switch (request.action) {
    case 'summary': {
      const allNets = allNetsInWorld(world);
      const townCount = world.regions.reduce((s, r) => s + r.towns.length, 0);
      const sicknessCount = world.regions.reduce(
        (s, r) => s + r.towns.reduce((ts, t) => ts + (t.solvedByKind.water?.sickness.length ?? 0), 0),
        0,
      );
      return succeeded({
        action: 'summary',
        data: {
          bodyAddress: world.bodyAddress,
          systemAddress: world.systemAddress,
          unifiedAtScale: world.unifiedAtScale,
          activeKinds: world.choice.activeKinds,
          usesLamps: world.choice.usesLamps,
          pipesAir: world.choice.pipesAir,
          pipesSound: world.choice.pipesSound,
          pipesDaylight: world.choice.pipesDaylight,
          totalNets: allNets.length,
          regions: world.regions.length,
          towns: townCount,
          slots: world.slots.length,
          deadRelaysStillTurning: world.system.deadRelaysStillTurning,
          liftStands: world.system.liftStands,
          sicknessIncidents: sicknessCount,
          totalTownDemandByKind: world.totalTownDemandByKind,
          totalTownDeliveredByKind: world.totalTownDeliveredByKind,
          environment: world.environment,
          cost: costReport ?? null,
        },
        why: [...world.choice.reasons, world.system.why],
      });
    }

    case 'net': {
      const scope = findScopeNets(world, request.address);
      if (!scope) return failed({ kind: 'unknown-address', address: request.address ?? '' });
      let kindFilter: NetKindId | undefined;
      if (request.netKind) {
        const checked = findNetKindRecord(request.netKind);
        if (!checked.ok) return checked;
        kindFilter = checked.value.id;
      }
      const chosenNets = kindFilter ? scope.nets.filter(n => n.kind === kindFilter) : scope.nets;
      return succeeded({
        action: 'net',
        data: chosenNets.map(net => {
          const solved = scope.solvedByKind[net.kind];
          return {
            id: net.id,
            kind: net.kind,
            unit: net.unit,
            scale: net.scale,
            nodes: net.nodes.length,
            links: net.links.length,
            totalIn: (solved?.totalSourceIn ?? 0) + (solved?.totalStoreDischarged ?? 0),
            totalOut: (solved?.totalUserDelivered ?? 0) + (solved?.totalStoreCharged ?? 0),
            totalLosses: solved?.totalLosses ?? 0,
            totalPumpPowerUsedW: solved?.totalPumpPowerUsedW ?? 0,
            failedNodes: solved?.failedNodeIds.length ?? 0,
            sickness: solved?.sickness ?? [],
          };
        }),
        why: chosenNets.flatMap(n => n.reasons),
      });
    }

    case 'trace': {
      const scope = findScopeNets(world, request.address);
      if (!scope) return failed({ kind: 'unknown-address', address: request.address ?? '' });
      let preferred: NetKindId | undefined;
      if (request.netKind) {
        const checked = findNetKindRecord(request.netKind);
        if (!checked.ok) return checked;
        preferred = checked.value.id;
      }
      const defaultTarget =
        request.targetId ??
        scope.nets.find(n => n.kind === (preferred ?? 'water'))?.nodes.find(n => n.role === 'user')?.id ??
        '';
      const traced = traceTapToSource(scope.solvedByKind, defaultTarget, preferred);
      if (!traced.ok) return traced;
      return succeeded({
        action: 'trace',
        data: traced.value,
        why: traced.value.why,
      });
    }

    case 'cut': {
      const scope = findScopeNets(world, request.address);
      if (!scope) return failed({ kind: 'unknown-address', address: request.address ?? '' });
      const cutList =
        request.cutIds && request.cutIds.length > 0
          ? request.cutIds
          : scope.nets[0]?.links[0]
            ? [scope.nets[0].links[0].id]
            : [];
      const cutResult = simulateCut(scope.nets, cutList, {
        gravityMs2: world.worldCiv.causes.gravityMs2,
        centreDir: scope.centreDir,
        people: world.worldCiv.record.baseRecord,
      });
      if (!cutResult.ok) return cutResult;
      return succeeded({
        action: 'cut',
        data: {
          cutIds: cutResult.value.cutIds,
          newlyFailedNodeIds: cutResult.value.newlyFailedNodeIds,
          degradedNodeIds: cutResult.value.degradedNodeIds,
          unaffectedSatisfiedCount: cutResult.value.unaffectedSatisfiedNodeIds.length,
          affectedNetKinds: cutResult.value.affectedNetKinds,
          newSickness: cutResult.value.newSickness,
          estimatedMendDurationS: cutResult.value.estimatedMendDurationS,
          givenUpNodeIds: cutResult.value.givenUpNodeIds,
        },
        why: cutResult.value.why,
      });
    }

    case 'years': {
      const town = request.address
        ? findTownInfrastructure(world, request.address)
        : world.regions[0]?.towns[0] ?? null;
      const nets = town ? town.nets : allNetsInWorld(world);
      const works = nets.flatMap(n =>
        n.nodes
          .filter(node => node.role !== 'user' && node.role !== 'junction')
          .map(node => ({
            id: node.id,
            netKind: node.netKind,
            subkind: node.subkind,
            builtYear: node.builtYear,
            bestYears: node.bestYears,
            ruinedYear: node.ruinedYear,
            reusedYear: node.reusedYear,
            condition: node.condition,
            state: node.state,
            stillTurning: node.stillTurning,
          })),
      );
      return succeeded({
        action: 'years',
        data: {
          elapsedYears: world.worldCiv.snapshot.elapsedYears,
          works,
          deadRelaysStillTurning: world.system.deadRelaysStillTurning,
        },
        why: works.slice(0, 8).map(w => `${w.id}: ${w.state} (built yr ${w.builtYear})`),
      });
    }

    case 'slots':
      return succeeded({
        action: 'slots',
        data: {
          count: world.slots.length,
          slots: world.slots,
        },
        why: world.slots.slice(0, 8).map(s => `${s.address} -> ${s.designBaseId}: ${s.why}`),
      });

    case 'why': {
      if (request.address) {
        const town = findTownInfrastructure(world, request.address);
        if (town) {
          return succeeded({
            action: 'why',
            data: {
              townAddress: town.townAddress,
              growthLimit: town.growthLimit,
              activeKinds: town.choice.activeKinds,
              nonCompliantHouses: town.houses.filter(h => !h.compliant).length,
            },
            why: [town.growthLimit.why, ...town.choice.reasons],
          });
        }
      }
      return succeeded({
        action: 'why',
        data: {
          bodyAddress: world.bodyAddress,
          unifiedAtScale: world.unifiedAtScale,
          liftStands: world.system.liftStands,
        },
        why: [...world.choice.reasons, world.system.why],
      });
    }

    default:
      return failed({ kind: 'invalid-action', action: String(request.action) });
  }
}

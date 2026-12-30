import type { CivilisationSnapshot, WorldCauses, WorldPeopleRecord } from '../../settlements/people/index';
import type { SettlementSite } from '../../settlements/siting/sites';
import type { RegionGrid } from '../../settlements/siting/terrain';
import type { TownPlan } from '../../settlements/town';
import type { UnitDir3 } from '../../settlements/units';
import { solveCoupledNets } from '../flow/coupled';
import type { FlowSolveContext } from '../flow/index';
import { NET_KIND_RECORDS } from '../kinds';
import type { Net, NetKindId, NetLink, NetNode } from '../types';
import { buildTownCivicHub } from './town/civic-nets';
import { createTownBuildContext, type TownInfrastructure } from './town/context';
import { buildTownFuelHub, buildTownHeatHub } from './town/fuel-heat-nets';
import { buildTownPowerHub } from './town/power-net';
import { attachStreetsAndPlots } from './town/streets';
import { summarizeTownInfrastructure } from './town/summary';
import { buildTownWasteHub, buildTownWaterHub } from './town/water-nets';

export function buildTownInfrastructure(
  town: TownPlan,
  site: SettlementSite,
  grid: RegionGrid,
  causes: WorldCauses,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  centreDir: UnitDir3,
  cutIds?: ReadonlySet<string>,
): TownInfrastructure {
  const ctx = createTownBuildContext(town, site, grid, causes, peopleRecord, snapshot);
  const nets: Net[] = [];
  const streetPipeIdsByStreet = new Map<string, Partial<Record<NetKindId, string>>>();
  for (const s of town.streets) streetPipeIdsByStreet.set(s.id, {});

  for (const kind of town.camp ? [] : ctx.choice.activeKinds) {
    const nodes: NetNode[] = [];
    const links: NetLink[] = [];
    const reasons: string[] = [];
    const netId = `${town.address}/net/${kind}`;

    let hubNodeId: string | undefined;
    if (kind === 'water') {
      hubNodeId = buildTownWaterHub(ctx, netId, nodes, links, reasons);
    } else if (kind === 'waste') {
      hubNodeId = buildTownWasteHub(ctx, netId, nodes, reasons);
    } else if (kind === 'power') {
      hubNodeId = buildTownPowerHub(ctx, netId, nodes, links);
    } else if (kind === 'fuel') {
      hubNodeId = buildTownFuelHub(ctx, netId, nodes, links);
    } else if (kind === 'heat') {
      hubNodeId = buildTownHeatHub(ctx, netId, nodes, links);
    } else {
      hubNodeId = buildTownCivicHub(ctx, kind, netId, nodes, links);
    }

    if (hubNodeId === undefined) continue;
    attachStreetsAndPlots(ctx, kind, netId, hubNodeId, nodes, links, reasons, streetPipeIdsByStreet);

    nets.push({
      id: netId,
      kind,
      unit: NET_KIND_RECORDS[kind].unit,
      scale: 'town',
      scopeAddress: town.address,
      moment: town.queryMoment,
      ageYears: ctx.ageYears,
      nodes,
      links,
      reasons,
    });
  }

  const solveContext: FlowSolveContext = {
    gravityMs2: causes.gravityMs2,
    centreDir,
    people: peopleRecord.baseRecord,
    cutIds,
    hydrology: { grid },
  };
  const solvedByKind = solveCoupledNets(nets, solveContext);

  return summarizeTownInfrastructure(ctx, nets, solvedByKind, streetPipeIdsByStreet);
}

import { clamp } from '../../../../../core/math/vec';
import { byName } from '../../../../../core/random/chain';
import type { CivilisationSnapshot, WorldCauses, WorldPeopleRecord } from '../../../settlements/people/index';
import type { SettlementSite } from '../../../settlements/siting/sites';
import type { RegionGrid } from '../../../settlements/siting/terrain';
import type { TownPlan, TownPlot, TownStreet } from '../../../settlements/town';
import { distance2M, type LocalPoint2, type Metres, type Years } from '../../../settlements/units';
import { stampAgedElement } from '../../age';
import { matchDesignBaseForWork } from '../../bases';
import { choosePeopleNetSuite, type PeopleNetChoice } from '../../choice';
import { partSpecOf } from '../../kinds';
import { builtFrom, netStagesOf, type NetStages } from '../../stages';
import type {
  HouseServiceReading,
  InfrastructureSlot,
  KeeperKind,
  Net,
  NetKindId,
  NetLink,
  NetNode,
  NetNodeRole,
  SolvedNet,
  TownGrowthLimit,
} from '../../types';

export interface StreetCorridorSummary {
  readonly streetId: string;
  readonly address: string;
  readonly builtYear: Years;
  readonly points: readonly LocalPoint2[];
  readonly elevationsM: readonly Metres[];
  readonly plotIds: readonly string[];
  readonly pipeIdsByKind: Readonly<Partial<Record<NetKindId, string>>>;
  readonly demandByKind: Readonly<Partial<Record<NetKindId, number>>>;
  readonly deliveredByKind: Readonly<Partial<Record<NetKindId, number>>>;
}

export interface TownInfrastructure {
  readonly townAddress: string;
  readonly site: SettlementSite;
  readonly town: TownPlan;
  readonly choice: PeopleNetChoice;
  readonly nets: readonly Net[];
  readonly solvedByKind: Readonly<Partial<Record<NetKindId, SolvedNet>>>;
  readonly streets: readonly StreetCorridorSummary[];
  readonly houses: readonly HouseServiceReading[];
  readonly slots: readonly InfrastructureSlot[];
  readonly growthLimit: TownGrowthLimit;
  readonly nightLightPowerW: number;
  readonly wasteHeatPowerW: number;
  readonly smokeFluxKgS: number;
}

export interface NodeBuilderArgs {
  readonly id: string;
  readonly netKind: NetKindId;
  readonly role: NetNodeRole;
  readonly subkind: string;
  readonly at: LocalPoint2;
  readonly elevationM: Metres;
  readonly headM?: Metres;
  readonly capacity: number;
  readonly demandBase?: number;
  readonly storeCapacity?: number;
  readonly storeLevel?: number;
  readonly treatmentShare?: number;
  readonly priority?: number;
  readonly builtYear: Years;
  readonly keeper?: KeeperKind;
  readonly reusedAfterYear?: Years | null;
  readonly coupledPowerNodeId?: string;
  readonly coupledFuelNodeId?: string;
  readonly childScopeAddress?: string;
  readonly why: string;
}

export type LinkBuilderArgs = Pick<
  NetLink,
  | 'id'
  | 'netKind'
  | 'subkind'
  | 'fromNodeId'
  | 'toNodeId'
  | 'bidirectional'
  | 'points'
  | 'elevationsM'
  | 'widthM'
  | 'builtYear'
  | 'follows'
  | 'why'
> & {
  readonly bearsScale?: number;
  readonly keeper?: KeeperKind;
  readonly reusedAfterYear?: Years | null;
  readonly redundantCorridor?: boolean;
};

export interface TownBuildContext {
  readonly town: TownPlan;
  readonly site: SettlementSite;
  readonly grid: RegionGrid;
  readonly causes: WorldCauses;
  readonly peopleRecord: WorldPeopleRecord;
  readonly snapshot: CivilisationSnapshot;
  readonly choice: PeopleNetChoice;
  readonly ageYears: Years;
  readonly stages: NetStages;
  readonly masonryYear: Years | null;
  readonly steamYear: Years | null;
  readonly electricYear: Years | null;
  readonly industryYear: Years | null;
  readonly burnsForPower: boolean;
  readonly streetByPlotId: Map<string, TownStreet>;
  readonly plotsByStreetId: Map<string, TownPlot[]>;
  readonly maxPlotStoreys: number;
  readonly maxPlotElevM: Metres;
  readonly minPlotElevM: Metres;
  readonly springPt: LocalPoint2;
  readonly springZ: Metres;
  readonly outfallPt: LocalPoint2;
  readonly outfallZ: Metres;
  readonly wellPt: LocalPoint2;
  readonly wellZ: Metres;
  readonly pumpPowerUserNodeId: string;
  readonly cleanPowerUserNodeId: string;
  readonly stationFuelUserNodeId: string;
  readonly hearthFuelUserNodeId: string;
  readonly elevAt: (pt: LocalPoint2) => Metres;
  readonly makeNode: (args: NodeBuilderArgs) => NetNode;
  readonly makeLink: (args: LinkBuilderArgs) => NetLink;
}

export function polylineLengthM(points: readonly LocalPoint2[]): Metres {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += distance2M(points[i - 1]!, points[i]!);
  }
  return Math.max(1, len);
}

function nearestStreetForPlot(plot: TownPlot, streets: readonly TownStreet[]): TownStreet {
  let best = streets[0]!;
  let bestDist = Infinity;
  for (const street of streets) {
    for (const pt of street.points) {
      const d = distance2M(plot.centre, pt);
      if (d < bestDist) {
        bestDist = d;
        best = street;
      }
    }
  }
  return best;
}

export function houseTierOf(plot: TownPlot, stages: NetStages): 0 | 1 | 2 | 3 {
  if (plot.residents <= 0 && plot.workers <= 0) return 0;
  const hasElectric = stages.has('electric');
  const hasSteam = stages.has('steam');
  if (plot.storeys >= 4 || plot.use === 'home-block' || plot.use === 'work-office') {
    return hasElectric ? 3 : 2;
  }
  if (plot.use === 'work-factory' || (hasSteam && plot.storeys >= 2)) {
    return 2;
  }
  return 1;
}

export function requiredNetsForHouseTier(
  tier: 0 | 1 | 2 | 3,
  choice: PeopleNetChoice,
): readonly NetKindId[] {
  if (tier === 0) return [];
  const req: NetKindId[] = ['ways', 'water', 'keeping'];
  if (choice.pipesAir) req.push('air');
  if (choice.needsDistrictHeat) req.push('heat');
  if (tier >= 2) {
    if (choice.activeKinds.includes('waste')) req.push('waste');
    if (choice.activeKinds.includes('power')) req.push('power');
    else if (choice.activeKinds.includes('fuel')) req.push('fuel');
  }
  if (tier >= 3) {
    if (!req.includes('power') && choice.activeKinds.includes('power')) req.push('power');
    if (!req.includes('messages')) req.push('messages');
  }
  return req;
}

export function createTownBuildContext(
  town: TownPlan,
  site: SettlementSite,
  grid: RegionGrid,
  causes: WorldCauses,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
): TownBuildContext {
  const choice = choosePeopleNetSuite(peopleRecord, causes, snapshot);
  const ageYears = town.townAgeYears;
  const techRatio = clamp((snapshot.craft.stone + snapshot.craft.iron + snapshot.craft.steel + snapshot.craft.beyond) / 4, 0, 1);
  const stages = netStagesOf(peopleRecord, snapshot.elapsedYears);
  const townYear = (worldYears: Years): Years => Math.max(0, Math.round(worldYears - site.foundedYear));
  const townYearOf = (stage: Parameters<NetStages['since']>[0]): Years | null => {
    const years = stages.since(stage);
    return years === null ? null : townYear(years);
  };
  const masonryYear = townYearOf('cities');
  const steamYear = townYearOf('steam');
  const electricYear = townYearOf('electric');
  const industryYear = steamYear ?? electricYear;
  const burnsForPower = steamYear !== null && (!snapshot.alive || snapshot.development.active.has('steam'));
  const rebuiltAfter = peopleRecord.shocks
    .map(shock => shock.startYears + shock.durationYears)
    .filter(end => end > site.foundedYear && end < snapshot.elapsedYears)
    .at(-1);
  const reusedAfterYear = snapshot.alive && rebuiltAfter !== undefined ? townYear(rebuiltAfter) : null;

  const elevAt = (pt: LocalPoint2): Metres =>
    Math.max(0.2, grid.elevationAtM(pt[0], pt[1]));

  const stampTownPart = (
    id: string,
    netKind: NetKindId,
    subkind: string,
    builtYear: Years,
    keeperArg?: KeeperKind,
    reusedArg?: Years | null,
  ) => {
    const itemSeed = byName(town.siteSeed, 'part', id);
    const part = partSpecOf(netKind, subkind);
    const keeper = keeperArg ?? choice.defaultKeeper;
    const { life, aged } = stampAgedElement({
      itemSeed,
      builtYear: builtFrom(stages, part.needs, builtYear, townYear),
      queryYear: ageYears,
      moment: town.queryMoment,
      part,
      keeper,
      civilisationAlive: snapshot.alive,
      collapseYears: townYear(peopleRecord.fall.years),
      reusedAfterYear: reusedArg ?? reusedAfterYear,
      inSpace: false,
    });
    return { itemSeed, part, life, aged };
  };

  const makeNode = (args: NodeBuilderArgs): NetNode => {
    const { itemSeed, part, life, aged } = stampTownPart(
      args.id,
      args.netKind,
      args.subkind,
      args.builtYear,
      args.keeper,
      args.reusedAfterYear,
    );
    const designBaseId = matchDesignBaseForWork(
      part.capabilityTag,
      peopleRecord.baseRecord,
      techRatio,
      false,
      causes.temperatureK,
      itemSeed,
    );
    const cap = args.capacity * life.capacityFactor;
    return {
      ...aged,
      id: args.id,
      netKind: args.netKind,
      scale: args.childScopeAddress ? 'house' : 'town',
      role: args.role,
      subkind: args.subkind,
      designBaseId,
      at: args.at,
      elevationM: args.elevationM,
      headM: args.headM ?? 0,
      capacity: cap,
      demandBase: snapshot.alive ? (args.demandBase ?? 0) : 0,
      storeCapacity: args.storeCapacity ?? 0,
      storeLevel: life.capacityFactor > 0 ? (args.storeLevel ?? (args.storeCapacity ?? 0) * 0.65) : 0,
      treatmentShare: args.treatmentShare ?? 0,
      priority: args.priority ?? 1,
      stillTurning: false,
      childScopeAddress: args.childScopeAddress,
      coupledPowerNodeId: args.coupledPowerNodeId,
      coupledFuelNodeId: args.coupledFuelNodeId,
      why: args.why,
    };
  };

  const makeLink = (args: LinkBuilderArgs): NetLink => {
    const { part, life, aged } = stampTownPart(
      args.id,
      args.netKind,
      args.subkind,
      args.builtYear,
      args.keeper,
      args.reusedAfterYear,
    );
    const bearsNew = part.baseCapacity * (args.bearsScale ?? 1);
    return {
      ...aged,
      id: args.id,
      netKind: args.netKind,
      scale: args.follows === 'street' ? 'street' : 'town',
      subkind: args.subkind,
      fromNodeId: args.fromNodeId,
      toNodeId: args.toNodeId,
      bidirectional: args.bidirectional,
      points: args.points,
      elevationsM: args.elevationsM,
      lengthM: polylineLengthM(args.points),
      widthM: args.widthM,
      bearsNew,
      bearsNow: bearsNew * life.capacityFactor,
      lossPerKm: part.lossPerKm,
      mendAtMoment: life.mendAtMoment,
      redundantCorridor: args.redundantCorridor ?? false,
      follows: args.follows,
      why: args.why,
    };
  };

  const streetByPlotId = new Map<string, TownStreet>();
  const plotsByStreetId = new Map<string, TownPlot[]>();
  for (const s of town.streets) plotsByStreetId.set(s.id, []);
  for (const plot of town.plots) {
    const street = nearestStreetForPlot(plot, town.streets);
    streetByPlotId.set(plot.id, street);
    plotsByStreetId.get(street.id)!.push(plot);
  }

  const maxPlotStoreys = town.plots.reduce((m, p) => Math.max(m, p.storeys), 1);
  const maxPlotElevM = town.plots.reduce((m, p) => Math.max(m, p.elevationM), town.baseElevationM);
  const minPlotElevM = town.plots.reduce((m, p) => Math.min(m, p.elevationM), town.baseElevationM);

  const springPt = town.waterChannel.points[0] ?? town.centre;
  const springZ = Math.max(
    town.baseElevationM + 6,
    town.waterChannel.elevationsM[0] ?? town.baseElevationM + 6,
  );
  const outfallPt = town.waterChannel.points.at(-1) ?? [town.centre[0] + 180, town.centre[1] - 180];
  const outfallZ = Math.min(
    town.baseElevationM - 3,
    town.waterChannel.elevationsM.at(-1) ?? Math.max(0.1, town.baseElevationM - 3),
  );
  const wellWork = town.works.find(w => w.kind === 'well-house');
  const wellPt = wellWork?.at ?? town.centre;
  const wellZ = wellWork?.elevationM ?? town.baseElevationM;

  return {
    town,
    site,
    grid,
    causes,
    peopleRecord,
    snapshot,
    choice,
    ageYears,
    stages,
    masonryYear,
    steamYear,
    electricYear,
    industryYear,
    burnsForPower,
    streetByPlotId,
    plotsByStreetId,
    maxPlotStoreys,
    maxPlotElevM,
    minPlotElevM,
    springPt,
    springZ,
    outfallPt,
    outfallZ,
    wellPt,
    wellZ,
    pumpPowerUserNodeId: `${town.address}/net/power/user/water-pump-1`,
    cleanPowerUserNodeId: `${town.address}/net/power/user/clean-works-1`,
    stationFuelUserNodeId: `${town.address}/net/fuel/user/power-station-1`,
    hearthFuelUserNodeId: `${town.address}/net/fuel/user/hearth-house-0`,
    elevAt,
    makeNode,
    makeLink,
  };
}

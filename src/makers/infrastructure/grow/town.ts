import { byName } from '../../../core/chain';
import type { CivilisationSnapshot, WorldCauses, WorldPeopleRecord } from '../../settlements/people/index';
import type { SettlementSite } from '../../settlements/sites';
import { sampleGridField, type RegionGrid } from '../../settlements/terrain';
import type { TownPlan, TownPlot, TownStreet } from '../../settlements/town';
import { clampUnit, distance2M, type LocalPoint2, type Metres, type PopulationCount, type UnitDir3, type Years } from '../../settlements/units';
import { stampAgedElement } from '../age';
import { matchDesignBaseForWork } from '../bases';
import { builtFrom, netStagesOf, type NetStages } from '../stages';
import { choosePeopleNetSuite, type PeopleNetChoice } from '../choice';
import { solveCoupledNets, type FlowSolveContext } from '../flow';
import { NET_KIND_RECORDS, partSpecOf } from '../kinds';
import type {
  HouseServiceReading,
  InfrastructureSlot,
  KeeperKind,
  MissingHouseNet,
  Net,
  NetKindId,
  NetLink,
  NetNode,
  NetNodeRole,
  SolvedNet,
  TownGrowthLimit,
} from '../types';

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

interface NodeBuilderArgs {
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

type LinkBuilderArgs = Pick<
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

function polylineLengthM(points: readonly LocalPoint2[]): Metres {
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

function houseTierOf(plot: TownPlot, stages: NetStages): 0 | 1 | 2 | 3 {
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

function requiredNetsForHouseTier(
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
  const choice = choosePeopleNetSuite(peopleRecord, causes, snapshot);
  const ageYears = town.townAgeYears;
  const techRatio = clampUnit(
    (snapshot.craft.stone + snapshot.craft.iron + snapshot.craft.steel + snapshot.craft.beyond) / 4,
  );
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
    Math.max(0.2, sampleGridField(grid, grid.elevationM, pt[0], pt[1]));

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

  const pumpPowerUserNodeId = `${town.address}/net/power/user/water-pump-1`;
  const cleanPowerUserNodeId = `${town.address}/net/power/user/clean-works-1`;
  const stationFuelUserNodeId = `${town.address}/net/fuel/user/power-station-1`;
  const hearthFuelUserNodeId = `${town.address}/net/fuel/user/hearth-house-0`;

  const nets: Net[] = [];
  const streetPipeIdsByStreet = new Map<string, Partial<Record<NetKindId, string>>>();
  for (const s of town.streets) streetPipeIdsByStreet.set(s.id, {});

  for (const kind of choice.activeKinds) {
    const nodes: NetNode[] = [];
    const links: NetLink[] = [];
    const reasons: string[] = [];
    const netId = `${town.address}/net/${kind}`;

    let hubNodeId = `${netId}/hub-0`;
    const streetJuncIds: string[] = [];

    if (kind === 'water') {
      const springId = `${netId}/source/spring-0`;
      const wellId = `${netId}/source/well-0`;
      nodes.push(
        makeNode({
          id: springId,
          netKind: 'water',
          role: 'source',
          subkind: 'spring',
          at: springPt,
          elevationM: springZ,
          headM: 2,
          capacity: 38 + site.suitability.water * 45,
          builtYear: 0,
          why: 'founding upland spring feeding downhill water channel',
        }),
        makeNode({
          id: wellId,
          netKind: 'water',
          role: 'source',
          subkind: 'well',
          at: wellPt,
          elevationM: wellZ,
          headM: 4,
          capacity: 22 + site.suitability.water * 18,
          builtYear: 0,
          why: 'central town well tapped at founding market nucleus',
        }),
      );
      links.push(
        makeLink({
          id: `${netId}/link/ditch-0`,
          netKind: 'water',
          subkind: 'ditch',
          fromNodeId: springId,
          toNodeId: wellId,
          bidirectional: false,
          points: [springPt, wellPt],
          elevationsM: [springZ, wellZ],
          widthM: 1.4,
          builtYear: 0,
          keeper: industryYear !== null ? 'household' : undefined,
          follows: 'spring-slope',
          why: 'first open gravity leat from spring to founding well',
        }),
      );
      hubNodeId = wellId;
      reasons.push('year 0 spring and ditch feed central well by gravity');

      if (masonryYear !== null) {
        const damId = `${netId}/source/dam`;
        const damPt: LocalPoint2 = [springPt[0] - 45, springPt[1] + 35];
        const damZ = springZ + 8;
        nodes.push(
          makeNode({
            id: damId,
            netKind: 'water',
            role: 'source',
            subkind: 'dam',
            at: damPt,
            elevationM: damZ,
            headM: 8,
            capacity: 190,
            builtYear: masonryYear,
            why: 'masonry headwater weir and settling basin added as town outgrew its first ditch',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/aqueduct`,
            netKind: 'water',
            subkind: 'aqueduct',
            fromNodeId: damId,
            toNodeId: wellId,
            bidirectional: false,
            points: [damPt, springPt, wellPt],
            elevationsM: [damZ, springZ + 3, wellZ + 4],
            widthM: 2.6,
            builtYear: masonryYear,
            follows: 'river',
            why: 'arched stone aqueduct carrying clean upland water beside the older ditch',
          }),
        );
        reasons.push('masonry dam and aqueduct stand beside founding ditch');
      }

      if (choice.waterPerHeadLps > 0.0005 && peopleRecord.baseRecord.food.irrigationShare >= 0.35 && ageYears >= 40 && stages.has('farming')) {
        const fieldUserId = `${netId}/user/fields-40`;
        const fieldPt: LocalPoint2 = [outfallPt[0] + 65, outfallPt[1] + 20];
        const fieldZ = Math.max(0.2, wellZ - 1.5);
        nodes.push(
          makeNode({
            id: fieldUserId,
            netKind: 'water',
            role: 'user',
            subkind: 'spring',
            at: fieldPt,
            elevationM: fieldZ,
            capacity: 0,
            demandBase: Math.max(2, site.arableHa * 0.08 * peopleRecord.baseRecord.food.irrigationShare),
            priority: 1,
            builtYear: 40,
            why: 'irrigated arable terraces and garden plots below town',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/canal-to-field-40`,
            netKind: 'water',
            subkind: 'canal-to-field',
            fromNodeId: wellId,
            toNodeId: fieldUserId,
            bidirectional: false,
            points: [wellPt, fieldPt],
            elevationsM: [wellZ, fieldZ],
            widthM: 2.2,
            builtYear: 40,
            follows: 'river',
            why: 'gravity irrigation canal drawing surplus water to fields',
          }),
        );
      }

      if (industryYear !== null) {
        const pumpId = `${netId}/change/pump`;
        const towerId = `${netId}/store/water-tower`;
        const riverIntakePt = town.waterChannel.points[Math.floor(town.waterChannel.points.length / 2)] ?? wellPt;
        const riverIntakeZ = Math.min(wellZ, elevAt(riverIntakePt));
        const towerPt: LocalPoint2 = [town.centre[0] - 32, town.centre[1] + 34];
        const towerZ = Math.max(town.baseElevationM, elevAt(towerPt));
        const towerHeadM = Math.max(32, maxPlotElevM - towerZ + maxPlotStoreys * 3.2 + 8);
        const townWaterLps = Math.max(80, site.populationCount * choice.waterPerHeadLps * 2.5);
        nodes.push(
          makeNode({
            id: pumpId,
            netKind: 'water',
            role: 'change',
            subkind: 'pump-house',
            at: riverIntakePt,
            elevationM: riverIntakeZ,
            headM: 0,
            capacity: Math.max(420, townWaterLps * 1.6),
            builtYear: industryYear,
            coupledPowerNodeId: choice.activeKinds.includes('power') ? pumpPowerUserNodeId : undefined,
            why: 'powered river intake pump lifting water into elevated storage tower',
          }),
          makeNode({
            id: towerId,
            netKind: 'water',
            role: 'store',
            subkind: 'water-tower',
            at: towerPt,
            elevationM: towerZ,
            headM: towerHeadM,
            capacity: Math.max(260, townWaterLps * 1.4),
            storeCapacity: Math.max(850, townWaterLps * 4),
            storeLevel: Math.max(580, townWaterLps * 3),
            builtYear: industryYear,
            why: 'elevated iron water tower holding pressure head for multi-storey blocks and evening peak',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/rising-main`,
            netKind: 'water',
            subkind: 'pipe',
            fromNodeId: pumpId,
            toNodeId: towerId,
            bidirectional: false,
            points: [riverIntakePt, towerPt],
            elevationsM: [riverIntakeZ, towerZ],
            widthM: 0.8,
            bearsScale: Math.max(2.8, townWaterLps / 60),
            builtYear: industryYear,
            follows: 'older-line',
            why: 'pumped rising main requiring live mechanical or electric power to lift water uphill',
          }),
          makeLink({
            id: `${netId}/link/tower-tie`,
            netKind: 'water',
            subkind: 'ring-main',
            fromNodeId: towerId,
            toNodeId: wellId,
            bidirectional: true,
            points: [towerPt, wellPt],
            elevationsM: [towerZ, wellZ],
            widthM: 0.9,
            bearsScale: Math.max(2.2, townWaterLps / 120),
            builtYear: industryYear,
            redundantCorridor: true,
            follows: 'street',
            why: 'trunk main uniting water tower head with central town distribution',
          }),
        );
        hubNodeId = towerId;
        reasons.push('pumped rising main and water tower pressurise ring of mains');
      }
    } else if (kind === 'waste') {
      const tipId = `${netId}/source/outfall-0`;
      const safeOutfallPt: LocalPoint2 = [outfallPt[0] + 210, outfallPt[1] - 210];
      const safeOutfallZ = Math.min(outfallZ - 4, wellZ - 8, minPlotElevM - 5.5);
      if (electricYear !== null) {
        const cleanId = `${netId}/change/clean-works`;
        const townWasteLps = Math.max(240, site.populationCount * choice.wastePerHeadLps * 2.4);
        nodes.push(
          makeNode({
            id: cleanId,
            netKind: 'waste',
            role: 'change',
            subkind: 'clean-works',
            at: safeOutfallPt,
            elevationM: safeOutfallZ,
            headM: 0,
            capacity: Math.max(520, townWasteLps),
            treatmentShare: 0.92,
            builtYear: electricYear,
            coupledPowerNodeId: choice.activeKinds.includes('power') ? cleanPowerUserNodeId : undefined,
            why: 'downstream sewage treatment works cleaning town effluent before river return',
          }),
        );
        hubNodeId = cleanId;
        reasons.push('powered clean-works treats town sewage downstream of water intakes');
      } else {
        const townWasteLps = Math.max(180, site.populationCount * choice.wastePerHeadLps * 2.0);
        nodes.push(
          makeNode({
            id: tipId,
            netKind: 'waste',
            role: 'source',
            subkind: 'tip',
            at: safeOutfallPt,
            elevationM: safeOutfallZ,
            headM: 0,
            capacity: Math.max(340, townWasteLps),
            builtYear: Math.min(ageYears, 20),
            why: 'downslope drainage outfall sited below town water intakes',
          }),
        );
        hubNodeId = tipId;
      }
    } else if (kind === 'power') {
      const millWork = town.works.find(w => w.kind === 'water-mill');
      const millPt = millWork?.at ?? (town.waterChannel.points[1] ?? town.centre);
      const millZ = millWork?.elevationM ?? town.baseElevationM;
      const millId = `${netId}/source/mill-0`;
      nodes.push(
        makeNode({
          id: millId,
          netKind: 'power',
          role: 'source',
          subkind: 'water-mill',
          at: millPt,
          elevationM: millZ,
          capacity: 110 + site.suitability.water * 90,
          builtYear: Math.min(ageYears, 40),
          why: 'waterwheel mill harnessing stream drop through town',
        }),
      );
      hubNodeId = millId;

      if (industryYear !== null) {
        const stationId = `${netId}/change/power-station`;
        const stationPt: LocalPoint2 = [outfallPt[0] - 40, outfallPt[1] + 55];
        const stationZ = elevAt(stationPt);
        nodes.push(
          makeNode({
            id: stationId,
            netKind: 'power',
            role: 'change',
            subkind: burnsForPower ? 'power-station' : 'water-mill',
            at: stationPt,
            elevationM: stationZ,
            capacity: Math.max(3500, site.populationCount * choice.powerPerHeadKW * 3.2),
            builtYear: industryYear,
            coupledFuelNodeId: burnsForPower && choice.activeKinds.includes('fuel') ? stationFuelUserNodeId : undefined,
            why: burnsForPower ? 'generating station converting fuel into town grid power beside older water-mill' : 'generators on water and wind, which burn nothing',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/mill-tie`,
            netKind: 'power',
            subkind: electricYear !== null ? 'wire' : 'mill-shaft',
            fromNodeId: stationId,
            toNodeId: millId,
            bidirectional: true,
            points: [stationPt, millPt],
            elevationsM: [stationZ, millZ],
            widthM: 1.0,
            builtYear: industryYear,
            redundantCorridor: true,
            follows: 'older-line',
            why: 'tie line uniting new power station with historic mill site',
          }),
        );
        hubNodeId = stationId;
      }

      if (electricYear !== null) {
        const storeId = `${netId}/store/power-store`;
        const subId = `${netId}/change/substation`;
        const subPt: LocalPoint2 = [town.centre[0] + 22, town.centre[1] - 24];
        const subZ = elevAt(subPt);
        nodes.push(
          makeNode({
            id: storeId,
            netKind: 'power',
            role: 'store',
            subkind: 'power-store',
            at: subPt,
            elevationM: subZ,
            capacity: Math.max(800, site.populationCount * choice.powerPerHeadKW * 0.6),
            storeCapacity: Math.max(2400, site.populationCount * choice.powerPerHeadKW * 2.0),
            builtYear: electricYear,
            why: 'grid reserve smoothing evening load surge',
          }),
          makeNode({
            id: subId,
            netKind: 'power',
            role: 'change',
            subkind: 'substation',
            at: subPt,
            elevationM: subZ,
            capacity: Math.max(4500, site.populationCount * choice.powerPerHeadKW * 3.4),
            builtYear: electricYear,
            why: 'central transformer substation stepping power down to street mains',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/station-sub`,
            netKind: 'power',
            subkind: 'wire',
            fromNodeId: hubNodeId,
            toNodeId: subId,
            bidirectional: true,
            points: [nodes[nodes.length - 3]!.at, subPt],
            elevationsM: [nodes[nodes.length - 3]!.elevationM, subZ],
            widthM: 1.2,
            bearsScale: Math.max(2.5, (site.populationCount * choice.powerPerHeadKW * 4.0) / 55000),
            builtYear: electricYear,
            redundantCorridor: true,
            follows: 'street',
            why: 'doubled primary feeder into town substation',
          }),
          makeLink({
            id: `${netId}/link/store-sub`,
            netKind: 'power',
            subkind: 'wire',
            fromNodeId: storeId,
            toNodeId: subId,
            bidirectional: true,
            points: [subPt, [subPt[0] + 6, subPt[1] + 6]],
            elevationsM: [subZ, subZ],
            widthM: 1.0,
            builtYear: electricYear,
            follows: 'street',
            why: 'busbar coupling reserve store to substation',
          }),
        );
        hubNodeId = subId;
      }

      if (industryYear !== null && choice.activeKinds.includes('water')) {
        const liftHeadEstM = Math.max(45, maxPlotElevM - town.baseElevationM + maxPlotStoreys * 3.5 + 15);
        const pumpDemandKW = Math.max(
          120,
          ((1000 * causes.gravityMs2 * 1e-3 * liftHeadEstM) / 0.68) *
            (site.populationCount * choice.waterPerHeadLps * 2.5) /
            1000,
        );
        nodes.push(
          makeNode({
            id: pumpPowerUserNodeId,
            netKind: 'power',
            role: 'user',
            subkind: electricYear === null ? 'water-mill' : 'substation',
            at: town.centre,
            elevationM: town.baseElevationM,
            capacity: 0,
            demandBase: pumpDemandKW,
            priority: 4,
            builtYear: industryYear,
            why: 'dedicated power feed driving river water pump-house',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/pump-feed`,
            netKind: 'power',
            subkind: electricYear !== null ? 'wire' : 'mill-shaft',
            fromNodeId: hubNodeId,
            toNodeId: pumpPowerUserNodeId,
            bidirectional: false,
            points: [town.centre, [town.centre[0] - 16, town.centre[1] + 18]],
            elevationsM: [town.baseElevationM, town.baseElevationM],
            widthM: 0.8,
            bearsScale: Math.max(1.5, (pumpDemandKW * 2.5) / (electricYear !== null ? 55000 : 90)),
            builtYear: industryYear,
            redundantCorridor: electricYear !== null,
            follows: 'street',
            why: 'dedicated feeder supplying water pump-house',
          }),
        );
      }

      if (electricYear !== null && choice.activeKinds.includes('waste')) {
        nodes.push(
          makeNode({
            id: cleanPowerUserNodeId,
            netKind: 'power',
            role: 'user',
            subkind: 'substation',
            at: outfallPt,
            elevationM: outfallZ,
            capacity: 0,
            demandBase: 65,
            priority: 4,
            builtYear: electricYear,
            why: 'dedicated power feed running sewage clean-works',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/clean-feed`,
            netKind: 'power',
            subkind: 'wire',
            fromNodeId: hubNodeId,
            toNodeId: cleanPowerUserNodeId,
            bidirectional: false,
            points: [town.centre, outfallPt],
            elevationsM: [town.baseElevationM, outfallZ],
            widthM: 0.8,
            builtYear: electricYear,
            follows: 'river',
            why: 'power line serving downstream sewage treatment works',
          }),
        );
      }
    } else if (kind === 'fuel') {
      const yardId = `${netId}/source/wood-yard-0`;
      const yardPt: LocalPoint2 = [town.centre[0] - 55, town.centre[1] - 42];
      const yardZ = elevAt(yardPt);
      nodes.push(
        makeNode({
          id: yardId,
          netKind: 'fuel',
          role: 'source',
          subkind: steamYear !== null ? 'coal-oil-works' : 'wood-yard',
          at: yardPt,
          elevationM: yardZ,
          capacity: Math.max(
            6000,
            site.populationCount * (choice.fuelPerHeadKW + choice.heatPerHeadKW * 3.8 + choice.powerPerHeadKW * 7.5) * 1.8,
          ),
          builtYear: 0,
          why: steamYear !== null ? 'coal and mineral oil yard expanded over founding timber yard' : 'communal firewood and charcoal store',
        }),
      );
      hubNodeId = yardId;
      if (industryYear !== null) {
        const depotId = `${netId}/store/fuel-depot`;
        nodes.push(
          makeNode({
            id: depotId,
            netKind: 'fuel',
            role: 'store',
            subkind: 'fuel-depot',
            at: [yardPt[0] - 18, yardPt[1] + 14],
            elevationM: yardZ,
            capacity: Math.max(2500, site.populationCount * choice.fuelPerHeadKW * 1.4),
            storeCapacity: Math.max(9000, site.populationCount * choice.fuelPerHeadKW * 5),
            builtYear: industryYear,
            why: 'winter bunker and liquid fuel tank depot',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/depot-tie`,
            netKind: 'fuel',
            subkind: electricYear !== null ? 'fuel-pipe' : 'fuel-cart-way',
            fromNodeId: yardId,
            toNodeId: depotId,
            bidirectional: true,
            points: [yardPt, [yardPt[0] - 18, yardPt[1] + 14]],
            elevationsM: [yardZ, yardZ],
            widthM: 1.5,
            builtYear: industryYear,
            follows: 'older-line',
            why: 'transfer line into winter fuel reserve',
          }),
        );
      }
      if (industryYear !== null && burnsForPower && choice.activeKinds.includes('power')) {
        const stationFuelDemandKW = Math.max(2500, site.populationCount * choice.powerPerHeadKW * 7.0);
        nodes.push(
          makeNode({
            id: stationFuelUserNodeId,
            netKind: 'fuel',
            role: 'user',
            subkind: 'fuel-depot',
            at: [outfallPt[0] - 40, outfallPt[1] + 55],
            elevationM: elevAt([outfallPt[0] - 40, outfallPt[1] + 55]),
            capacity: 0,
            demandBase: stationFuelDemandKW,
            priority: 4,
            builtYear: industryYear,
            why: 'fuel intake feeding thermal power station boilers',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/station-fuel`,
            netKind: 'fuel',
            subkind: electricYear !== null ? 'fuel-pipe' : 'fuel-cart-way',
            fromNodeId: yardId,
            toNodeId: stationFuelUserNodeId,
            bidirectional: false,
            points: [yardPt, [outfallPt[0] - 40, outfallPt[1] + 55]],
            elevationsM: [yardZ, elevAt([outfallPt[0] - 40, outfallPt[1] + 55])],
            widthM: 1.4,
            bearsScale: Math.max(3.0, (stationFuelDemandKW * 2.5) / (electricYear !== null ? 130000 : 6000)),
            builtYear: industryYear,
            follows: 'older-line',
            why: 'bulk fuel line feeding town power station',
          }),
        );
      }
      if (choice.needsDistrictHeat) {
        const hearthFuelDemandKW = Math.max(1200, site.populationCount * choice.heatPerHeadKW * 3.4);
        nodes.push(
          makeNode({
            id: hearthFuelUserNodeId,
            netKind: 'fuel',
            role: 'user',
            subkind: 'fuel-depot',
            at: town.centre,
            elevationM: town.baseElevationM,
            capacity: 0,
            demandBase: hearthFuelDemandKW,
            priority: 4,
            builtYear: 0,
            why: 'fuel feed for communal district hearth',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/hearth-fuel-0`,
            netKind: 'fuel',
            subkind: electricYear !== null ? 'fuel-pipe' : 'fuel-cart-way',
            fromNodeId: yardId,
            toNodeId: hearthFuelUserNodeId,
            bidirectional: false,
            points: [yardPt, town.centre],
            elevationsM: [yardZ, town.baseElevationM],
            widthM: 1.5,
            bearsScale: Math.max(2.5, (hearthFuelDemandKW * 2.5) / (electricYear !== null ? 130000 : 6000)),
            builtYear: 0,
            follows: 'street',
            why: 'fuel haulage feeding communal district hearth',
          }),
        );
      }
    } else if (kind === 'heat') {
      const hearthId = `${netId}/change/hearth-house-0`;
      const storeId = `${netId}/store/heat-store`;
      nodes.push(
        makeNode({
          id: hearthId,
          netKind: 'heat',
          role: choice.activeKinds.includes('fuel') ? 'change' : 'source',
          subkind: 'hearth-house',
          at: town.centre,
          elevationM: town.baseElevationM,
          capacity: Math.max(3200, site.populationCount * choice.heatPerHeadKW * 3.2),
          builtYear: 0,
          coupledFuelNodeId: choice.activeKinds.includes('fuel') ? hearthFuelUserNodeId : undefined,
          why: 'communal hearth and district boiler warming cold-climate streets',
        }),
      );
      hubNodeId = hearthId;
      if (masonryYear !== null) {
        nodes.push(
          makeNode({
            id: storeId,
            netKind: 'heat',
            role: 'store',
            subkind: 'heat-store',
            at: [town.centre[0] + 15, town.centre[1] + 15],
            elevationM: town.baseElevationM,
            capacity: Math.max(1500, site.populationCount * choice.heatPerHeadKW),
            storeCapacity: Math.max(6000, site.populationCount * choice.heatPerHeadKW * 4),
            builtYear: masonryYear,
            why: 'stone thermal mass holding heat across bitter nights',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/heat-store`,
            netKind: 'heat',
            subkind: 'heat-pipe',
            fromNodeId: hearthId,
            toNodeId: storeId,
            bidirectional: true,
            points: [town.centre, [town.centre[0] + 15, town.centre[1] + 15]],
            elevationsM: [town.baseElevationM, town.baseElevationM],
            widthM: 1.0,
            builtYear: masonryYear,
            follows: 'street',
            why: 'insulated masonry flue charging thermal rock store',
          }),
        );
      }
    } else if (kind === 'air') {
      const airId = `${netId}/source/air-pump-0`;
      const bellId = `${netId}/store/air-bell-40`;
      nodes.push(
        makeNode({
          id: airId,
          netKind: 'air',
          role: 'source',
          subkind: 'air-pump',
          at: springPt,
          elevationM: springZ,
          capacity: Math.max(650, site.populationCount * choice.airPerHeadLps * 2.5),
          builtYear: 0,
          why: choice.medium === 'water' ? 'stream-shaken gill pump driving fresh oxygenated current' : 'intake compressor supplying breathable dome air',
        }),
      );
      hubNodeId = airId;
      if (ageYears >= 40) {
        nodes.push(
          makeNode({
            id: bellId,
            netKind: 'air',
            role: 'store',
            subkind: 'air-bell',
            at: town.centre,
            elevationM: town.baseElevationM,
            capacity: Math.max(400, site.populationCount * choice.airPerHeadLps),
            storeCapacity: Math.max(1800, site.populationCount * choice.airPerHeadLps * 4),
            builtYear: 40,
            why: 'pressurised air bell reserve against pump lull',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/air-trunk-40`,
            netKind: 'air',
            subkind: 'air-pipe',
            fromNodeId: airId,
            toNodeId: bellId,
            bidirectional: true,
            points: [springPt, town.centre],
            elevationsM: [springZ, town.baseElevationM],
            widthM: 0.9,
            bearsScale: 2.2,
            builtYear: 40,
            redundantCorridor: true,
            follows: 'river',
            why: 'doubled breath trunk into central air bell',
          }),
        );
        hubNodeId = bellId;
      }
    } else if (kind === 'sound') {
      const callerId = `${netId}/source/knocker-0`;
      nodes.push(
        makeNode({
          id: callerId,
          netKind: 'sound',
          role: 'source',
          subkind: 'knocker-bell',
          at: town.centre,
          elevationM: town.baseElevationM,
          capacity: Math.max(180, town.plots.length * 4),
          builtYear: 0,
          why: 'central stone knocker and five-pad acoustic exchange',
        }),
      );
      hubNodeId = callerId;
    } else if (kind === 'light') {
      const mastId = `${netId}/source/mirror-mast`;
      nodes.push(
        makeNode({
          id: mastId,
          netKind: 'light',
          role: 'source',
          subkind: 'mirror-mast',
          at: town.centre,
          elevationM: town.baseElevationM + 12,
          capacity: Math.max(850, town.plots.length * 14),
          builtYear: masonryYear ?? Math.min(ageYears, 80),
          why: 'roof heliostat mast gathering sun into silvered street light-pipes',
        }),
      );
      hubNodeId = mastId;
    } else if (kind === 'messages') {
      const postId = `${netId}/source/post-0`;
      nodes.push(
        makeNode({
          id: postId,
          netKind: 'messages',
          role: 'source',
          subkind: 'post-house',
          at: town.centre,
          elevationM: town.baseElevationM,
          capacity: electricYear !== null ? 48000 : 12,
          builtYear: 0,
          why: 'market post house and courier dispatch hall',
        }),
      );
      hubNodeId = postId;
      if (electricYear !== null) {
        const mastId = `${netId}/source/radio-mast`;
        const mastPt: LocalPoint2 = [springPt[0] + 20, springPt[1] + 20];
        nodes.push(
          makeNode({
            id: mastId,
            netKind: 'messages',
            role: 'source',
            subkind: 'radio-mast',
            at: mastPt,
            elevationM: springZ + 6,
            capacity: Math.max(48000, site.populationCount * choice.messagesPerHeadKbps * 2.5),
            builtYear: electricYear,
            why: 'high-ground telegraph and radio mast overlooking town',
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/mast-tie`,
            netKind: 'messages',
            subkind: 'signal-wire',
            fromNodeId: mastId,
            toNodeId: postId,
            bidirectional: true,
            points: [mastPt, town.centre],
            elevationsM: [springZ + 6, town.baseElevationM],
            widthM: 0.4,
            bearsScale: 2.5,
            builtYear: electricYear,
            redundantCorridor: true,
            follows: 'ridge',
            why: 'trunk signal cable from high radio mast to central post exchange',
          }),
        );
        hubNodeId = mastId;
      }
    } else if (kind === 'ways') {
      const gateId = `${netId}/source/way-gate-0`;
      nodes.push(
        makeNode({
          id: gateId,
          netKind: 'ways',
          role: 'source',
          subkind: 'way-gate',
          at: town.centre,
          elevationM: town.baseElevationM,
          capacity: Math.max(1200, site.populationCount * 0.45),
          builtYear: 0,
          why: 'market square freight hub and crossroads',
        }),
      );
      hubNodeId = gateId;
      for (const work of town.works) {
        if (work.kind === 'quay' || work.kind === 'station' && industryYear !== null) {
          const wId = `${netId}/change/${work.kind}-${work.builtYear}`;
          const sub = work.kind === 'quay' ? 'harbour' : 'station';
          nodes.push(
            makeNode({
              id: wId,
              netKind: 'ways',
              role: 'change',
              subkind: sub,
              at: work.at,
              elevationM: work.elevationM,
              capacity: sub === 'harbour' ? 5600 : 4200,
              builtYear: work.builtYear,
              why: work.why,
            }),
          );
          links.push(
            makeLink({
              id: `${netId}/link/${work.kind}-spur`,
              netKind: 'ways',
              subkind: work.kind === 'station' ? 'rail' : 'road',
              fromNodeId: wId,
              toNodeId: gateId,
              bidirectional: true,
              points: [work.at, town.centre],
              elevationsM: [work.elevationM, town.baseElevationM],
              widthM: 8.5,
              bearsScale: 2.5,
              builtYear: work.builtYear,
              follows: 'street',
              why: `mode-change link from ${work.kind} into market crossroads`,
            }),
          );
        }
      }
    } else if (kind === 'walls') {
      const sub = choice.needsHabitatDome
        ? 'dome'
        : choice.needsFloodDykes && site.isHarbour
          ? 'dyke'
          : 'wall-bastion';
      const wallId = `${netId}/source/shelter-0`;
      const builtYr = town.wall?.builtYear ?? Math.min(ageYears, 80);
      const wallRuinedEarly = town.wall && !town.wall.intactAtQuery && !choice.needsHabitatDome && !choice.needsFloodDykes;
      nodes.push(
        makeNode({
          id: wallId,
          netKind: 'walls',
          role: 'source',
          subkind: sub === 'dyke' ? 'wall-bastion' : sub,
          at: town.centre,
          elevationM: town.baseElevationM,
          capacity: Math.max(30000, site.populationCount * 2.5),
          builtYear: builtYr,
          keeper: wallRuinedEarly ? 'abandoned' : undefined,
          why: choice.needsHabitatDome
            ? 'pressurised town canopy holding breathable air'
            : choice.needsFloodDykes && site.isHarbour
              ? 'coastal surge dyke and sluice gates protecting low streets'
              : 'curtain wall and gatehouses sheltering town quarters',
        }),
      );
      hubNodeId = wallId;
    } else if (kind === 'keeping') {
      const storeId = `${netId}/store/granary-0`;
      const watchId = `${netId}/source/watch-0`;
      nodes.push(
        makeNode({
          id: watchId,
          netKind: 'keeping',
          role: 'source',
          subkind: 'watch-rescue',
          at: town.centre,
          elevationM: town.baseElevationM,
          capacity: Math.max(25000, site.populationCount * 1.8),
          builtYear: 0,
          why: 'town watch, fire bucket brigade and rescue hall',
        }),
        makeNode({
          id: storeId,
          netKind: 'keeping',
          role: 'store',
          subkind: 'granary-store',
          at: [town.centre[0] + 18, town.centre[1] + 12],
          elevationM: town.baseElevationM,
          capacity: Math.max(15000, site.populationCount * 1.2),
          storeCapacity: Math.max(45000, site.populationCount * 3),
          builtYear: 0,
          why: 'market granary and winter food reserve',
        }),
      );
      links.push(
        makeLink({
          id: `${netId}/link/store-watch-0`,
          netKind: 'keeping',
          subkind: 'ward-reach',
          fromNodeId: watchId,
          toNodeId: storeId,
          bidirectional: true,
          points: [town.centre, [town.centre[0] + 18, town.centre[1] + 12]],
          elevationsM: [town.baseElevationM, town.baseElevationM],
          widthM: 3.0,
          builtYear: 0,
          follows: 'street',
          why: 'civic ward link between watch post and granary',
        }),
      );
      hubNodeId = watchId;
      if (masonryYear !== null) {
        const archiveId = `${netId}/store/archive-80`;
        const clinicId = `${netId}/source/clinic-80`;
        const schoolId = `${netId}/source/school-80`;
        const clinicPt: LocalPoint2 = [town.centre[0] - 24, town.centre[1] + 18];
        nodes.push(
          makeNode({
            id: archiveId,
            netKind: 'keeping',
            role: 'store',
            subkind: 'archive',
            at: [town.centre[0] - 18, town.centre[1] - 16],
            elevationM: town.baseElevationM,
            capacity: Math.max(20000, site.populationCount),
            storeCapacity: Math.max(50000, site.populationCount * 2),
            builtYear: masonryYear,
            why: 'civic archive and memory hall keeping charters and charts',
          }),
          makeNode({
            id: clinicId,
            netKind: 'keeping',
            role: 'source',
            subkind: 'clinic',
            at: clinicPt,
            elevationM: elevAt(clinicPt),
            capacity: Math.max(22000, site.populationCount * 1.4),
            builtYear: masonryYear,
            why: 'physic hall and clinic tending sickness and injury',
          }),
          makeNode({
            id: schoolId,
            netKind: 'keeping',
            role: 'source',
            subkind: 'school',
            at: [town.centre[0] + 26, town.centre[1] - 16],
            elevationM: town.baseElevationM,
            capacity: Math.max(18000, site.populationCount * 1.1),
            builtYear: masonryYear,
            why: 'apprentice and parish school',
          }),
        );
        for (const [subNodeId, pt] of [
          [archiveId, [town.centre[0] - 18, town.centre[1] - 16] as LocalPoint2],
          [clinicId, clinicPt],
          [schoolId, [town.centre[0] + 26, town.centre[1] - 16] as LocalPoint2],
        ] as const) {
          links.push(
            makeLink({
              id: `${subNodeId}-tie`,
              netKind: 'keeping',
              subkind: 'ward-reach',
              fromNodeId: subNodeId,
              toNodeId: hubNodeId,
              bidirectional: true,
              points: [pt, town.centre],
              elevationsM: [elevAt(pt), town.baseElevationM],
              widthM: 3.5,
              builtYear: masonryYear,
              redundantCorridor: subNodeId === clinicId,
              follows: 'street',
              why: 'doubled civic reach connecting care hall into town heart',
            }),
          );
        }
      }
    }

    const linkSubkindForStreet = (): string => {
      switch (kind) {
        case 'water':
          return industryYear !== null ? 'pipe' : masonryYear !== null ? 'pipe' : 'ditch';
        case 'waste':
          return masonryYear !== null ? 'sewer-pipe' : 'gutter';
        case 'heat':
          return 'heat-pipe';
        case 'power':
          return electricYear !== null ? 'wire' : 'mill-shaft';
        case 'fuel':
          return electricYear !== null ? 'fuel-pipe' : 'fuel-cart-way';
        case 'messages':
          return electricYear !== null ? 'signal-wire' : 'runner-way';
        case 'ways':
          return 'road';
        case 'walls':
          return choice.needsFloodDykes ? 'dyke' : 'storm-wall';
        case 'keeping':
          return 'ward-reach';
        case 'air':
          return 'air-pipe';
        case 'sound':
          return 'sound-pipe';
        case 'light':
          return 'light-pipe';
      }
    };

    const streetSub = linkSubkindForStreet();
    const hubNode = nodes.find(n => n.id === hubNodeId)!;

    for (const street of town.streets) {
      const midPt = street.points[Math.floor(street.points.length / 2)] ?? town.centre;
      const midZ = elevAt(midPt);
      const juncId = `${street.id}/junc/${kind}`;
      streetJuncIds.push(juncId);

      const streetPts = street.points;
      const streetElevs = streetPts.map(elevAt);
      const attachedPlots = plotsByStreetId.get(street.id) ?? [];
      const minStreetCorridorZ = Math.min(
        midZ,
        ...streetElevs,
        ...attachedPlots.map(p => p.elevationM),
      );
      const juncElevM = kind === 'waste' ? minStreetCorridorZ : midZ;
      const juncHeadM =
        kind === 'water'
          ? Math.max(4, hubNode.elevationM + hubNode.headM - midZ - 0.5)
          : kind === 'waste'
            ? -2.0
            : 0;

      nodes.push(
        makeNode({
          id: juncId,
          netKind: kind,
          role: 'junction',
          subkind: NET_KIND_RECORDS[kind].parts[0]!.subkind,
          at: midPt,
          elevationM: juncElevM,
          headM: juncHeadM,
          capacity: 0,
          builtYear: street.builtYear,
          why: `street main junction under ${street.id}`,
        }),
      );

      const streetPipeId = `${street.id}/pipe/${kind}`;
      streetPipeIdsByStreet.get(street.id)![kind] = streetPipeId;

      const isOpenGravity = streetSub === 'ditch' || streetSub === 'gutter';
      const linkPoints = [hubNode.at, ...streetPts];
      const linkElevs = [hubNode.elevationM, ...streetElevs];

      const streetPartBaseCap = Math.max(1e-3, partSpecOf(kind, streetSub).baseCapacity);
      const streetHeads = attachedPlots.reduce((s, p) => s + p.residents + p.workers * 0.6, 0);
      const estStreetDemand =
        kind === 'water'
          ? streetHeads * choice.waterPerHeadLps
          : kind === 'waste'
            ? streetHeads * choice.wastePerHeadLps
            : kind === 'power'
              ? streetHeads * choice.powerPerHeadKW * 2.4
              : kind === 'heat'
                ? streetHeads * choice.heatPerHeadKW * 2.4
                : kind === 'fuel'
                  ? streetHeads * choice.fuelPerHeadKW * 2.4
                  : kind === 'messages'
                    ? streetHeads * choice.messagesPerHeadKbps * 1.5
                    : kind === 'air'
                      ? streetHeads * choice.airPerHeadLps * 1.5
                      : streetHeads * 1.5;

      links.push(
        makeLink({
          id: streetPipeId,
          netKind: kind,
          subkind: streetSub,
          fromNodeId: hubNodeId,
          toNodeId: juncId,
          bidirectional: !isOpenGravity,
          points: linkPoints,
          elevationsM: linkElevs,
          widthM: kind === 'ways' ? street.widthM : 0.6,
          bearsScale: Math.max(1.8, (estStreetDemand * 2.8) / streetPartBaseCap, attachedPlots.length * 0.5),
          builtYear: street.builtYear,
          follows: 'street',
          why: `${streetSub} laid along ${street.id}`,
        }),
      );

      for (const plot of attachedPlots) {
        const heads = plot.residents + plot.workers * 0.6;
        let plotDemand = 0;
        if (heads > 0) {
          switch (kind) {
            case 'water':
              plotDemand = heads * choice.waterPerHeadLps;
              break;
            case 'waste':
              plotDemand = heads * choice.wastePerHeadLps;
              break;
            case 'power':
              plotDemand = heads * choice.powerPerHeadKW * (plot.use === 'work-factory' ? 2.4 : 1.0);
              break;
            case 'heat':
              plotDemand = heads * choice.heatPerHeadKW;
              break;
            case 'fuel':
              plotDemand = heads * choice.fuelPerHeadKW * (plot.use === 'work-smith' ? 2.2 : 1.0);
              break;
            case 'messages':
              plotDemand = heads * choice.messagesPerHeadKbps;
              break;
            case 'ways':
              plotDemand = Math.max(0.05, heads * 0.04);
              break;
            case 'walls':
            case 'keeping':
              plotDemand = heads;
              break;
            case 'air':
              plotDemand = heads * choice.airPerHeadLps;
              break;
            case 'sound':
              plotDemand = Math.max(0.2, heads * 0.08);
              break;
            case 'light':
              plotDemand = Math.max(0.3, heads * 0.12);
              break;
          }
        }
        if (plotDemand <= 0) continue;

        const tapId = `${plot.id}/tap/${kind}`;
        const requiredStoreyHeadM = kind === 'water' ? Math.max(0, (plot.storeys - 1) * 3.0) : 0;
        const priority =
          plot.use === 'sacred' || plot.use === 'rule-hall'
            ? 3
            : plot.use.startsWith('home')
              ? 2
              : 1;

        nodes.push(
          makeNode({
            id: tapId,
            netKind: kind,
            role: 'user',
            subkind: NET_KIND_RECORDS[kind].parts[0]!.subkind,
            at: plot.centre,
            elevationM: plot.elevationM,
            headM: requiredStoreyHeadM,
            capacity: 0,
            demandBase: plotDemand,
            priority,
            builtYear: plot.builtYear,
            childScopeAddress: plot.id,
            why: `${plot.use} service connection (${plot.storeys} storeys, ${plot.residents} residents)`,
          }),
        );

        links.push(
          makeLink({
            id: `${plot.id}/spur/${kind}`,
            netKind: kind,
            subkind: streetSub,
            fromNodeId: juncId,
            toNodeId: tapId,
            bidirectional: streetSub !== 'ditch' && streetSub !== 'gutter',
            points: [midPt, plot.centre],
            elevationsM: [midZ, plot.elevationM],
            widthM: 0.25,
            bearsScale: Math.max(0.8, (plotDemand * 2.8) / streetPartBaseCap),
            builtYear: plot.builtYear,
            follows: 'street',
            why: `house service spur from ${street.id} to ${plot.id}`,
          }),
        );
      }
    }

    if (
      streetJuncIds.length >= 3 &&
      (industryYear !== null || kind === 'ways' || kind === 'keeping') &&
      streetSub !== 'ditch' &&
      streetSub !== 'gutter'
    ) {
      const ringCount = Math.min(4, streetJuncIds.length);
      const ringSub = kind === 'water' ? 'ring-main' : streetSub;
      const ringYear = kind === 'ways' || kind === 'keeping' ? Math.min(ageYears, 100) : (industryYear ?? 0);
      for (let r = 0; r < ringCount; r++) {
        const aId = streetJuncIds[r]!;
        const bId = streetJuncIds[(r + 1) % ringCount]!;
        const aNode = nodes.find(n => n.id === aId)!;
        const bNode = nodes.find(n => n.id === bId)!;
        links.push(
          makeLink({
            id: `${netId}/link/ring-${r}`,
            netKind: kind,
            subkind: ringSub,
            fromNodeId: aId,
            toNodeId: bId,
            bidirectional: true,
            points: [aNode.at, bNode.at],
            elevationsM: [aNode.elevationM, bNode.elevationM],
            widthM: 0.75,
            bearsScale: 2.0,
            builtYear: ringYear,
            redundantCorridor: true,
            follows: 'older-line',
            why: 'ring of mains doubled across core streets where failure is dear',
          }),
        );
      }
      reasons.push('ring of mains closes loop across core streets for redundancy');
    }

    nets.push({
      id: netId,
      kind,
      unit: NET_KIND_RECORDS[kind].unit,
      scale: 'town',
      scopeAddress: town.address,
      moment: town.queryMoment,
      ageYears,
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

  const houses: HouseServiceReading[] = [];
  for (const plot of town.plots) {
    const street = streetByPlotId.get(plot.id)!;
    const tier = houseTierOf(plot, stages);
    const requiredNets = requiredNetsForHouseTier(tier, choice);
    const servedNets: NetKindId[] = [];
    const missingNets: MissingHouseNet[] = [];

    const readDelivered = (k: NetKindId): number => {
      const solved = solvedByKind[k];
      if (!solved) return 0;
      return solved.nodeFlows[`${plot.id}/tap/${k}`]?.delivered ?? 0;
    };

    for (const k of choice.activeKinds) {
      const solved = solvedByKind[k];
      const flow = solved?.nodeFlows[`${plot.id}/tap/${k}`];
      if (flow && flow.satisfied && (flow.delivered > 0 || flow.requestedDemand === 0)) {
        servedNets.push(k);
      }
    }

    for (const reqKind of requiredNets) {
      if (servedNets.includes(reqKind)) continue;
      const solved = solvedByKind[reqKind];
      const flow = solved?.nodeFlows[`${plot.id}/tap/${reqKind}`];
      const reason = !snapshot.alive
        ? 'civilisation collapsed into ruins'
        : !solved
          ? `${reqKind} net not yet built at stage ${snapshot.stage}`
          : flow?.givenUpReason ?? `${reqKind} supply short or upstream link cut`;
      missingNets.push({ kind: reqKind, reason });
    }

    const waterFlow = solvedByKind.water?.nodeFlows[`${plot.id}/tap/water`];
    houses.push({
      plotId: plot.id,
      streetId: street.id,
      houseTier: tier,
      requiredNets,
      servedNets,
      missingNets,
      waterLps: readDelivered('water'),
      wasteLps: readDelivered('waste'),
      powerW: readDelivered('power') * 1000,
      heatW: readDelivered('heat') * 1000,
      fuelW: readDelivered('fuel') * 1000,
      messagesBps: readDelivered('messages') * 1000,
      airLps: readDelivered('air'),
      lightW: readDelivered('light') * 1000,
      soundRate: readDelivered('sound'),
      sheltered: !choice.activeKinds.includes('walls') || servedNets.includes('walls'),
      kept: servedNets.includes('keeping'),
      sicknessRate: waterFlow?.sicknessRate ?? 0,
      compliant: missingNets.length === 0 || missingNets.every(m => m.reason.length > 0),
    });
  }

  const streets: StreetCorridorSummary[] = town.streets.map(street => {
    const attached = plotsByStreetId.get(street.id) ?? [];
    const demandByKind: Partial<Record<NetKindId, number>> = {};
    const deliveredByKind: Partial<Record<NetKindId, number>> = {};
    for (const k of choice.activeKinds) {
      const solved = solvedByKind[k];
      if (!solved) continue;
      let dSum = 0;
      let delSum = 0;
      for (const p of attached) {
        const nf = solved.nodeFlows[`${p.id}/tap/${k}`];
        if (nf) {
          dSum += nf.requestedDemand;
          delSum += nf.delivered;
        }
      }
      demandByKind[k] = dSum;
      deliveredByKind[k] = delSum;
    }
    return {
      streetId: street.id,
      address: `${street.id}/infra`,
      builtYear: street.builtYear,
      points: street.points,
      elevationsM: street.points.map(elevAt),
      plotIds: attached.map(p => p.id),
      pipeIdsByKind: streetPipeIdsByStreet.get(street.id) ?? {},
      demandByKind,
      deliveredByKind,
    };
  });

  const slots: InfrastructureSlot[] = [];
  for (const net of nets) {
    const solved = solvedByKind[net.kind];
    for (const node of net.nodes) {
      if (node.role === 'user' || node.role === 'junction') continue;
      const nf = solved?.nodeFlows[node.id];
      const active = node.state !== 'ruined' && node.state !== 'failed';
      const powerW =
        net.kind === 'power'
          ? (nf?.sourceSupplied ?? 0) * 1000
          : nf?.powerUsedForPumpW ?? 0;
      const heatW =
        net.kind === 'heat' || net.kind === 'fuel'
          ? (nf?.sourceSupplied ?? 0) * 1000
          : powerW * 0.25;
      slots.push({
        id: `${node.id}/slot`,
        address: node.id,
        scale: 'town',
        netKind: net.kind,
        workKind: node.subkind,
        designBaseId: node.designBaseId,
        at: node.at,
        elevationM: node.elevationM,
        spanM: partSpecOf(net.kind, node.subkind).overheadHeightM + 8,
        capacity: node.capacity,
        powerW,
        heatW,
        builtYear: node.builtYear,
        state: node.state,
        active,
        stillTurning: false,
        why: node.why,
      });
    }
  }

  const byNetHeads: Partial<Record<NetKindId, PopulationCount>> = {};
  let minHeads = Infinity;
  let limitingNet: NetKindId = 'water';

  for (const k of choice.activeKinds) {
    const net = nets.find(n => n.kind === k);
    if (!net) continue;
    const totalCap = net.nodes
      .filter(n => (n.role === 'source' || n.role === 'change') && n.state !== 'ruined' && n.state !== 'failed')
      .reduce((s, n) => s + n.capacity, 0);
    const perHead =
      k === 'water'
        ? choice.waterPerHeadLps
        : k === 'waste'
          ? choice.wastePerHeadLps
          : k === 'power'
            ? choice.powerPerHeadKW
            : k === 'air'
              ? choice.airPerHeadLps
              : k === 'ways'
                ? 0.04
                : k === 'keeping' || k === 'walls'
                  ? 1
                  : 0;
    if (perHead > 0) {
      const supported = Math.floor(totalCap / perHead);
      byNetHeads[k] = supported;
      if (supported < minHeads) {
        minHeads = supported;
        limitingNet = k;
      }
    }
  }
  if (!Number.isFinite(minHeads)) minHeads = 0;

  const hasPressurisedWater = (solvedByKind.water?.net.nodes.some(n => n.subkind === 'water-tower' && n.state === 'working')) ?? false;
  const hasGridPower = (solvedByKind.power?.totalUserDelivered ?? 0) > 0;
  const maxStoreysSupported =
    hasPressurisedWater && hasGridPower && peopleRecord.baseRecord.usesLifts
      ? 12
      : masonryYear !== null
        ? 4
        : 2;

  const growthLimit: TownGrowthLimit = {
    maxSupportedHeads: minHeads,
    maxStoreysSupported,
    limitingNet,
    byNetHeads,
    why: `${limitingNet} net bears up to ${minHeads} heads; water pressure and power support up to ${maxStoreysSupported} storeys`,
  };

  const powerDeliveredW = (solvedByKind.power?.totalUserDelivered ?? 0) * 1000;
  const fuelDeliveredW = (solvedByKind.fuel?.totalUserDelivered ?? 0) * 1000;
  const lightPipedW = (solvedByKind.light?.totalUserDelivered ?? 0) * 1000;
  // source: luminous power share of urban power/fuel lamps (~ 8% electric, ~ 0.6% flame), 0 for sightless peoples.
  const nightLightPowerW = !choice.usesLamps || !snapshot.alive
    ? 0
    : electricYear !== null
      ? powerDeliveredW * 0.08 + lightPipedW * 0.1
      : fuelDeliveredW * 0.006;

  const wasteHeatPowerW =
    powerDeliveredW +
    (solvedByKind.power?.totalLosses ?? 0) * 1000 +
    fuelDeliveredW +
    (solvedByKind.heat?.totalUserDelivered ?? 0) * 1000;

  // source: fine particulate & soot emission factor ~ 1.8e-8 kg/J of uncleaned solid/mineral fuel burned.
  const cleanBurn = stages.has('system') ? 0.15 : electricYear !== null ? 0.45 : 1.0;
  const smokeFluxKgS = choice.canBurnFuel && snapshot.alive ? fuelDeliveredW * 1.8e-8 * cleanBurn : 0;

  return {
    townAddress: town.address,
    site,
    town,
    choice,
    nets,
    solvedByKind,
    streets,
    houses,
    slots,
    growthLimit,
    nightLightPowerW,
    wasteHeatPowerW,
    smokeFluxKgS,
  };
}

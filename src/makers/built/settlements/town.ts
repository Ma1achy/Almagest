import { townBuildings } from './town/neighbours';
import type { Quay } from './town/quay';
import type { VehicleCommission } from '../vehicles/gives';
import { selectArchitectureWay } from './architecture-ways';
import type { CivilisationSnapshot, WorldPeopleRecord } from './people';
import type { SettlementSite } from './siting/sites';
import type { ForagingCamp } from './siting/foraging';
import type { RegionGrid } from './siting/terrain';
import type { LotPlanForm } from './town/footprints';
import { buildTownLayout } from './town/layout';
import { buildTownPlotsAndBlocks } from './town/plots';
import type {
  LocalPoint2,
  Metres,
  Moment,
  PopulationCount,
  Ratio,
  SquareMetres,
  Years,
} from './units';

export type PlotUse =
  | 'home'
  | 'home-shop'
  | 'home-block'
  | 'work-smith'
  | 'work-mill'
  | 'work-factory'
  | 'work-office'
  | 'sacred'
  | 'rule-hall'
  | 'market'
  | 'dead'
  | 'open-green';

export interface TownStreet {
  readonly id: string;
  readonly kind: 'arterial' | 'lane' | 'grid-street' | 'ring-road';
  readonly points: readonly LocalPoint2[];
  readonly widthM: Metres;
  readonly builtYear: Years;
}

export interface TownSquare {
  readonly id: string;
  readonly kind: 'market' | 'green' | 'civic-plaza' | 'burial-ground';
  readonly ring: readonly LocalPoint2[];
  readonly centre: LocalPoint2;
  readonly builtYear: Years;
}

export interface TownWall {
  readonly id: string;
  readonly ring: readonly LocalPoint2[];
  readonly gateIndices: readonly number[];
  readonly builtYear: Years;
  readonly goneYear: Years | null;
  readonly intactAtQuery: boolean;
}

export interface TownWaterChannel {
  readonly id: string;
  readonly points: readonly LocalPoint2[];
  readonly elevationsM: readonly Metres[];
  readonly widthM: Metres;
}

export type TownWork = {
  readonly id: string;
  readonly at: LocalPoint2;
  readonly elevationM: Metres;
  readonly builtYear: Years;
  readonly why: string;
} & ({ readonly kind: 'well-house'; readonly wellDepthM: Metres }
  | Quay
  | { readonly kind: 'water-mill' | 'bridge' | 'station' | 'warehouse' });

export interface BuildingSlot {
  readonly id: string;
  readonly plotId: string;
  readonly architectureWayId: string;
  readonly planKind: string;
  readonly roofForm: string;
  readonly wallMaterial: string;
  readonly timber?: Ratio;
  readonly cart?: boolean;
  readonly party?: readonly [left: boolean, right: boolean];
  readonly footprint: readonly LocalPoint2[];
  readonly secondaryFootprints?: readonly (readonly LocalPoint2[])[];
  readonly baseElevationM: Metres;
  readonly heightM: Metres;
  readonly storeys: number;
  readonly wealth: Ratio;
  readonly repair: Ratio;
  readonly rooms: null;
}

export interface TownPlot {
  readonly commissions?: readonly VehicleCommission[];
  readonly id: string;
  readonly blockId: string;
  readonly ring: readonly LocalPoint2[];
  readonly centre: LocalPoint2;
  readonly areaM2: SquareMetres;
  readonly elevationM: Metres;
  readonly frontEdgeIndex: number;
  readonly use: PlotUse;
  readonly planForm?: LotPlanForm;
  readonly closed?: boolean;
  readonly wealth: Ratio;
  readonly trade: Ratio;
  readonly storeys: number;
  readonly residents: PopulationCount;
  readonly workers: PopulationCount;
  readonly builtYear: Years;
  readonly goneYear: Years | null;
  readonly building: BuildingSlot;
  readonly why: string;
}

export interface TownBlockSummary {
  readonly id: string;
  readonly centre: LocalPoint2;
  readonly ring: readonly LocalPoint2[];
  readonly baseElevationM: Metres;
  readonly meanHeightM: Metres;
  readonly totalFootprintM2: SquareMetres;
  readonly totalResidents: PopulationCount;
  readonly plotIds: readonly string[];
}

export interface TownPlan {
  readonly address: string;
  readonly siteSeed: number;
  readonly centre: LocalPoint2;
  readonly baseElevationM: Metres;
  readonly foundedYear: Years;
  readonly queryMoment: Moment;
  readonly townAgeYears: Years;
  readonly targetPopulationCount: PopulationCount;
  readonly totalResidents: PopulationCount;
  readonly totalFootprintM2: SquareMetres;
  readonly radiusM: Metres;
  readonly streets: readonly TownStreet[];
  readonly squares: readonly TownSquare[];
  readonly wall: TownWall | null;
  readonly waterChannel: TownWaterChannel;
  readonly works: readonly TownWork[];
  readonly blocks: readonly TownBlockSummary[];
  readonly plots: readonly TownPlot[];
  plotsInBlock(id: string): readonly TownPlot[];
  readonly camp?: ForagingCamp;
  readonly reasons: readonly string[];
}

export function buildTownAt(
  site: SettlementSite,
  grid: RegionGrid,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  queryMoment: Moment = snapshot.moment,
): TownPlan {
  if (site.camp) {
    const campAgeYears = Math.max(0, snapshot.elapsedYears - site.foundedYear);
    const camp: TownPlan = {
      address: site.address, siteSeed: site.siteSeed, centre: site.centre, baseElevationM: site.elevationM,
      foundedYear: site.foundedYear, queryMoment, townAgeYears: campAgeYears, targetPopulationCount: site.populationCount,
      totalResidents: site.populationCount, totalFootprintM2: 0, radiusM: site.camp.radiusM, camp: site.camp,
      streets: [], squares: [], wall: null, works: [], blocks: [], plots: [], plotsInBlock: () => [],
      waterChannel: { id: `${site.address}/water-channel`, points: [], elevationsM: [], widthM: 0 },
      reasons: [site.why, 'shelter and hearth geometry are not in yet'],
    };
    return Object.defineProperty(camp, 'plotsInBlock', { enumerable: false });
  }
  const settledFrom = peopleRecord.origin === 'native'
    ? Math.max(site.foundedYear, peopleRecord.plan.steps.farming.firstReachedYears ?? site.foundedYear)
    : site.foundedYear;
  const townAgeYears = Math.max(0, snapshot.elapsedYears - settledFrom);
  const layout = buildTownLayout(site, grid, peopleRecord, snapshot, townAgeYears, site.approaches);
  const craftMean =
    (snapshot.craft.wood + snapshot.craft.stone + snapshot.craft.brick + snapshot.craft.iron + snapshot.craft.steel) / 5;
  const archWay = selectArchitectureWay(
    craftMean,
    grid.meanTemperatureK,
    grid.meanRainMYr,
    site.isHarbour,
    site.siteSeed,
  );
  const { streets, wall, plots, blocks, plotsByBlock, radiusM, targetPopulationCount, totalResidents, totalFootprintM2 } = buildTownPlotsAndBlocks(
    site,
    grid,
    peopleRecord,
    snapshot,
    townAgeYears,
    layout,
    archWay,
  );

  const buildings = townBuildings(plots, plotsByBlock, grid, snapshot.movers.includes('cart'));
  const plan: TownPlan = {
    address: site.address,
    siteSeed: site.siteSeed,
    centre: site.centre,
    baseElevationM: site.elevationM,
    foundedYear: settledFrom,
    queryMoment,
    townAgeYears,
    targetPopulationCount,
    totalResidents,
    totalFootprintM2,
    radiusM,
    streets,
    squares: layout.squares,
    wall,
    waterChannel: layout.waterChannel,
    works: layout.works,
    blocks,
    get plots() { return buildings.all(); },
    plotsInBlock: buildings.plotsInBlock,
    reasons: [
      site.why,
      `town age ${townAgeYears.toFixed(0)} yr across ${layout.activePhases.length} growth phases`,
      `architecture way ${archWay.id} (${archWay.clime}, craft ${archWay.craft.toFixed(2)})`,
    ],
  };
  return Object.defineProperty(plan, 'plotsInBlock', { enumerable: false });
}

export function waterChannelRunsDownhill(channel: TownWaterChannel): boolean {
  for (let i = 1; i < channel.elevationsM.length; i++) {
    if (channel.elevationsM[i]! > channel.elevationsM[i - 1]! + 1e-6) return false;
  }
  return channel.elevationsM.length >= 2;
}

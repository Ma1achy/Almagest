import { convert, type Frame, type Vec3 } from '../../core/frames';
import { Shape } from '../flat-scene';
import type { Cell, Eye, WorldLevel } from '../world-level';
import { stationPositionOnUnitSphere } from '../../makers/settlements/orbit-nets';
import type { SettlementSite } from '../../makers/settlements/sites';
import { buildTownAt, type TownBlockSummary, type TownPlan, type TownPlot } from '../../makers/settlements/town';
import type { WorldCivilisation, WorldRegionPatch } from '../../makers/settlements/world';
import {
  drawExtrudedBox,
  drawFlatRing,
  drawPolyline3,
  drawSiteMark,
  localPointToBody3,
  makeBodyTangentFrame,
  SETTLEMENT_COLOURS,
} from './draw';

export interface SettlementCostReport {
  readonly itemsByLevel: Readonly<Record<string, number>>;
  readonly totalItems: number;
  readonly patchesEmitted: number;
  readonly linesEmitted: number;
  readonly marksEmitted: number;
  readonly estimatedBytesPerItem: number;
}

export interface SettlementLevelContext {
  readonly bodyFrame: Frame;
  readonly world: WorldCivilisation;
  readonly showDebugOverlay?: boolean;
}

export interface PeopleWorldCell extends Cell {
  readonly kind: 'world';
  readonly context: SettlementLevelContext;
}

export interface PeopleRegionCell extends Cell {
  readonly kind: 'region';
  readonly context: SettlementLevelContext;
  readonly region: WorldRegionPatch;
}

export interface PeopleTownCell extends Cell {
  readonly kind: 'town';
  readonly context: SettlementLevelContext;
  readonly region: WorldRegionPatch;
  readonly site: SettlementSite;
  readonly town: TownPlan;
}

export interface PeopleBlockCell extends Cell {
  readonly kind: 'block';
  readonly context: SettlementLevelContext;
  readonly region: WorldRegionPatch;
  readonly town: TownPlan;
  readonly block: TownBlockSummary;
}

export interface PeopleBuildingCell extends Cell {
  readonly kind: 'building';
  readonly context: SettlementLevelContext;
  readonly region: WorldRegionPatch;
  readonly plot: TownPlot;
}

const BYTES_PER_PATCH = 3 * 8 * 4;
const BYTES_PER_LINE = 2 * 8 * 4;
const BYTES_PER_MARK = 12 * 4;

function eyeInBodyFrame(eye: Eye, bodyFrame: Frame): Vec3 {
  const local = convert(eye.at, bodyFrame);
  return local.offset;
}

function distanceToPointM(eyePos: Vec3, target: readonly [number, number, number]): number {
  return Math.max(1, Math.hypot(eyePos[0] - target[0], eyePos[1] - target[1], eyePos[2] - target[2]));
}

function routeColour(kind: string): number {
  if (kind === 'rail') return SETTLEMENT_COLOURS.railLine;
  if (kind === 'canal') return SETTLEMENT_COLOURS.canalLine;
  if (kind === 'wire') return SETTLEMENT_COLOURS.wireLine;
  if (kind === 'ship-lane') return SETTLEMENT_COLOURS.shipLaneLine;
  if (kind === 'lane') return SETTLEMENT_COLOURS.laneLine;
  return SETTLEMENT_COLOURS.roadLine;
}

function plotColour(use: string): number {
  if (use === 'sacred' || use === 'rule-hall') return SETTLEMENT_COLOURS.sacredBox;
  if (use.startsWith('work')) return SETTLEMENT_COLOURS.workBox;
  return SETTLEMENT_COLOURS.homeBox;
}

export interface SettlementWorldLevels {
  readonly levels: {
    readonly 'people-world': WorldLevel<PeopleWorldCell>;
    readonly 'people-region': WorldLevel<PeopleRegionCell, PeopleWorldCell>;
    readonly 'people-town': WorldLevel<PeopleTownCell, PeopleRegionCell>;
    readonly 'people-block': WorldLevel<PeopleBlockCell, PeopleTownCell>;
    readonly 'people-building': WorldLevel<PeopleBuildingCell, PeopleBlockCell>;
  };
  costReport(): SettlementCostReport;
  resetCost(): void;
}

export function makeSettlementLevels(
  contexts: readonly SettlementLevelContext[],
): SettlementWorldLevels {
  const townCache = new Map<string, TownPlan>();
  const itemsByLevel: Record<string, number> = {};
  let patchesEmitted = 0;
  let linesEmitted = 0;
  let marksEmitted = 0;

  const countItem = (level: string) => {
    itemsByLevel[level] = (itemsByLevel[level] ?? 0) + 1;
  };

  const getTown = (context: SettlementLevelContext, region: WorldRegionPatch, site: SettlementSite): TownPlan => {
    const key = `${site.address}@${context.world.snapshot.moment.toString()}`;
    let plan = townCache.get(key);
    if (!plan) {
      plan = buildTownAt(site, region.grid, context.world.record, context.world.snapshot, context.world.snapshot.moment);
      townCache.set(key, plan);
    }
    return plan;
  };

  const worldLevel: WorldLevel<PeopleWorldCell> = {
    here() {
      return contexts.map(context => ({
        address: `${context.world.causes.bodyAddress}/people`,
        kind: 'world' as const,
        context,
      }));
    },
    size({ context }, eye) {
      const eyePos = eyeInBodyFrame(eye, context.bodyFrame);
      const radiusM = context.world.causes.radiusM;
      const distCentre = Math.hypot(eyePos[0], eyePos[1], eyePos[2]);
      const surfaceDistM = Math.max(1, distCentre - radiusM);
      return {
        distanceM: surfaceDistM,
        radiusM,
        errorM: Math.max(radiusM * 0.08, 12000),
      };
    },
    children: ({ context }) => (context.world.regions.length > 0 ? ['people-region'] : []),
    flat({ context }, _, scene) {
      countItem('people-world');
      const frameIndex = scene.space(context.bodyFrame);
      const radiusM = context.world.causes.radiusM;
      for (const region of context.world.regions) {
        const tangent = makeBodyTangentFrame(frameIndex, region.centreDir, radiusM);
        for (const site of region.settlements.sites) {
          drawSiteMark(
            scene,
            tangent,
            site.centre,
            site.elevationM,
            site.rank === 1 ? SETTLEMENT_COLOURS.cityMark : SETTLEMENT_COLOURS.townMark,
            site.rank === 1 ? 7 : 4,
            site.urbanRadiusM * 2,
            Shape.disc,
          );
          marksEmitted++;
        }
        if (region.nightLightPowerW > 1e5) {
          drawSiteMark(scene, tangent, [0, 0], 10, SETTLEMENT_COLOURS.nightLight, 5, region.grid.halfExtentM, Shape.diamond);
          marksEmitted++;
        }
      }
      for (const station of [...context.world.orbital.stations, ...context.world.orbital.relays, ...context.world.orbital.telescopes]) {
        const dir = stationPositionOnUnitSphere(station);
        scene.mark(
          frameIndex,
          dir[0] * station.orbitRadiusM,
          dir[1] * station.orbitRadiusM,
          dir[2] * station.orbitRadiusM,
          SETTLEMENT_COLOURS.stationMark,
          4,
          2,
          Shape.cross,
          500,
        );
        marksEmitted++;
      }
    },
  };

  const regionLevel: WorldLevel<PeopleRegionCell, PeopleWorldCell> = {
    here(parent) {
      return parent.context.world.regions.map(region => ({
        address: region.regionAddress,
        kind: 'region' as const,
        context: parent.context,
        region,
      }));
    },
    size({ context, region }, eye) {
      const eyePos = eyeInBodyFrame(eye, context.bodyFrame);
      const r = context.world.causes.radiusM;
      const target: Vec3 = [region.centreDir[0] * r, region.centreDir[1] * r, region.centreDir[2] * r];
      return {
        distanceM: distanceToPointM(eyePos, target),
        radiusM: region.grid.halfExtentM,
        errorM: Math.max(800, region.grid.halfExtentM * 0.14),
      };
    },
    children: ({ region }) => (region.settlements.sites.length > 0 ? ['people-town'] : []),
    flat({ context, region }, _, scene) {
      countItem('people-region');
      const frameIndex = scene.space(context.bodyFrame);
      const tangent = makeBodyTangentFrame(frameIndex, region.centreDir, context.world.causes.radiusM);
      for (const route of region.routes.routes) {
        linesEmitted += drawPolyline3(scene, tangent, route.points, route.elevationsM, routeColour(route.kind), 1.0);
      }
      for (const site of region.settlements.sites) {
        drawSiteMark(
          scene,
          tangent,
          site.centre,
          site.elevationM,
          site.rank === 1 ? SETTLEMENT_COLOURS.cityMark : SETTLEMENT_COLOURS.townMark,
          6,
          site.urbanRadiusM * 2,
          Shape.square,
        );
        marksEmitted++;
      }
      for (const ruin of region.settlements.ruins) {
        drawSiteMark(scene, tangent, ruin.centre, ruin.elevationM, SETTLEMENT_COLOURS.ruinMark, 4, ruin.radiusM * 2, Shape.cross);
        marksEmitted++;
      }
    },
  };

  const townLevel: WorldLevel<PeopleTownCell, PeopleRegionCell> = {
    here(parent) {
      return parent.region.settlements.sites.map(site => ({
        address: site.address,
        kind: 'town' as const,
        context: parent.context,
        region: parent.region,
        site,
        town: getTown(parent.context, parent.region, site),
      }));
    },
    size({ context, region, site, town }, eye) {
      const eyePos = eyeInBodyFrame(eye, context.bodyFrame);
      const tangent = makeBodyTangentFrame(0, region.centreDir, context.world.causes.radiusM);
      const pos = localPointToBody3(tangent, site.centre, site.elevationM);
      return {
        distanceM: distanceToPointM(eyePos, pos),
        radiusM: town.radiusM,
        errorM: Math.max(36, town.radiusM * 0.15),
      };
    },
    children: ({ town }) => (town.blocks.length > 0 ? ['people-block'] : []),
    flat({ context, region, town }, _, scene) {
      countItem('people-town');
      const frameIndex = scene.space(context.bodyFrame);
      const tangent = makeBodyTangentFrame(frameIndex, region.centreDir, context.world.causes.radiusM);
      for (const street of town.streets) {
        linesEmitted += drawPolyline3(
          scene,
          tangent,
          street.points,
          street.points.map(() => town.baseElevationM),
          SETTLEMENT_COLOURS.streetLine,
          0.3,
        );
      }
      linesEmitted += drawPolyline3(
        scene,
        tangent,
        town.waterChannel.points,
        town.waterChannel.elevationsM,
        SETTLEMENT_COLOURS.waterChannel,
        0.2,
      );
      if (town.wall && town.wall.intactAtQuery) {
        const ring = [...town.wall.ring, town.wall.ring[0]!];
        linesEmitted += drawPolyline3(
          scene,
          tangent,
          ring,
          ring.map(() => town.baseElevationM + 5),
          SETTLEMENT_COLOURS.wallLine,
          0,
        );
      }
      for (const square of town.squares) {
        const col =
          square.kind === 'market'
            ? SETTLEMENT_COLOURS.marketFill
            : square.kind === 'burial-ground'
              ? SETTLEMENT_COLOURS.burialFill
              : SETTLEMENT_COLOURS.squareFill;
        patchesEmitted += drawFlatRing(scene, tangent, square.ring, town.baseElevationM, col, 0.4);
      }
      for (const block of town.blocks) {
        patchesEmitted += drawFlatRing(scene, tangent, block.ring, block.baseElevationM, SETTLEMENT_COLOURS.blockBox, 0.5);
      }
    },
  };

  const blockLevel: WorldLevel<PeopleBlockCell, PeopleTownCell> = {
    here(parent) {
      return parent.town.blocks.map(block => ({
        address: block.id,
        kind: 'block' as const,
        context: parent.context,
        region: parent.region,
        town: parent.town,
        block,
      }));
    },
    size({ context, region, block }, eye) {
      const eyePos = eyeInBodyFrame(eye, context.bodyFrame);
      const tangent = makeBodyTangentFrame(0, region.centreDir, context.world.causes.radiusM);
      const pos = localPointToBody3(tangent, block.centre, block.baseElevationM);
      const radiusM = Math.max(18, Math.sqrt(block.totalFootprintM2));
      return {
        distanceM: distanceToPointM(eyePos, pos),
        radiusM,
        errorM: Math.max(6, radiusM * 0.2),
      };
    },
    children: ({ block }) => (block.plotIds.length > 0 ? ['people-building'] : []),
    flat({ context, region, block }, _, scene) {
      countItem('people-block');
      const frameIndex = scene.space(context.bodyFrame);
      const tangent = makeBodyTangentFrame(frameIndex, region.centreDir, context.world.causes.radiusM);
      patchesEmitted += drawExtrudedBox(
        scene,
        tangent,
        block.ring,
        block.baseElevationM,
        block.meanHeightM,
        SETTLEMENT_COLOURS.blockBox,
        0.35,
      );
    },
  };

  const buildingLevel: WorldLevel<PeopleBuildingCell, PeopleBlockCell> = {
    here(parent) {
      const ids = new Set(parent.block.plotIds);
      return parent.town.plots
        .filter(plot => ids.has(plot.id))
        .map(plot => ({
          address: plot.building.id,
          kind: 'building' as const,
          context: parent.context,
          region: parent.region,
          plot,
        }));
    },
    size({ context, region, plot }, eye) {
      const eyePos = eyeInBodyFrame(eye, context.bodyFrame);
      const tangent = makeBodyTangentFrame(0, region.centreDir, context.world.causes.radiusM);
      const pos = localPointToBody3(tangent, plot.centre, plot.elevationM);
      return {
        distanceM: distanceToPointM(eyePos, pos),
        radiusM: Math.max(6, Math.sqrt(plot.areaM2) * 0.6),
        errorM: 0,
      };
    },
    children: () => [],
    flat({ context, region, plot }, _, scene) {
      countItem('people-building');
      const frameIndex = scene.space(context.bodyFrame);
      const tangent = makeBodyTangentFrame(frameIndex, region.centreDir, context.world.causes.radiusM);
      patchesEmitted += drawExtrudedBox(
        scene,
        tangent,
        plot.building.footprint,
        plot.building.baseElevationM,
        plot.building.heightM,
        plotColour(plot.use),
        0,
      );
      if (context.showDebugOverlay) {
        drawSiteMark(
          scene,
          tangent,
          plot.centre,
          plot.elevationM + plot.building.heightM,
          SETTLEMENT_COLOURS.nightLight,
          3,
          2,
          Shape.pin,
        );
        marksEmitted++;
      }
    },
  };

  return {
    levels: {
      'people-world': worldLevel,
      'people-region': regionLevel,
      'people-town': townLevel,
      'people-block': blockLevel,
      'people-building': buildingLevel,
    },
    costReport(): SettlementCostReport {
      const totalItems = Object.values(itemsByLevel).reduce((s, n) => s + n, 0);
      const totalBytes = patchesEmitted * BYTES_PER_PATCH + linesEmitted * BYTES_PER_LINE + marksEmitted * BYTES_PER_MARK;
      return {
        itemsByLevel: { ...itemsByLevel },
        totalItems,
        patchesEmitted,
        linesEmitted,
        marksEmitted,
        estimatedBytesPerItem: totalItems > 0 ? totalBytes / totalItems : 0,
      };
    },
    resetCost() {
      for (const key of Object.keys(itemsByLevel)) delete itemsByLevel[key];
      patchesEmitted = 0;
      linesEmitted = 0;
      marksEmitted = 0;
    },
  };
}

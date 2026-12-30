import type { SettlementCostReport } from '../../run/level/cost';
import type { Frame, Vec3 } from '../../../core/physics/frames/coordinates';
import type { WorldCivilisation, WorldRegionPatch } from '../../../makers/built/settlements/world';
import type { Cell, Eye, WorldLevel } from '../level/world';
import type { SettlementSite } from '../../../makers/built/settlements/siting/sites';
import type { CivilisationSnapshot } from '../../../makers/built/settlements/people';
import { type TownPlan, type TownBlockSummary, type TownPlot, buildTownAt } from '../../../makers/built/settlements/town';
import { eyeInBodyFrame, distanceToPointM, routeColour, plotColour } from './region';
import { makeBodyTangentFrame, drawSiteMark, SETTLEMENT_COLOURS, drawPolyline3, localPointToBody3, drawFlatRing, drawExtrudedBox, type BodyTangentFrame } from './draw';
import { drawLandUse } from './land';
import { Shape, type FlatScene } from '../debug-picture/scene';
import { plotExtent, PLOT_BUILDING } from './building';
import { CROSSINGS } from './routes/crossing';
import type { Answer, Face, Faces } from '../../../universe/address/faces';

export interface SettlementLevelContext {
  readonly bodyFrame: Frame;
  readonly world: WorldCivilisation;
  readonly showDebugOverlay?: boolean;
  readonly showLand?: () => boolean;
  readonly routed?: (region: WorldRegionPatch, request?: boolean) => WorldRegionPatch | undefined;
  readonly ground?: Answer<Faces['ground'] extends Face<infer Reading> ? Reading : never>;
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

export interface SettlementWorldLevels {
  readonly levels: {
    readonly 'settlements/world': WorldLevel<PeopleWorldCell>;
    readonly 'settlements/land': WorldLevel<PeopleRegionCell, PeopleRegionCell>;
    readonly 'settlements/region': WorldLevel<PeopleRegionCell, PeopleWorldCell>;
    readonly 'settlements/town': WorldLevel<PeopleTownCell, PeopleRegionCell>;
    readonly 'settlements/block': WorldLevel<PeopleBlockCell, PeopleTownCell>;
    readonly 'settlements/building': WorldLevel<PeopleBuildingCell, PeopleBlockCell>;
  };
  costReport(): SettlementCostReport;
  resetCost(): void;
}

export function makeSettlementLevels(
  contexts: readonly SettlementLevelContext[] | ((parent: Cell, eye: Eye) => readonly SettlementLevelContext[]),
  detailed = false,
): SettlementWorldLevels {
  const townCache = new WeakMap<WorldCivilisation, WeakMap<SettlementSite, TownPlan>>();
  const itemsByLevel: Record<string, number> = {};
  let patchesEmitted = 0;
  let linesEmitted = 0;
  let marksEmitted = 0;

  const countItem = (level: string) => {
    itemsByLevel[level] = (itemsByLevel[level] ?? 0) + 1;
  };

  const drawRuins = (scene: FlatScene, tangent: BodyTangentFrame, region: WorldRegionPatch) => {
    for (const ruin of region.settlements.ruins) {
      drawSiteMark(scene, tangent, ruin.centre, ruin.elevationM, SETTLEMENT_COLOURS.ruinMark, 4, ruin.radiusM * 2, Shape.cross);
      marksEmitted++;
    }
  };

  const getTown = (context: SettlementLevelContext, region: WorldRegionPatch, site: SettlementSite, occupied: CivilisationSnapshot): TownPlan => {
    let towns = townCache.get(context.world);
    if (!towns) {
      towns = new WeakMap<SettlementSite, TownPlan>();
      townCache.set(context.world, towns);
    }
    let plan = towns.get(site);
    if (!plan) {
      plan = buildTownAt(site, region.grid, context.world.record, occupied, context.world.snapshot.moment);
      towns.set(site, plan);
    }
    return plan;
  };

  const worldLevel: WorldLevel<PeopleWorldCell> = {
    here(parent, eye) {
      const ready = typeof contexts === 'function' ? contexts(parent, eye) : contexts;
      return ready.map(context => ({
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
    children: ({ context }) => (context.world.regions.length > 0 ? ['settlements/region'] : []),
    flat({ context }, _, scene) {
      countItem('settlements/world');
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
        drawRuins(scene, tangent, region);
        if (region.nightLightPowerW > 1e5) {
          drawSiteMark(scene, tangent, [0, 0], 10, SETTLEMENT_COLOURS.nightLight, 5, region.grid.halfExtentM, Shape.diamond);
          marksEmitted++;
        }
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
    children: ({ region }) => (region.settlements.sites.length || region.settlements.ruins.length ? ['settlements/town'] : []),
    attached: ({ context, region }) => {
      const routed = context.routed ? context.routed(region, false) : region;
      return [
        ...context.showLand?.() ? ['settlements/land'] : [],
        ...context.ground && routed?.routes.works.some(work => work.kind === 'bridge') ? [CROSSINGS] : [],
      ];
    },
    flat({ context, region }, _, scene) {
      countItem('settlements/region');
      const routed = context.routed ? context.routed(region, false) : region;
      const frameIndex = scene.space(context.bodyFrame);
      const tangent = makeBodyTangentFrame(frameIndex, region.centreDir, context.world.causes.radiusM);
      for (const route of routed?.routes.routes ?? []) {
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
      drawRuins(scene, tangent, region);
    },
  };

  const landLevel: WorldLevel<PeopleRegionCell, PeopleRegionCell> = {
    here: region => [region],
    size: (region, eye) => ({ ...regionLevel.size(region, eye), errorM: 0 }),
    children: () => [],
    flat({ context, region }, _, scene) {
      countItem('settlements/land');
      const tangent = makeBodyTangentFrame(scene.space(context.bodyFrame), region.centreDir, context.world.causes.radiusM);
      linesEmitted += drawLandUse(scene, tangent, region.grid, region.settlements);
    },
  };

  const townLevel: WorldLevel<PeopleTownCell, PeopleRegionCell> = {
    *here(parent) {
      const { context } = parent;
      const region = context.routed ? context.routed(parent.region) : parent.region;
      if (!region) return;
      const { sites, ruins, beforeAbandonment } = region.settlements;
      const townAt = (site: SettlementSite, occupied: CivilisationSnapshot): PeopleTownCell => ({
        address: site.address,
        kind: 'town',
        context,
        region,
        site,
        town: getTown(context, region, site, occupied),
      });
      for (const site of sites) yield townAt(site, context.world.snapshot);
      if (beforeAbandonment) for (const ruin of ruins) yield townAt(ruin.formerSite, beforeAbandonment);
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
    children: ({ town }) => (town.blocks.length > 0 ? ['settlements/block'] : []),
    flat({ context, region, town }, _, scene) {
      countItem('settlements/town');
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
    children: ({ block }) => (block.plotIds.length > 0 ? ['settlements/building'] : []),
    flat({ context, region, block }, _, scene) {
      countItem('settlements/block');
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
      return parent.town.plotsInBlock(parent.block.id)
        .map(plot => ({
          address: plot.building.id,
          kind: 'building' as const,
          context: parent.context,
          region: parent.region,
          plot,
        }));
    },
    size: plotExtent,
    children: () => detailed ? [PLOT_BUILDING] : [],
    flat({ context, region, plot }, _, scene) {
      countItem('settlements/building');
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
      'settlements/world': worldLevel,
      'settlements/region': regionLevel,
      'settlements/land': landLevel,
      'settlements/town': townLevel,
      'settlements/block': blockLevel,
      'settlements/building': buildingLevel,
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

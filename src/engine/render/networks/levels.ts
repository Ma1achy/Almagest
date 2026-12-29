import type { InfrastructureCostReport } from '../../run/level/cost';
import { convert, type Frame, type Vec3 } from '../../../core/physics/frames/coordinates';
import { Shape } from '../debug-picture/scene';
import type { Cell, Eye, WorldLevel } from '../level/world';
import type {
  NetKindId,
  RegionInfrastructure,
  StreetCorridorSummary,
  TownInfrastructure,
  WorldInfrastructure,
} from '../../../makers/built/networks';
import {
  drawGroundNetLink,
  drawGroundNetWork,
  drawSpaceNetLink,
  drawSpaceNetNode,
  INFRASTRUCTURE_DEBUG_COLOURS,
  localPointToBody3,
  makeBodyTangentFrame,
  type InfrastructureDebugView,
} from './draw';

export interface InfrastructureLevelContext {
  readonly bodyFrame: Frame;
  readonly orbitFrame?: Frame;
  readonly world: WorldInfrastructure;
  readonly debug?: InfrastructureDebugView;
}

export interface InfraSystemCell extends Cell {
  readonly cellKind: 'system';
  readonly context: InfrastructureLevelContext;
}

export interface InfraWorldCell extends Cell {
  readonly cellKind: 'world';
  readonly context: InfrastructureLevelContext;
}

export interface InfraRegionCell extends Cell {
  readonly cellKind: 'region';
  readonly context: InfrastructureLevelContext;
  readonly region: RegionInfrastructure;
}

export interface InfraTownCell extends Cell {
  readonly cellKind: 'town';
  readonly context: InfrastructureLevelContext;
  readonly region: RegionInfrastructure;
  readonly townInfra: TownInfrastructure;
}

export interface InfraStreetPipeCell extends Cell {
  readonly cellKind: 'street';
  readonly context: InfrastructureLevelContext;
  readonly region: RegionInfrastructure;
  readonly townInfra: TownInfrastructure;
  readonly street: StreetCorridorSummary;
}

export type InfrastructureCell =
  | InfraSystemCell
  | InfraWorldCell
  | InfraRegionCell
  | InfraTownCell
  | InfraStreetPipeCell;

const BYTES_PER_PATCH = 3 * 8 * 4;
const BYTES_PER_LINE = 2 * 8 * 4;
const BYTES_PER_MARK = 12 * 4;

const DEFAULT_DEBUG: InfrastructureDebugView = { mode: 'flows' };

function eyeInBodyFrame(eye: Eye, bodyFrame: Frame): Vec3 {
  return convert(eye.at, bodyFrame).offset;
}

function dist3(eyePos: Vec3, target: readonly [number, number, number]): number {
  return Math.max(1, Math.hypot(eyePos[0] - target[0], eyePos[1] - target[1], eyePos[2] - target[2]));
}

export interface InfrastructureWorldLevels {
  readonly roots: readonly string[];
  readonly levels: Readonly<Record<string, WorldLevel<InfrastructureCell>>>;
  costReport(): InfrastructureCostReport;
  resetCost(): void;
}

export function makeInfrastructureLevels(
  contexts: readonly InfrastructureLevelContext[] | ((parent: Cell, eye: Eye) => readonly InfrastructureLevelContext[]),
): InfrastructureWorldLevels {
  const itemsByLevel: Record<string, number> = {};
  let patchesEmitted = 0;
  let linesEmitted = 0;
  let marksEmitted = 0;

  const count = (lvl: string) => {
    itemsByLevel[lvl] = (itemsByLevel[lvl] ?? 0) + 1;
  };

  const systemLevel: WorldLevel<InfraSystemCell, Cell> = {
    here(parent, eye) {
      const ready = typeof contexts === 'function' ? contexts(parent, eye) : contexts;
      return ready.map((context): InfraSystemCell => ({
        address: `${context.world.systemAddress}/infrastructure`,
        cellKind: 'system',
        context,
      }));
    },
    size(item, eye) {
      const eyePos = eyeInBodyFrame(eye, item.context.bodyFrame);
      const radiusM = Math.max(item.context.world.worldCiv.causes.radiusM * 8, 5e7);
      const distanceM = Math.max(1, Math.hypot(eyePos[0], eyePos[1], eyePos[2]));
      return {
        distanceM,
        radiusM,
        errorM: item.context.world.worldNets.length > 0 || item.context.world.regions.length > 0 ? radiusM * 0.12 : 0,
      };
    },
    children(item) {
      return item.context.world.regions.length > 0 ? ['infrastructure/world'] : [];
    },
    flat(item, _, scene) {
      count('infrastructure/system');
      const { context } = item;
      const debug = context.debug ?? DEFAULT_DEBUG;
      const frameIndex = scene.space(context.orbitFrame ?? context.bodyFrame);
      for (const net of context.world.system.nets) {
        const solved = context.world.system.solvedByKind[net.kind];
        for (const link of net.links) {
          linesEmitted += drawSpaceNetLink(scene, frameIndex, link, solved?.linkFlows[link.id], debug);
        }
        for (const node of net.nodes) {
          marksEmitted += drawSpaceNetNode(scene, frameIndex, node, solved?.nodeFlows[node.id], debug);
        }
      }
      if (context.world.stars) {
        for (const net of context.world.stars.nets) {
          const solved = context.world.stars.solvedByKind[net.kind];
          for (const link of net.links) {
            linesEmitted += drawSpaceNetLink(scene, frameIndex, link, solved?.linkFlows[link.id], debug);
          }
          for (const node of net.nodes) {
            marksEmitted += drawSpaceNetNode(scene, frameIndex, node, solved?.nodeFlows[node.id], debug);
          }
        }
      }
    },
  };

  const worldLevel: WorldLevel<InfraWorldCell, InfraSystemCell> = {
    here(parent, eye) {
      const ready = typeof contexts === 'function' ? contexts(parent, eye) : [parent.context];
      return ready.map(context => ({
        address: `${context.world.bodyAddress}/infrastructure`,
        cellKind: 'world',
        context,
      }));
    },
    size(item, eye) {
      const eyePos = eyeInBodyFrame(eye, item.context.bodyFrame);
      const radiusM = item.context.world.worldCiv.causes.radiusM;
      const surfaceDistM = Math.max(1, Math.hypot(eyePos[0], eyePos[1], eyePos[2]) - radiusM);
      return {
        distanceM: surfaceDistM,
        radiusM,
        errorM: Math.max(radiusM * 0.08, 12000),
      };
    },
    children(item) {
      return item.context.world.regions.length > 0 ? ['infrastructure/region'] : [];
    },
    flat(item, _, scene) {
      count('infrastructure/world');
      const { context } = item;
      const debug = context.debug ?? DEFAULT_DEBUG;
      const frameIndex = scene.space(context.bodyFrame);
      const radiusM = context.world.worldCiv.causes.radiusM;

      for (const net of context.world.worldNets) {
        const solved = context.world.worldSolvedByKind[net.kind];
        for (const link of net.links) {
          linesEmitted += drawSpaceNetLink(scene, frameIndex, link, solved?.linkFlows[link.id], debug);
        }
      }
      for (const reg of context.world.regions) {
        if (reg.nightLightPowerW > 0) {
          scene.mark(
            frameIndex,
            reg.centreDir[0] * radiusM,
            reg.centreDir[1] * radiusM,
            reg.centreDir[2] * radiusM,
            INFRASTRUCTURE_DEBUG_COLOURS.yearModern,
            5,
            2,
            Shape.diamond,
            reg.grid.halfExtentM,
          );
          marksEmitted++;
        }
      }
    },
  };

  const regionLevel: WorldLevel<InfraRegionCell, InfraWorldCell> = {
    here(parent) {
      return parent.context.world.regions.map((region): InfraRegionCell => ({
        address: `${region.regionAddress}/infrastructure`,
        cellKind: 'region',
        context: parent.context,
        region,
      }));
    },
    size(item, eye) {
      const eyePos = eyeInBodyFrame(eye, item.context.bodyFrame);
      const r = item.context.world.worldCiv.causes.radiusM;
      const centre: Vec3 = [
        item.region.centreDir[0] * r,
        item.region.centreDir[1] * r,
        item.region.centreDir[2] * r,
      ];
      return {
        distanceM: dist3(eyePos, centre),
        radiusM: item.region.grid.halfExtentM,
        errorM: item.region.towns.length > 0 ? Math.max(850, item.region.grid.halfExtentM * 0.14) : 0,
      };
    },
    children(item) {
      return item.region.towns.length > 0 ? ['infrastructure/town'] : [];
    },
    flat(item, _, scene) {
      count('infrastructure/region');
      const { context, region } = item;
      const debug = context.debug ?? DEFAULT_DEBUG;
      const frameIndex = scene.space(context.bodyFrame);
      const tangent = makeBodyTangentFrame(frameIndex, region.centreDir, context.world.worldCiv.causes.radiusM);

      for (const net of region.nets) {
        const solved = region.solvedByKind[net.kind];
        for (const link of net.links) {
          linesEmitted += drawGroundNetLink(scene, tangent, link, solved?.linkFlows[link.id], debug);
        }
        for (const node of net.nodes) {
          if (node.role === 'user') continue;
          const drawn = drawGroundNetWork(scene, tangent, node, solved?.nodeFlows[node.id], debug, false, 1.2);
          patchesEmitted += drawn.patches;
          marksEmitted += drawn.marks;
        }
      }
    },
  };

  const townLevel: WorldLevel<InfraTownCell, InfraRegionCell> = {
    here(parent) {
      return parent.region.towns.map((townInfra): InfraTownCell => ({
        address: `${townInfra.townAddress}/infrastructure`,
        cellKind: 'town',
        context: parent.context,
        region: parent.region,
        townInfra,
      }));
    },
    size(item, eye) {
      const eyePos = eyeInBodyFrame(eye, item.context.bodyFrame);
      const tangent = makeBodyTangentFrame(0, item.region.centreDir, item.context.world.worldCiv.causes.radiusM);
      const pos = localPointToBody3(tangent, item.townInfra.site.centre, item.townInfra.site.elevationM);
      return {
        distanceM: dist3(eyePos, pos),
        radiusM: item.townInfra.town.radiusM,
        errorM: item.townInfra.streets.length > 0 ? Math.max(24, item.townInfra.town.radiusM * 0.12) : 0,
      };
    },
    children(item) {
      return item.townInfra.streets.length > 0 ? ['infrastructure/street'] : [];
    },
    flat(item, _, scene) {
      count('infrastructure/town');
      const { context, region, townInfra } = item;
      const debug = context.debug ?? DEFAULT_DEBUG;
      const frameIndex = scene.space(context.bodyFrame);
      const tangent = makeBodyTangentFrame(frameIndex, region.centreDir, context.world.worldCiv.causes.radiusM);

      for (const net of townInfra.nets) {
        const solved = townInfra.solvedByKind[net.kind];
        for (const link of net.links) {
          if (link.scale === 'street') continue;
          linesEmitted += drawGroundNetLink(scene, tangent, link, solved?.linkFlows[link.id], debug);
        }
        for (const node of net.nodes) {
          if (node.role === 'user' || node.role === 'junction') continue;
          const drawn = drawGroundNetWork(scene, tangent, node, solved?.nodeFlows[node.id], debug, true, 0.5);
          patchesEmitted += drawn.patches;
          marksEmitted += drawn.marks;
        }
      }
    },
  };

  const streetLevel: WorldLevel<InfraStreetPipeCell, InfraTownCell> = {
    here(parent) {
      return parent.townInfra.streets.map((street): InfraStreetPipeCell => ({
        address: street.address,
        cellKind: 'street',
        context: parent.context,
        region: parent.region,
        townInfra: parent.townInfra,
        street,
      }));
    },
    size(item, eye) {
      const eyePos = eyeInBodyFrame(eye, item.context.bodyFrame);
      const tangent = makeBodyTangentFrame(0, item.region.centreDir, item.context.world.worldCiv.causes.radiusM);
      const mid = item.street.points[Math.floor(item.street.points.length / 2)] ?? item.townInfra.site.centre;
      const midZ = item.street.elevationsM[Math.floor(item.street.elevationsM.length / 2)] ?? item.townInfra.site.elevationM;
      const pos = localPointToBody3(tangent, mid, midZ);
      return {
        distanceM: dist3(eyePos, pos),
        radiusM: 45,
        errorM: 0,
      };
    },
    children: () => [],
    flat(item, _, scene) {
      count('infrastructure/street');
      const { context, region, townInfra, street } = item;
      const debug = context.debug ?? DEFAULT_DEBUG;
      const frameIndex = scene.space(context.bodyFrame);
      const tangent = makeBodyTangentFrame(frameIndex, region.centreDir, context.world.worldCiv.causes.radiusM);
      const plotSet = new Set(street.plotIds);

      for (const [kindKey, pipeId] of Object.entries(street.pipeIdsByKind)) {
        if (!pipeId) continue;
        const kind = kindKey as NetKindId;
        const net = townInfra.nets.find(n => n.kind === kind);
        const solved = townInfra.solvedByKind[kind];
        if (!net) continue;

        const mainLink = net.links.find(l => l.id === pipeId);
        if (mainLink) {
          linesEmitted += drawGroundNetLink(scene, tangent, mainLink, solved?.linkFlows[mainLink.id], debug);
        }

        for (const plotId of plotSet) {
          const spurId = `${plotId}/spur/${kind}`;
          const tapId = `${plotId}/tap/${kind}`;
          const spur = net.links.find(l => l.id === spurId);
          if (spur) {
            linesEmitted += drawGroundNetLink(scene, tangent, spur, solved?.linkFlows[spur.id], debug);
          }
          const tapNode = net.nodes.find(n => n.id === tapId);
          if (tapNode) {
            const drawn = drawGroundNetWork(scene, tangent, tapNode, solved?.nodeFlows[tapId], debug, false, 0);
            patchesEmitted += drawn.patches;
            marksEmitted += drawn.marks;
          }
        }
      }
    },
  };

  return {
    roots: ['infrastructure/system'],
    levels: {
      'infrastructure/system': systemLevel,
      'infrastructure/world': worldLevel,
      'infrastructure/region': regionLevel,
      'infrastructure/town': townLevel,
      'infrastructure/street': streetLevel,
    },
    costReport(): InfrastructureCostReport {
      const totalItems = Object.values(itemsByLevel).reduce((s, n) => s + n, 0);
      const totalBytes =
        patchesEmitted * BYTES_PER_PATCH + linesEmitted * BYTES_PER_LINE + marksEmitted * BYTES_PER_MARK;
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
      for (const k of Object.keys(itemsByLevel)) delete itemsByLevel[k];
      patchesEmitted = 0;
      linesEmitted = 0;
      marksEmitted = 0;
    },
  };
}

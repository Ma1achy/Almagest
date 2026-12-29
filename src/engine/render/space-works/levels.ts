import type {
  SpaceWorksLevelContext,
  SpaceWorksWorldLevels,
  SpaceSystemCell,
  SpaceSwarmShellCell,
  SpaceWorkMarkCell,
  SpaceWorkBoxCell,
  SpaceWorkPartsCell,
} from './cells';
import type { SpaceWorksCostReport } from '../../run/level/cost';
import type { Cell, WorldLevel, Eye, Extent } from '../level/world';
import { eyePosInSystemMetres, metresPerFrameUnit, toFramePoint, drawInclinedCircle, distM, drawAxisBox } from './geometry';
import { SPACE_WORK_COLOURS, PART_COLOURS } from './colours';
import { Shape } from '../debug-picture/scene';
import { places, turnOf } from '../../../universe/systems/orbits/orbit';
import { bodyOf, type Vector3 } from '../../../universe/systems/record';
import { liftFootPositionAtMoment, collectorAtSwarmAddress, type EvaluatedStationWork, type WorkPart } from '../../../makers/built/space-works';

const BYTES_PER_TRIANGLE = 3 * 8 * 4;
const BYTES_PER_LINE = 2 * 8 * 4;
const BYTES_PER_MARK = 12 * 4;

export function makeSpaceWorksLevels(
  contexts: (parent: Cell, eye: Eye) => readonly SpaceWorksLevelContext[],
): SpaceWorksWorldLevels {
  const itemsByLevel: Record<string, number> = {};
  let trianglesEmitted = 0;
  let linesEmitted = 0;
  let marksEmitted = 0;

  const countItem = (name: string) => {
    itemsByLevel[name] = (itemsByLevel[name] ?? 0) + 1;
  };

  const systemLevel: WorldLevel<SpaceSystemCell> = {
    here(parent, eye) {
      return contexts(parent, eye)
        .filter(c => c.works.present)
        .map(context => ({
          address: `${context.works.systemAddress}/space-works`,
          kind: 'system' as const,
          context,
        }));
    },
    size({ context }, eye) {
      const eyeM = eyePosInSystemMetres(eye, context.systemFrame);
      const d = Math.max(1, Math.hypot(eyeM[0], eyeM[1], eyeM[2]));
      const maxExtentM = Math.max(
        1.5e11,
        ...context.works.stations.map(s => Math.hypot(...s.orbitState.systemPositionM)),
        ...context.works.swarmShells.map(sh => sh.radiusM),
      );
      return {
        distanceM: d,
        radiusM: maxExtentM,
        errorM: maxExtentM * 0.25,
      };
    },
    children({ context }) {
      const out: string[] = [];
      if (context.showSwarm && context.works.swarmShells.some(shell => shell.builtCollectors > 0)) out.push('space-works/swarm-shell');
      if (context.works.stations.length > 0) out.push('space-works/work-mark');
      return out;
    },
    flat({ context }, _, scene) {
      countItem('space-works/system');
      const frameIdx = scene.space(context.systemFrame);
      const scaleM = metresPerFrameUnit(context.systemFrame);
      const bodyPositions = places(context.system, context.works.moment);
      for (const gw of context.works.greatWorks) {
        if (gw.state.status === 'not-yet-begun') continue;
        if (gw.record.kind === 'orbital-lift') {
          const hostBody = bodyOf(context.system, gw.record.hostBodyId);
          if (hostBody) {
            const tether = liftFootPositionAtMoment(context.system, hostBody, gw.record, context.works.moment);
            scene.line(
              frameIdx,
              toFramePoint(tether.footPosM, scaleM),
              toFramePoint(tether.topPosM, scaleM),
              SPACE_WORK_COLOURS.liftTether,
            );
            linesEmitted++;
          }
        } else if (gw.record.kind === 'world-ring' || gw.record.kind === 'ring-world') {
          const hostCenter = bodyPositions.get(gw.record.hostBodyId) ?? [0, 0, 0];
          linesEmitted += drawInclinedCircle(
            scene,
            frameIdx,
            hostCenter,
            gw.state.currentRadiusM,
            0,
            0,
            48,
            scaleM,
            SPACE_WORK_COLOURS.greatRing,
          );
        }
      }

      for (const slot of context.works.groundSlots) {
        const host = bodyOf(context.system, slot.bodyId);
        if (!host) continue;
        const centerM = bodyPositions.get(host.id) ?? [0, 0, 0];
        const axes = turnOf(context.system, host, context.works.moment);
        const worldDir: Vector3 = [
          axes[0][0] * slot.dir[0] + axes[1][0] * slot.dir[1] + axes[2][0] * slot.dir[2],
          axes[0][1] * slot.dir[0] + axes[1][1] * slot.dir[1] + axes[2][1] * slot.dir[2],
          axes[0][2] * slot.dir[0] + axes[1][2] * slot.dir[1] + axes[2][2] * slot.dir[2],
        ];
        const pt = toFramePoint(
          [
            centerM[0] + worldDir[0] * (host.radius + 15),
            centerM[1] + worldDir[1] * (host.radius + 15),
            centerM[2] + worldDir[2] * (host.radius + 15),
          ],
          scaleM,
        );
        scene.mark(frameIdx, pt[0], pt[1], pt[2], SPACE_WORK_COLOURS.groundSlot, 4, 2, Shape.pin, slot.footprintRadiusM * 2 / scaleM);
        marksEmitted++;
      }
    },
  };

  const swarmShellLevel: WorldLevel<SpaceSwarmShellCell, SpaceSystemCell> = {
    here(parent) {
      const out: SpaceSwarmShellCell[] = [];
      for (const sh of parent.context.works.swarmShells) {
        if (sh.builtCollectors === 0) continue;
        const swarm = parent.context.works.greatWorks.find(gw => gw.record.id === sh.swarmId);
        if (swarm) {
          out.push({
            address: sh.addressPrefix,
            kind: 'swarm-shell',
            context: parent.context,
            shellSummary: sh,
            swarm,
          });
        }
      }
      return out;
    },
    size({ context, shellSummary }, eye) {
      const eyeM = eyePosInSystemMetres(eye, context.systemFrame);
      const d = Math.max(1, Math.abs(Math.hypot(eyeM[0], eyeM[1], eyeM[2]) - shellSummary.radiusM));
      return {
        distanceM: d,
        radiusM: shellSummary.radiusM,
        errorM: 0,
      };
    },
    children: () => [],
    flat({ context, shellSummary, swarm }, _, scene) {
      countItem('space-works/swarm-shell');
      const frameIdx = scene.space(context.systemFrame);
      const scaleM = metresPerFrameUnit(context.systemFrame);
      const bodyPositions = places(context.system, context.works.moment);
      const starCenter = bodyPositions.get(swarm.record.hostBodyId) ?? [0, 0, 0];
      const shellPlan = swarm.record.swarmShells?.[shellSummary.shellIndex];
      linesEmitted += drawInclinedCircle(
        scene,
        frameIdx,
        starCenter,
        shellSummary.radiusM,
        shellSummary.inclinationRad,
        shellPlan?.nodeRad ?? 0,
        64,
        scaleM,
        SPACE_WORK_COLOURS.swarmRing,
      );

      const sampleCount = Math.min(32, shellSummary.builtCollectors);
      const stride = sampleCount > 0 ? Math.max(1, Math.floor(shellSummary.builtCollectors / sampleCount)) : 1;
      for (let k = 0; k < sampleCount; k++) {
        const colIdx = k * stride;
        const colRes = collectorAtSwarmAddress(
          context.system,
          swarm.record,
          shellSummary.shellIndex,
          colIdx,
          context.works.moment,
        );
        if (colRes.ok && colRes.value.built) {
          const pt = toFramePoint(colRes.value.positionM, scaleM);
          scene.mark(frameIdx, pt[0], pt[1], pt[2], SPACE_WORK_COLOURS.swarmCollector, 3, 1, Shape.square, 0);
          marksEmitted++;
        }
      }
    },
  };

  const stationExtent = (
    context: SpaceWorksLevelContext,
    station: EvaluatedStationWork,
    eye: Eye,
    errorFactor: number,
    minErrorM: number,
  ): Extent => {
    const eyeM = eyePosInSystemMetres(eye, context.systemFrame);
    const radiusM = Math.max(4, station.record.spanM * 0.5);
    return {
      distanceM: distM(eyeM, station.orbitState.systemPositionM),
      radiusM,
      errorM: errorFactor <= 0 ? 0 : Math.max(minErrorM, station.record.spanM * errorFactor),
    };
  };

  const workMarkLevel: WorldLevel<SpaceWorkMarkCell, SpaceSystemCell> = {
    here(parent) {
      return parent.context.works.stations
        .filter(st => st.lifecycle.stage !== 'not-yet-begun' && st.lifecycle.stage !== 'fallen')
        .map(station => ({
          address: `${station.record.address}/mark`,
          pictureKey: station.record.address,
          kind: 'work-mark' as const,
          context: parent.context,
          station,
        }));
    },
    size: ({ context, station }, eye) => stationExtent(context, station, eye, 0.5, 4),
    children: () => ['space-works/work-box'],
    flat({ context, station }, _, scene) {
      countItem('space-works/work-mark');
      const frameIdx = scene.space(context.systemFrame);
      const scaleM = metresPerFrameUnit(context.systemFrame);
      const pt = toFramePoint(station.orbitState.systemPositionM, scaleM);
      scene.mark(
        frameIdx,
        pt[0],
        pt[1],
        pt[2],
        SPACE_WORK_COLOURS.stationMark,
        5,
        2,
        Shape.cross,
        station.record.spanM / scaleM,
      );
      marksEmitted++;
    },
  };

  const workBoxLevel: WorldLevel<SpaceWorkBoxCell, SpaceWorkMarkCell> = {
    here: parent => [
      {
        address: `${parent.station.record.address}/box`,
        pictureKey: parent.station.record.address,
        kind: 'work-box',
        context: parent.context,
        station: parent.station,
      },
    ],
    size: ({ context, station }, eye) => stationExtent(context, station, eye, 0.12, 1.5),
    children: ({ station }) => (station.lifecycle.activeParts.length > 0 ? ['space-works/work-parts'] : []),
    flat({ context, station }, _, scene) {
      countItem('space-works/work-box');
      const frameIdx = scene.space(context.systemFrame);
      const scaleM = metresPerFrameUnit(context.systemFrame);
      const counts = drawAxisBox(
        scene,
        frameIdx,
        station.orbitState.systemPositionM,
        station.record.boundingBoxM,
        scaleM,
        SPACE_WORK_COLOURS.stationBox,
        true,
        0.15,
      );
      linesEmitted += counts.lines;
      trianglesEmitted += counts.triangles;
    },
  };

  const workPartsLevel: WorldLevel<SpaceWorkPartsCell, SpaceWorkBoxCell> = {
    here: parent => [
      {
        address: `${parent.station.record.address}/parts`,
        pictureKey: parent.station.record.address,
        kind: 'work-parts',
        context: parent.context,
        station: parent.station,
      },
    ],
    size: ({ context, station }, eye) => stationExtent(context, station, eye, 0, 0),
    children: () => [],
    flat({ context, station }, _, scene) {
      countItem('space-works/work-parts');
      const frameIdx = scene.space(context.systemFrame);
      const scaleM = metresPerFrameUnit(context.systemFrame);
      const originM = station.orbitState.systemPositionM;
      const activeParts = station.lifecycle.activeParts;
      const partById = new Map<string, WorkPart>(activeParts.map(p => [p.id, p]));

      for (const part of activeParts) {
        const partCenterM: Vector3 = [
          originM[0] + part.offsetM[0],
          originM[1] + part.offsetM[1],
          originM[2] + part.offsetM[2],
        ];
        const col = PART_COLOURS[part.kind];
        const counts = drawAxisBox(scene, frameIdx, partCenterM, part.boxM, scaleM, col, true, 0);
        linesEmitted += counts.lines;
        trianglesEmitted += counts.triangles;

        for (const joint of part.joints) {
          const other = partById.get(joint.toPartId);
          if (other) {
            const otherCenterM: Vector3 = [
              originM[0] + other.offsetM[0],
              originM[1] + other.offsetM[1],
              originM[2] + other.offsetM[2],
            ];
            scene.line(
              frameIdx,
              toFramePoint(partCenterM, scaleM),
              toFramePoint(otherCenterM, scaleM),
              SPACE_WORK_COLOURS.jointLine,
            );
            linesEmitted++;
          }
        }
      }
    },
  };

  return {
    levels: {
      'space-works/system': systemLevel,
      'space-works/swarm-shell': swarmShellLevel,
      'space-works/work-mark': workMarkLevel,
      'space-works/work-box': workBoxLevel,
      'space-works/work-parts': workPartsLevel,
    },
    costReport(): SpaceWorksCostReport {
      const totalItems = Object.values(itemsByLevel).reduce((acc, n) => acc + n, 0);
      const totalBytes =
        trianglesEmitted * BYTES_PER_TRIANGLE +
        linesEmitted * BYTES_PER_LINE +
        marksEmitted * BYTES_PER_MARK;
      return {
        itemsByLevel: { ...itemsByLevel },
        totalItems,
        trianglesEmitted,
        linesEmitted,
        marksEmitted,
        estimatedBytesPerItem: totalItems > 0 ? totalBytes / totalItems : 0,
      };
    },
    resetCost() {
      for (const k of Object.keys(itemsByLevel)) delete itemsByLevel[k];
      trianglesEmitted = 0;
      linesEmitted = 0;
      marksEmitted = 0;
    },
  };
}

import { PC_PER_KM, positionAt as frameAt, separationPc, type Frame } from '../../../core/physics/frames/coordinates';
import type { Cell, Extent, Eye, WorldLevel } from '../level/world';
import type { FlatScene } from '../debug-picture/scene';
import type { GroupFarSummary, MindRegion } from '../../../makers/life/minds/index';
import { drawMindGroupFar, drawMindGroupNear, drawMindPlace, drawMindTimeline } from './draw';

const METRES_PER_PARSEC = 1e3 / PC_PER_KM;

export interface MindRegionBinding {
  readonly region: MindRegion;
  readonly frame: Frame;
}

export interface MindFarCell extends Cell {
  readonly bindingIndex: number;
  readonly group: GroupFarSummary;
  readonly isFirstInRegion: boolean;
}

export interface MindNearCell extends Cell {
  readonly bindingIndex: number;
  readonly speciesId: string;
  readonly groupIndex: number;
  readonly radiusM: number;
  readonly centerM: readonly [number, number, number];
}

export interface MindLevelOptions {
  readonly writeWords?: boolean;
  readonly showDayLines?: boolean;
  readonly showTimeline?: boolean;
}

function distanceToEyeM(frame: Frame, pointM: readonly [number, number, number], eye: Eye): number {
  const metresPerUnit = frame.unitPc * METRES_PER_PARSEC;
  const targetPos = frameAt(frame, [
    pointM[0] / metresPerUnit,
    pointM[1] / metresPerUnit,
    pointM[2] / metresPerUnit,
  ]);
  const deltaPc = separationPc(eye.at, targetPos);
  const distPc = Math.sqrt(deltaPc[0] * deltaPc[0] + deltaPc[1] * deltaPc[1] + deltaPc[2] * deltaPc[2]);
  return distPc * METRES_PER_PARSEC;
}

export interface MindPlaceCell extends Cell { readonly bindingIndex: number }

export function createMindLevels(
  bindings: readonly MindRegionBinding[],
  options: MindLevelOptions = {},
) {
  const writeWords = options.writeWords ?? true;
  const showDayLines = options.showDayLines ?? true;
  const showTimeline = options.showTimeline ?? true;

  const placeLevel: WorldLevel<MindPlaceCell> = {
    here: () => bindings.map(({ region }, bindingIndex) => ({ address: `${region.regionAddress}/minds`, bindingIndex })),
    size({ bindingIndex }, eye) {
      const { region, frame } = bindings[bindingIndex]!, radiusM = region.world.ground.face.sideM * Math.SQRT1_2;
      return { distanceM: Math.max(0.5, distanceToEyeM(frame, region.world.ground.on(0, 0), eye) - radiusM), radiusM, errorM: radiusM };
    },
    children: () => ['mind-groups'],
    flat({ bindingIndex }, eye, scene) {
      const { region, frame } = bindings[bindingIndex]!, living = region.livingAt(eye.time);
      if (living) drawMindPlace(scene, scene.space(frame), region.world.ground.on(0, 0), living, frame.unitPc * METRES_PER_PARSEC, writeWords);
    },
  };

  const farLevel: WorldLevel<MindFarCell, MindPlaceCell> = {
    here({ bindingIndex }: MindPlaceCell, eye: Eye): MindFarCell[] {
      const { region } = bindings[bindingIndex]!;
      return region.farSummaryAt(eye.time).groups.filter(g => g.livingCount > 0).map((group, n) =>
        ({ address: `${region.regionAddress}/minds/${group.speciesId}/${group.groupIndex}`, bindingIndex, group, isFirstInRegion: n === 0 }));
    },
    size(item: MindFarCell, eye: Eye): Extent {
      const binding = bindings[item.bindingIndex]!;
      const centerDistM = distanceToEyeM(binding.frame, item.group.centerM, eye);
      const distanceM = Math.max(0.5, centerDistM - item.group.radiusM);
      return {
        distanceM,
        radiusM: item.group.radiusM,
        errorM: item.group.radiusM,
      };
    },
    children(item: MindFarCell): readonly string[] {
      return item.group.livingCount > 0 ? ['mind-members'] : [];
    },
    flat(item: MindFarCell, eye: Eye, scene: FlatScene): void {
      const binding = bindings[item.bindingIndex]!;
      const metresPerUnit = binding.frame.unitPc * METRES_PER_PARSEC;
      const space = scene.space(binding.frame);
      drawMindGroupFar(scene, space, item.group, metresPerUnit, writeWords);
      if (showTimeline && item.isFirstInRegion) {
        drawMindTimeline(scene, binding.region, eye.time, {
          screenWidthPx: eye.camera.width,
          screenHeightPx: eye.camera.height,
          writeWords,
        });
      }
    },
  };

  const nearLevel: WorldLevel<MindNearCell, MindFarCell> = {
    here(parent: MindFarCell): MindNearCell[] {
      return [
        {
          address: `${parent.address}/members`,
          bindingIndex: parent.bindingIndex,
          speciesId: parent.group.speciesId,
          groupIndex: parent.group.groupIndex,
          radiusM: parent.group.radiusM,
          centerM: parent.group.centerM,
        },
      ];
    },
    size(item: MindNearCell, eye: Eye): Extent {
      const binding = bindings[item.bindingIndex]!;
      const centerDistM = distanceToEyeM(binding.frame, item.centerM, eye);
      return {
        distanceM: Math.max(0.5, centerDistM - item.radiusM),
        radiusM: item.radiusM,
        errorM: 0,
      };
    },
    children(): readonly string[] {
      return [];
    },
    flat(item: MindNearCell, eye: Eye, scene: FlatScene): void {
      const binding = bindings[item.bindingIndex]!;
      const metresPerUnit = binding.frame.unitPc * METRES_PER_PARSEC;
      const space = scene.space(binding.frame);
      drawMindGroupNear(scene, space, binding.region, item.speciesId, item.groupIndex, eye.time, {
        metresPerUnit,
        writeWords,
        showDayLine: showDayLines,
      });
      if (showTimeline && item.groupIndex === 0 && item.speciesId === binding.region.populations[0]?.record.id) {
        drawMindTimeline(scene, binding.region, eye.time, {
          screenWidthPx: eye.camera.width,
          screenHeightPx: eye.camera.height,
          writeWords,
        });
      }
    },
  };

  return { minds: placeLevel, 'mind-groups': farLevel, 'mind-members': nearLevel };
}

import { FlatScene, SCREEN, Shape } from '../debug-picture/scene';
import {
  starLifeRegisterFields,
  type StarLifeDebugOverlay,
  type TimelinePoint,
} from '../../../makers/life/star-life/debug';
import type { StarLifeFace } from '../../../makers/life/star-life/face';
import type { Vec3 } from '../../../makers/life/star-life/growth/surface-noise';

const COLOUR_UPPER_HUNGRY = 0xff7a66ff;
const COLOUR_LOWER_FED = 0xff282040;
const COLOUR_PETROVA_OUT = 0xff9238ff;
const COLOUR_PETROVA_BACK = 0xff5a18c8;
const COLOUR_FIELD_LINE = 0x80d0b070;
const COLOUR_QUARRY_CLOUD = 0xff50a8e8;
const COLOUR_TIMELINE_AXIS = 0xa0c0c8d0;

export function drawStarLifeDebug(
  scene: FlatScene,
  systemFrameIndex: number,
  overlay: StarLifeDebugOverlay,
  timeline?: readonly TimelinePoint[],
): { readonly marksDrawn: number; readonly linesDrawn: number } {
  let marksDrawn = 0;
  let linesDrawn = 0;

  for (const mark of overlay.coverMarks) {
    const colour = mark.deck === 'upper-hungry' ? COLOUR_UPPER_HUNGRY : COLOUR_LOWER_FED;
    scene.mark(
      systemFrameIndex,
      mark.positionM[0],
      mark.positionM[1],
      mark.positionM[2],
      colour,
      4,
      1.5,
      Shape.disc,
      mark.diameterM,
    );
    marksDrawn++;
  }

  for (const seg of overlay.arcSegments) {
    const colour =
      seg.kind === 'outbound'
        ? COLOUR_PETROVA_OUT
        : seg.kind === 'inbound'
          ? COLOUR_PETROVA_BACK
          : COLOUR_FIELD_LINE;
    scene.line(systemFrameIndex, seg.fromM, seg.toM, colour);
    linesDrawn++;
  }

  if (overlay.quarryMark) {
    const q = overlay.quarryMark;
    scene.mark(
      systemFrameIndex,
      q.positionM[0],
      q.positionM[1],
      q.positionM[2],
      COLOUR_QUARRY_CLOUD,
      8,
      3,
      Shape.diamond,
      2 * q.radiusM,
    );
    marksDrawn++;
  }

  if (timeline && timeline.length > 1) {
    const x0 = 24;
    const widthPx = 220;
    const yBase = 68;
    const heightPx = 36;
    const maxYear = Math.max(1, timeline[timeline.length - 1]!.year);
    scene.line(SCREEN, [x0, yBase, 0], [x0 + widthPx, yBase, 0], COLOUR_TIMELINE_AXIS);
    linesDrawn++;
    for (let i = 1; i < timeline.length; i++) {
      const prev = timeline[i - 1]!;
      const curr = timeline[i]!;
      const px0 = x0 + (prev.year / maxYear) * widthPx;
      const py0 = yBase - Math.min(1, prev.coverMean / 0.4) * heightPx;
      const px1 = x0 + (curr.year / maxYear) * widthPx;
      const py1 = yBase - Math.min(1, curr.coverMean / 0.4) * heightPx;
      scene.line(SCREEN, [px0, py0, 0], [px1, py1, 0], COLOUR_PETROVA_OUT);
      linesDrawn++;
    }
  }

  return { marksDrawn, linesDrawn };
}

export interface StarLifeWorldMapDescriptor {
  readonly id: string;
  readonly name: string;
  readonly group: 'Life';
  readonly unit: string;
  readonly scale: { readonly of: 'amount'; readonly low: number; readonly high: number };
  read(direction: Vec3): number;
}

export function starLifeWorldMaps(
  face: StarLifeFace,
  target: 'star' | 'quarry-planet',
  starRadiusM: number,
  quarryWorldRadiusM?: number,
  clockDays = 0,
): readonly StarLifeWorldMapDescriptor[] {
  return starLifeRegisterFields(face, starRadiusM, quarryWorldRadiusM, clockDays)
    .filter(field => field.target === target)
    .map(field => ({
      id: field.id,
      name: field.name,
      group: 'Life',
      unit: field.unit,
      scale: { of: 'amount', low: field.low, high: field.high },
      read: dir => field.read(dir),
    }));
}

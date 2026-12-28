import { parsecM } from '../../../core/physics/constants';
import { positionAt, separationPc, type Frame, type Vec3 } from '../../../core/physics/frames/coordinates';
import type { FoundWay, WayKnot } from '../../../makers/built/ways/routes/search';
import { Shape, type FlatScene } from '../debug-picture/scene';
import type { Cell, Extent, Eye, WorldLevel } from '../level/world';
import { drawWayKnots, wayModeColour } from './draw';

const METRES_PER_PC = parsecM;

export interface WayTreeEntry {
  id: string;
  way: FoundWay;
  bodyFrame: Frame;
  metresPerBodyUnit: number;
  walkerCount: number;
}

export interface WayLevelCell extends Cell {
  entry: WayTreeEntry;
  startIndex: number;
  endIndex: number;
  depth: number;
  walkerCount: number;
  summedCostS: number;
  summedDistanceM: number;
  centerM: Vec3;
  boundingRadiusM: number;
  geometricErrorM: number;
}

function chordDeviationM(knots: readonly WayKnot[], i0: number, i1: number): {
  centerM: Vec3;
  boundingRadiusM: number;
  geometricErrorM: number;
} {
  const a = knots[i0]!.positionM, b = knots[i1]!.positionM;
  const centerM: Vec3 = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
  let boundingRadiusM = Math.hypot(b[0] - centerM[0], b[1] - centerM[1], b[2] - centerM[2]);
  const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ab2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  let maxDevM = 0;

  for (let i = i0 + 1; i < i1; i++) {
    const p = knots[i]!.positionM;
    const r = Math.hypot(p[0] - centerM[0], p[1] - centerM[1], p[2] - centerM[2]);
    if (r > boundingRadiusM) boundingRadiusM = r;
    const t = ab2 > 1e-12
      ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / ab2))
      : 0;
    const proj: Vec3 = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t];
    const dev = Math.hypot(p[0] - proj[0], p[1] - proj[1], p[2] - proj[2]);
    if (dev > maxDevM) maxDevM = dev;
  }
  return { centerM, boundingRadiusM: Math.max(0.5, boundingRadiusM), geometricErrorM: maxDevM };
}

function makeWayCell(
  entry: WayTreeEntry,
  startIndex: number,
  endIndex: number,
  depth: number,
  walkerCount: number
): WayLevelCell {
  const knots = entry.way.knots;
  const k0 = knots[startIndex]!, k1 = knots[endIndex]!;
  const summedCostS = k1.cumulativeCostS - k0.cumulativeCostS;
  const summedDistanceM = k1.cumulativeDistanceM - k0.cumulativeDistanceM;
  const { centerM, boundingRadiusM, geometricErrorM } = chordDeviationM(knots, startIndex, endIndex);
  return {
    address: `${entry.way.worldAddress}/ways/${entry.id}/${depth}/${startIndex}-${endIndex}`,
    entry,
    startIndex,
    endIndex,
    depth,
    walkerCount,
    summedCostS,
    summedDistanceM,
    centerM,
    boundingRadiusM,
    geometricErrorM,
  };
}

function splitWalkersDeterministically(totalWalkers: number, leftEdges: number, rightEdges: number): [number, number] {
  const allEdges = Math.max(1, leftEdges + rightEdges);
  const left = Math.round((totalWalkers * leftEdges) / allEdges);
  return [left, totalWalkers - left];
}

export function splitWayCell(cell: WayLevelCell): readonly [WayLevelCell, WayLevelCell] | null {
  if (cell.endIndex - cell.startIndex <= 1) return null;
  const mid = (cell.startIndex + cell.endIndex) >> 1;
  const [leftWalkers, rightWalkers] = splitWalkersDeterministically(
    cell.walkerCount,
    mid - cell.startIndex,
    cell.endIndex - mid
  );
  return [
    makeWayCell(cell.entry, cell.startIndex, mid, cell.depth + 1, leftWalkers),
    makeWayCell(cell.entry, mid, cell.endIndex, cell.depth + 1, rightWalkers),
  ];
}

export function waysWorldLevel(entries: readonly WayTreeEntry[]): WorldLevel<WayLevelCell, Cell> {
  return {
    here(parent: Cell): Iterable<WayLevelCell> {
      if ('entry' in parent) {
        const split = splitWayCell(parent as WayLevelCell);
        return split ?? [];
      }
      const roots: WayLevelCell[] = [];
      for (const e of entries) {
        if (e.way.knots.length < 2) continue;
        roots.push(makeWayCell(e, 0, e.way.knots.length - 1, 0, e.walkerCount));
      }
      return roots;
    },

    size(item: WayLevelCell, eye: Eye): Extent {
      const inv = 1 / item.entry.metresPerBodyUnit;
      const itemPos = positionAt(item.entry.bodyFrame, [
        item.centerM[0] * inv,
        item.centerM[1] * inv,
        item.centerM[2] * inv,
      ]);
      const sepPc = separationPc(eye.at, itemPos);
      const centerDistM = Math.hypot(sepPc[0], sepPc[1], sepPc[2]) * METRES_PER_PC;
      const distanceM = Math.max(0.1, centerDistM);
      return {
        distanceM,
        radiusM: item.boundingRadiusM,
        errorM: item.geometricErrorM,
      };
    },

    children(item: WayLevelCell): readonly string[] {
      return item.endIndex - item.startIndex > 1 ? ['ways'] : [];
    },

    flat(item: WayLevelCell, eye: Eye, scene: FlatScene): void {
      const knots = item.entry.way.knots;
      const pair = [knots[item.startIndex]!, knots[item.endIndex]!];
      drawWayKnots(scene, pair, item.entry.bodyFrame, eye.frames.scene, item.entry.metresPerBodyUnit);
      if (item.walkerCount > 0) {
        const inv = 1 / item.entry.metresPerBodyUnit;
        const posInScene = separationPc(
          positionAt(eye.frames.scene, [0, 0, 0]),
          positionAt(item.entry.bodyFrame, [item.centerM[0] * inv, item.centerM[1] * inv, item.centerM[2] * inv])
        ).map(pc => pc / eye.frames.scene.unitPc) as Vec3;
        const spaceIdx = scene.space(eye.frames.scene);
        const sizePx = Math.min(14, 4 + Math.log2(1 + item.walkerCount) * 1.5);
        scene.mark(spaceIdx, posInScene[0], posInScene[1], posInScene[2], wayModeColour(pair[1]!.mode), sizePx, 2, Shape.disc);
      }
    },
  };
}

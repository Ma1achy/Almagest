import { parsecM } from '../../../core/physics/constants';
import { type Frame, type Vec3, convert } from '../../../core/physics/frames/coordinates';
import type { Vector3 } from '../../../universe/systems/record';
import type { FlatPoint, FlatScene } from '../debug-picture/scene';
import type { Eye } from '../level/world';

export function metresPerFrameUnit(frame: Frame): number {
  // source: IAU 2012 parsec in metres 3.0856775814913673e16
  return frame.unitPc * parsecM;
}

export function toFramePoint(posM: Vector3, scaleM: number): FlatPoint {
  return [posM[0] / scaleM, posM[1] / scaleM, posM[2] / scaleM];
}

export function eyePosInSystemMetres(eye: Eye, systemFrame: Frame): Vec3 {
  const local = convert(eye.at, systemFrame);
  const scaleM = metresPerFrameUnit(systemFrame);
  return [local.offset[0] * scaleM, local.offset[1] * scaleM, local.offset[2] * scaleM];
}

export function distM(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
}

export function drawAxisBox(
  scene: FlatScene,
  frameIdx: number,
  centerM: Vector3,
  boxM: Vector3,
  scaleM: number,
  colour: number,
  solidFaces: boolean,
  insetM = 0,
): { readonly lines: number; readonly triangles: number } {
  const hx = Math.max(0.1, 0.5 * boxM[0] - insetM);
  const hy = Math.max(0.1, 0.5 * boxM[1] - insetM);
  const hz = Math.max(0.1, 0.5 * boxM[2] - insetM);
  const corners: FlatPoint[] = [
    toFramePoint([centerM[0] - hx, centerM[1] - hy, centerM[2] - hz], scaleM),
    toFramePoint([centerM[0] + hx, centerM[1] - hy, centerM[2] - hz], scaleM),
    toFramePoint([centerM[0] + hx, centerM[1] + hy, centerM[2] - hz], scaleM),
    toFramePoint([centerM[0] - hx, centerM[1] + hy, centerM[2] - hz], scaleM),
    toFramePoint([centerM[0] - hx, centerM[1] - hy, centerM[2] + hz], scaleM),
    toFramePoint([centerM[0] + hx, centerM[1] - hy, centerM[2] + hz], scaleM),
    toFramePoint([centerM[0] + hx, centerM[1] + hy, centerM[2] + hz], scaleM),
    toFramePoint([centerM[0] - hx, centerM[1] + hy, centerM[2] + hz], scaleM),
  ];

  const edges: readonly (readonly [number, number])[] = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  for (const [i, j] of edges) {
    scene.line(frameIdx, corners[i]!, corners[j]!, colour);
  }

  let triangles = 0;
  if (solidFaces) {
    const quads: readonly (readonly [number, number, number, number])[] = [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [1, 2, 6, 5],
      [3, 0, 4, 7],
    ];
    for (const [a, b, c, d] of quads) {
      scene.triangle(frameIdx, corners[a]!, corners[b]!, corners[c]!, colour);
      scene.triangle(frameIdx, corners[a]!, corners[c]!, corners[d]!, colour);
      triangles += 2;
    }
  }
  return { lines: edges.length, triangles };
}

export function drawInclinedCircle(
  scene: FlatScene,
  frameIdx: number,
  centerM: Vector3,
  radiusM: number,
  incRad: number,
  nodeRad: number,
  segments: number,
  scaleM: number,
  colour: number,
): number {
  const cosI = Math.cos(incRad);
  const sinI = Math.sin(incRad);
  const cosN = Math.cos(nodeRad);
  const sinN = Math.sin(nodeRad);

  const ptAt = (idx: number): FlatPoint => {
    const a = (2 * Math.PI * idx) / segments;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    return toFramePoint(
      [
        centerM[0] + radiusM * (cosN * ca - sinN * sa * cosI),
        centerM[1] + radiusM * (sinN * ca + cosN * sa * cosI),
        centerM[2] + radiusM * (sa * sinI),
      ],
      scaleM,
    );
  };

  let prev = ptAt(0);
  for (let i = 1; i <= segments; i++) {
    const next = ptAt(i);
    scene.line(frameIdx, prev, next, colour);
    prev = next;
  }
  return segments;
}

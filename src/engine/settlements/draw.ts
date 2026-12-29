import { Shape, type FlatPoint, type FlatScene } from '../flat-scene';
import type { LocalPoint2, Metres, UnitDir3 } from '../../makers/settlements/units';
import { tangentBasisAt } from '../../makers/settlements/world';

export const SETTLEMENT_COLOURS = {
  townMark: 0xff3b52d9,
  cityMark: 0xff2828e0,
  ruinMark: 0xff706a62,
  roadLine: 0xff98c4dc,
  laneLine: 0xff80a4b8,
  railLine: 0xff2c2c34,
  canalLine: 0xffc88c34,
  wireLine: 0xffd0d040,
  shipLaneLine: 0xffe8d898,
  waterChannel: 0xffd69838,
  streetLine: 0xffd4d8e0,
  wallLine: 0xff463c36,
  squareFill: 0xff6da464,
  marketFill: 0xff9cc0d6,
  burialFill: 0xff687c74,
  blockBox: 0xff8c92a4,
  homeBox: 0xff788cb4,
  workBox: 0xff6e7682,
  sacredBox: 0xff8a587e,
  nightLight: 0xff70e8ff,
  stationMark: 0xff52f2f2,
  swarmLine: 0xff30b8ff,
} as const;

export interface BodyTangentFrame {
  readonly frameIndex: number;
  readonly centreDir: UnitDir3;
  readonly radiusM: Metres;
  readonly east: UnitDir3;
  readonly north: UnitDir3;
}

export function makeBodyTangentFrame(
  frameIndex: number,
  centreDir: UnitDir3,
  radiusM: Metres,
): BodyTangentFrame {
  const { east, north } = tangentBasisAt(centreDir);
  return { frameIndex, centreDir, radiusM, east, north };
}

export function localPointToBody3(
  tangent: BodyTangentFrame,
  point: LocalPoint2,
  elevationM: Metres,
  coarseLowerM = 0,
): FlatPoint {
  const radialM = tangent.radiusM + elevationM - coarseLowerM;
  const x = tangent.centreDir[0] * radialM + tangent.east[0] * point[0] + tangent.north[0] * point[1];
  const y = tangent.centreDir[1] * radialM + tangent.east[1] * point[0] + tangent.north[1] * point[1];
  const z = tangent.centreDir[2] * radialM + tangent.east[2] * point[0] + tangent.north[2] * point[1];
  return [x, y, z];
}

export function drawPolyline3(
  scene: FlatScene,
  tangent: BodyTangentFrame,
  points: readonly LocalPoint2[],
  elevationsM: readonly Metres[],
  colour: number,
  liftM = 0.5,
): number {
  let emitted = 0;
  for (let i = 1; i < points.length; i++) {
    const a = localPointToBody3(tangent, points[i - 1]!, (elevationsM[i - 1] ?? 0) + liftM);
    const b = localPointToBody3(tangent, points[i]!, (elevationsM[i] ?? 0) + liftM);
    scene.line(tangent.frameIndex, a, b, colour);
    emitted++;
  }
  return emitted;
}

export function drawFlatRing(
  scene: FlatScene,
  tangent: BodyTangentFrame,
  ring: readonly LocalPoint2[],
  elevationM: Metres,
  colour: number,
  coarseLowerM = 0,
): number {
  if (ring.length < 3) return 0;
  const v0 = localPointToBody3(tangent, ring[0]!, elevationM, coarseLowerM);
  let triangles = 0;
  for (let i = 1; i < ring.length - 1; i++) {
    const v1 = localPointToBody3(tangent, ring[i]!, elevationM, coarseLowerM);
    const v2 = localPointToBody3(tangent, ring[i + 1]!, elevationM, coarseLowerM);
    scene.triangle(tangent.frameIndex, v0, v1, v2, colour);
    triangles++;
  }
  return triangles;
}

export function drawExtrudedBox(
  scene: FlatScene,
  tangent: BodyTangentFrame,
  ring: readonly LocalPoint2[],
  baseElevationM: Metres,
  heightM: Metres,
  colour: number,
  coarseLowerM = 0,
): number {
  if (ring.length < 3) return 0;
  const bottom = ring.map(p => localPointToBody3(tangent, p, baseElevationM, coarseLowerM));
  const top = ring.map(p => localPointToBody3(tangent, p, baseElevationM + heightM, coarseLowerM));
  let triangles = 0;
  for (let i = 1; i < top.length - 1; i++) {
    scene.triangle(tangent.frameIndex, top[0]!, top[i]!, top[i + 1]!, colour);
    triangles++;
  }
  for (let i = 0; i < ring.length; i++) {
    const next = (i + 1) % ring.length;
    scene.triangle(tangent.frameIndex, bottom[i]!, bottom[next]!, top[next]!, colour);
    scene.triangle(tangent.frameIndex, bottom[i]!, top[next]!, top[i]!, colour);
    triangles += 2;
  }
  return triangles;
}

export function drawSiteMark(
  scene: FlatScene,
  tangent: BodyTangentFrame,
  centre: LocalPoint2,
  elevationM: Metres,
  colour: number,
  sizePx: number,
  diameterM: Metres,
  shape: typeof Shape[keyof typeof Shape] = Shape.square,
): void {
  const pos = localPointToBody3(tangent, centre, elevationM + 1);
  scene.mark(tangent.frameIndex, pos[0], pos[1], pos[2], colour, sizePx, 2, shape, diameterM);
}

import { add, scale } from '../../../core/math/vec';
import { placedOver, plumbUp, type Figured } from '../../../makers/land/planet-sites/land/ground/datum';
import { Shape, type FlatPoint, type FlatScene } from '../debug-picture/scene';
import type { LocalPoint2, Metres, UnitDir3 } from '../../../makers/built/settlements/units';
import { localToSphereDir, tangentBasisAt } from '../../../makers/built/settlements/world';
export { localToSphereDir };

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
  swarmLine: 0xff30b8ff,
} as const;

export interface BodyTangentFrame {
  readonly frameIndex: number;
  readonly centreDir: UnitDir3;
  readonly world: Figured;
  readonly east: UnitDir3;
  readonly north: UnitDir3;
}

export function makeBodyTangentFrame(
  frameIndex: number,
  centreDir: UnitDir3,
  world: Figured,
): BodyTangentFrame {
  const { east, north } = tangentBasisAt(centreDir);
  return { frameIndex, centreDir, world, east, north };
}

export function localPointToBody3(
  tangent: BodyTangentFrame,
  point: LocalPoint2,
  elevationM: Metres,
  coarseLowerM = 0,
): FlatPoint {
  const { centreDir, world } = tangent;
  return placedOver(world, [...localToSphereDir(centreDir, ...point, world.radiusM, tangent)], elevationM - coarseLowerM);
}

// source: OURS, walls rise along the plumb line of the plot they stand on
export function risingFrom(tangent: BodyTangentFrame, foot: LocalPoint2, elevationM: Metres, coarseLowerM = 0) {
  const { centreDir, world } = tangent, datum = world.land?.datum;
  if (!datum) return (point: LocalPoint2, heightM: Metres): FlatPoint => localPointToBody3(tangent, point, elevationM + heightM, coarseLowerM);
  const up = plumbUp(datum, [...localToSphereDir(centreDir, ...foot, world.radiusM, tangent)]);
  return (point: LocalPoint2, heightM: Metres): FlatPoint => add(localPointToBody3(tangent, point, elevationM, coarseLowerM), scale(up, heightM));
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
  const rising = risingFrom(tangent, ring[0]!, baseElevationM, coarseLowerM);
  const bottom = ring.map(p => rising(p, 0)), top = ring.map(p => rising(p, heightM));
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

import { direction } from '../../../core/math/geometry/cube';
import { positionAt, convert, type Frame, type Vec3 } from '../../../core/physics/frames/coordinates';
import type { Moment } from '../../../universe/time/clock';
import { cellTraversalSummary, type WayMode } from '../../../makers/built/ways/routes/cost';
import { wayAtMoment, type RepeatingWaySchedule } from '../../../makers/built/ways/closed-form';
import type { CrowdWalkerState } from '../../../makers/built/ways/crowd';
import { unitDir, type WayGroundSource, type WayLayer } from '../../../makers/built/ways/ground-sample';
import type { WayBodyRecord } from '../../../makers/built/ways/record';
import type { GrownRoad } from '../../../makers/built/ways/roads';
import type { FoundWay, WayKnot } from '../../../makers/built/ways/routes/search';
import { WAY_TILE_SIDE, faceCellsAtLevel, type WayTile } from '../../../makers/built/ways/tiles';
import { flatGround } from '../debug-picture/cells';
import { SCREEN, Shape, type FlatPoint, type FlatScene } from '../debug-picture/scene';

const BLOCKED_COLOUR = 0xff4824d8;

function hslToAbgr(hueDeg: number, chroma01: number, light01: number, alpha01 = 1): number {
  const c = chroma01 * Math.min(light01, 1 - light01);
  const ch = (n: number) => {
    const k = (n + hueDeg / 30) % 12;
    return Math.round(255 * (light01 - c * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  const a = Math.round(255 * Math.max(0, Math.min(1, alpha01)));
  return ((a << 24) | (ch(4) << 16) | (ch(8) << 8) | ch(0)) >>> 0;
}

export function wayCostColour(relativeCost: number, blocked: boolean): number {
  if (blocked || !Number.isFinite(relativeCost)) return BLOCKED_COLOUR;
  const clamped = Math.max(1, Math.min(10, relativeCost));
  const share = Math.log(clamped) / Math.log(10);
  const hue = 148 * (1 - share) + 12 * share;
  return hslToAbgr(hue, 0.85, 0.52);
}

export function wayModeColour(mode: WayMode): number {
  switch (mode) {
    case 'walk': return 0xff58e070;
    case 'inside': return 0xff80e8c8;
    case 'wade': return 0xffe8b838;
    case 'swim': return 0xfff07828;
    case 'climb': return 0xff48a8ff;
    case 'fly': return 0xffffd870;
    case 'burrow': return 0xff4878b8;
    case 'blocked': return BLOCKED_COLOUR;
  }
}

export function drawGroundCostTile(
  scene: FlatScene,
  frameIndex: number,
  tile: WayTile,
  who: WayBodyRecord,
  radiusM: number,
  layer: WayLayer = 'ground',
  offsetFromSurfaceM = 0,
  metresPerFrameUnit = 1
): { passableCells: number; blockedCells: number } {
  const { face, level, tx, ty } = tile.address;
  const n = faceCellsAtLevel(level);
  const baseGx = tx * WAY_TILE_SIDE;
  const baseGy = ty * WAY_TILE_SIDE;
  const invScale = 1 / metresPerFrameUnit;
  let passableCells = 0;
  let blockedCells = 0;

  const cornerPoint = (gxCorner: number, gyCorner: number, heightM: number, riseM: number): FlatPoint => {
    const u = (2 * gxCorner) / n - 1;
    const v = (2 * gyCorner) / n - 1;
    const d = direction(face, u, v);
    const r = (radiusM + riseM + heightM + offsetFromSurfaceM) * invScale;
    return [d[0] * r, d[1] * r, d[2] * r];
  };

  for (let cy = 0; cy < WAY_TILE_SIDE; cy++) {
    for (let cx = 0; cx < WAY_TILE_SIDE; cx++) {
      const rec = tile.cells[cy * WAY_TILE_SIDE + cx]!;
      const summary = cellTraversalSummary(who, rec.sample, layer, offsetFromSurfaceM);
      if (summary.blocked) blockedCells++;
      else passableCells++;
      const colour = wayCostColour(summary.relativeCost, summary.blocked);
      const gx = baseGx + cx, gy = baseGy + cy;
      const h = rec.sample.heightM, riseM = rec.sample.figureRiseM ?? 0;
      const p00 = cornerPoint(gx, gy, h, riseM);
      const p10 = cornerPoint(gx + 1, gy, h, riseM);
      const p11 = cornerPoint(gx + 1, gy + 1, h, riseM);
      const p01 = cornerPoint(gx, gy + 1, h, riseM);
      scene.triangle(frameIndex, p00, p10, p11, colour);
      scene.triangle(frameIndex, p00, p11, p01, colour);
    }
  }

  return { passableCells, blockedCells };
}

export function makeWayCostPatchView(
  scene: FlatScene,
  who: WayBodyRecord,
  source: WayGroundSource,
  when: Moment,
  layer: WayLayer = 'ground',
  offsetFromSurfaceM = 0
): { add(frame: number, points: Vec3[], level: number): void } {
  return {
    add(frame: number, points: Vec3[], level: number): void {
      const side = Math.round(Math.sqrt(points.length)) - 1;
      if (side < 1) return;
      const cellW = (2 * source.radiusM) / (64 * 2 ** level);
      for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
          const a = y * (side + 1) + x;
          const b = a + side + 1;
          const p00 = points[a]!, p10 = points[a + 1]!, p01 = points[b]!, p11 = points[b + 1]!;
          const mid: Vec3 = [
            (p00[0] + p10[0] + p01[0] + p11[0]) * 0.25,
            (p00[1] + p10[1] + p01[1] + p11[1]) * 0.25,
            (p00[2] + p10[2] + p01[2] + p11[2]) * 0.25,
          ];
          const sample = source.sample(unitDir(mid), cellW, when);
          const summary = cellTraversalSummary(who, sample, layer, offsetFromSurfaceM);
          const colour = wayCostColour(summary.relativeCost, summary.blocked);
          scene.triangle(frame, p00, p10, p01, colour);
          scene.triangle(frame, p01, p10, p11, colour);
        }
      }
    },
  };
}

function knotInTargetFrame(
  knotPosM: Vec3,
  bodyFrame: Frame,
  targetFrame: Frame,
  metresPerBodyUnit: number
): FlatPoint {
  const offsetInBody: Vec3 = [
    knotPosM[0] / metresPerBodyUnit,
    knotPosM[1] / metresPerBodyUnit,
    knotPosM[2] / metresPerBodyUnit,
  ];
  return convert(positionAt(bodyFrame, offsetInBody), targetFrame).offset;
}

export function drawWayKnots(
  scene: FlatScene,
  knots: readonly WayKnot[],
  bodyFrame: Frame,
  targetFrame: Frame,
  metresPerBodyUnit = 1,
  fixedColour?: number
): number {
  if (knots.length === 0) return 0;
  const frameIndex = scene.space(targetFrame);
  if (knots.length === 1) {
    const pt = knotInTargetFrame(knots[0]!.positionM, bodyFrame, targetFrame, metresPerBodyUnit);
    scene.mark(frameIndex, pt[0], pt[1], pt[2], fixedColour ?? wayModeColour(knots[0]!.mode), 6, 3, Shape.pin);
    return 0;
  }
  let prev = knotInTargetFrame(knots[0]!.positionM, bodyFrame, targetFrame, metresPerBodyUnit);
  scene.mark(frameIndex, prev[0], prev[1], prev[2], 0xffffffff, 5, 2, Shape.diamond);
  let segments = 0;
  for (let i = 1; i < knots.length; i++) {
    const cur = knotInTargetFrame(knots[i]!.positionM, bodyFrame, targetFrame, metresPerBodyUnit);
    const colour = fixedColour ?? wayModeColour(knots[i]!.mode);
    scene.line(frameIndex, prev, cur, colour);
    prev = cur;
    segments++;
  }
  scene.mark(frameIndex, prev[0], prev[1], prev[2], fixedColour ?? wayModeColour(knots[knots.length - 1]!.mode), 6, 3, Shape.pin);
  return segments;
}

export function drawFoundWay(
  scene: FlatScene,
  way: FoundWay,
  bodyFrame: Frame,
  targetFrame: Frame,
  options: {
    atMoment?: Moment;
    schedule?: RepeatingWaySchedule;
    metresPerBodyUnit?: number;
    drawCoarseUnderlay?: boolean;
  } = {}
): { lineSegments: number; drewWalker: boolean } {
  const metresPerUnit = options.metresPerBodyUnit ?? 1;
  let lineSegments = 0;
  if (options.drawCoarseUnderlay && way.coarseKnots.length > 1) {
    lineSegments += drawWayKnots(scene, way.coarseKnots, bodyFrame, targetFrame, metresPerUnit, 0x66ffffff);
  }
  lineSegments += drawWayKnots(scene, way.knots, bodyFrame, targetFrame, metresPerUnit);

  let drewWalker = false;
  if (options.atMoment !== undefined) {
    const st = wayAtMoment(way, options.atMoment, options.schedule);
    const pt = knotInTargetFrame(st.positionM, bodyFrame, targetFrame, metresPerUnit);
    const frameIndex = scene.space(targetFrame);
    scene.mark(frameIndex, pt[0], pt[1], pt[2], wayModeColour(st.mode), 8, 4, Shape.disc);
    drewWalker = true;
  }
  return { lineSegments, drewWalker };
}

export function drawRoadNetwork(
  scene: FlatScene,
  roads: readonly GrownRoad[],
  bodyFrame: Frame,
  targetFrame: Frame,
  metresPerBodyUnit = 1
): number {
  let segments = 0;
  for (const r of roads) {
    const colour = r.rank === 'artery'
      ? 0xff50f0ff
      : r.rank === 'road'
        ? 0xff60c8ff
        : r.rank === 'track'
          ? 0xff70a8e0
          : 0xff8898b8;
    segments += drawWayKnots(scene, r.way.knots, bodyFrame, targetFrame, metresPerBodyUnit, colour);
  }
  return segments;
}

export function drawCrowdStates(
  scene: FlatScene,
  states: Iterable<CrowdWalkerState>,
  bodyFrame: Frame,
  targetFrame: Frame,
  metresPerBodyUnit = 1
): number {
  const frameIndex = scene.space(targetFrame);
  let count = 0;
  for (const st of states) {
    const pt = knotInTargetFrame(st.positionM, bodyFrame, targetFrame, metresPerBodyUnit);
    const colour = st.yielding
      ? 0xff4050ff
      : st.queued
        ? 0xff40c8ff
        : st.direction === 1
          ? 0xff70f080
          : 0xffffc050;
    scene.mark(frameIndex, pt[0], pt[1], pt[2], colour, 5, 2, Shape.disc);
    const tipM: Vec3 = [
      st.positionM[0] + st.headingVec[0] * 1.2,
      st.positionM[1] + st.headingVec[1] * 1.2,
      st.positionM[2] + st.headingVec[2] * 1.2,
    ];
    const tip = knotInTargetFrame(tipM, bodyFrame, targetFrame, metresPerBodyUnit);
    scene.line(frameIndex, pt, tip, colour);
    count++;
  }
  return count;
}

export function drawWayCostKey(scene: FlatScene, writeLetters = false): void {
  flatGround(scene, 180, 74, 8, 8);
  const rows: readonly [label: string, colour: number][] = [
    ['Easy way', wayCostColour(1, false)],
    ['Steep or wet', wayCostColour(3.2, false)],
    ['Blocked', wayCostColour(Infinity, true)],
  ];
  for (let i = 0; i < rows.length; i++) {
    const [label, colour] = rows[i]!;
    const y = 22 + i * 20;
    scene.mark(SCREEN, 20, y, 0, colour, 10, 10, Shape.square);
    if (writeLetters) {
      scene.text(SCREEN, [0, 0, 0], label, 0xffffffff, 32, y - 6, 1);
    }
  }
}

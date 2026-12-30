import { meshLevels } from '../../../engine/simulate/surface/level/mesh';
import { facesOf } from '../../../engine/simulate/solid/geometry/bodies';
import { worldKind } from '../../../engine/run/things/kind';
import type { Made } from '../../../makers/shared/records/things';
import { NONE, materialRow, type MaterialRow, type Vector3 } from '../../../core/physics/matter/types';
import { substance } from '../../../core/physics/matter/substances/index';
import { BRICK, COURSE, Mason, PART, TILE, facePoint, face, type Face, type Hole } from './mason';

type Metres = number;

export interface Opening { wall: 0 | 1 | 2 | 3; u: Metres; widthM: number; fromCourse: number; courses: number; door: boolean }
export interface House {
  seed: number;
  longM: number; deepM: number; eavesCourses: number;
  pitchDeg: number;
  openings: readonly Opening[];
  chimneyM: number;
  brick: MaterialRow; mortar: MaterialRow; tile: MaterialRow; wood: MaterialRow; glass: MaterialRow;
}
const FOOT_M = 6 * COURSE, EAVES_M = 0.25, VERGE_M = 0.08, STACK_M = 12 * COURSE, STACK_X_M = 0.45, STACK_Y_M = 0.3, REVEAL_M = 0.1;
const ARCH = 3 * COURSE, FRAME_M = 0.036;
const eavesM = (h: House) => h.eavesCourses * COURSE, slope = (h: House) => Math.tan(h.pitchDeg * Math.PI / 180), ridgeM = (h: House) => eavesM(h) + h.deepM / 2 * slope(h);
const JOINTS = 1 - BRICK.high * (BRICK.long + BRICK.short) / (COURSE * (BRICK.long + BRICK.short + 2 * BRICK.joint));
const UP: Vector3 = [0, 0, 1];
function openShares(h: House): { wood: number; glass: number } {
  const wallsM2 = 4 * (h.longM / 2 + h.deepM / 2) * (FOOT_M + eavesM(h)) + h.deepM ** 2 / 2 * slope(h), areaM2 = (door: boolean) => h.openings.reduce((sum, o) => sum + (o.door === door ? o.widthM * o.courses * COURSE : 0), 0);
  const panes = (1 - 2 * FRAME_M / 0.4) ** 2;
  return { wood: (areaM2(true) + areaM2(false) * (1 - panes)) / wallsM2, glass: areaM2(false) * panes / wallsM2 };
}
const round = (x: number, y: number, hx: number, hy: number, z: number): Face[] =>
  [face([x - hx, y - hy, z], [1, 0, 0], UP, 2 * hx), face([x + hx, y - hy, z], [0, 1, 0], UP, 2 * hy), face([x + hx, y + hy, z], [-1, 0, 0], UP, 2 * hx), face([x - hx, y + hy, z], [0, -1, 0], UP, 2 * hy)];

function fill(m: Mason, f: Face, o: Hole, door: boolean): void {
  const [a, b, c, d] = [o.u, o.u + o.w, o.v, o.v + o.h], p = (u: number, v: number, q: number) => facePoint(f, u, v, q);
  m.quad(p(a, c, 0), p(a, c, -REVEAL_M), p(a, d, -REVEAL_M), p(a, d, 0), PART.wall); m.quad(p(b, c, -REVEAL_M), p(b, c, 0), p(b, d, 0), p(b, d, -REVEAL_M), PART.wall);
  m.quad(p(a, d, -REVEAL_M), p(b, d, -REVEAL_M), p(b, d, 0), p(a, d, 0), PART.wall); m.quad(p(a, c, 0), p(b, c, 0), p(b, c, -REVEAL_M), p(a, c, -REVEAL_M), door ? PART.wall : PART.wood);
  const bar = (u0: number, u1: number, v0: number, v1: number, q: number) => {
    const own = m.u(), k = q - 0.03;
    m.quad(p(u0, v0, q), p(u1, v0, q), p(u1, v1, q), p(u0, v1, q), PART.wood, own); m.quad(p(u0, v0, k), p(u0, v0, q), p(u0, v1, q), p(u0, v1, k), PART.wood, own); m.quad(p(u1, v0, q), p(u1, v0, k), p(u1, v1, k), p(u1, v1, q), PART.wood, own);
    m.quad(p(u0, v1, q), p(u1, v1, q), p(u1, v1, k), p(u0, v1, k), PART.wood, own); m.quad(p(u0, v0, k), p(u1, v0, k), p(u1, v0, q), p(u0, v0, q), PART.wood, own);
  };
  if (door) {
    const n = Math.max(3, Math.round(o.w / 0.16)), w = o.w / n;
    m.quad(p(a, c, -REVEAL_M + 0.02), p(b, c, -REVEAL_M + 0.02), p(b, d, -REVEAL_M + 0.02), p(a, d, -REVEAL_M + 0.02), PART.wood);
    for (let i = 0; i < n; i++) bar(a + i * w + 0.002, a + (i + 1) * w - 0.002, c, d, -REVEAL_M + 0.03 + 0.002 * m.u());
    return;
  }
  m.quad(p(a, c, -REVEAL_M), p(b, c, -REVEAL_M), p(b, d, -REVEAL_M), p(a, d, -REVEAL_M), PART.glass);
  const t = 0.05, s = 0.022, across = Math.max(2, Math.round(o.w / 0.4)), up = Math.max(2, Math.round(o.h / 0.4)), q = -REVEAL_M + 0.035;
  bar(a, a + t, c, d, q); bar(b - t, b, c, d, q); bar(a + t, b - t, c, c + t, q); bar(a + t, b - t, d - t, d, q);
  for (let i = 1; i < across; i++) { const u = a + o.w * i / across; bar(u - s / 2, u + s / 2, c + t, d - t, q - 0.008); }
  for (let i = 1; i < up; i++) { const v = c + o.h * i / up; bar(a + t, b - t, v - s / 2, v + s / 2, q - 0.012); }
}

export function build(h: House, laid: boolean): Made {
  const m = new Mason(h.seed), top = FOOT_M + eavesM(h), k = slope(h);
  round(0, 0, h.longM / 2, h.deepM / 2, -FOOT_M).forEach((f, wall) => {
    const gable = wall % 2 === 1, high = gable ? FOOT_M + ridgeM(h) : top, mine = h.openings.filter(o => o.wall === wall), holes = mine.map(o => ({ u: o.u, v: FOOT_M + o.fromCourse * COURSE, w: o.widthM, h: o.courses * COURSE }));
    const span = (v: number): [number, number] => { const over = gable ? Math.min(Math.max(0, v - top) / k, f.long / 2) : 0; return [over, f.long - over]; };
    if (laid) {
      m.lay(f, 0, high, holes.map(o => ({ ...o, h: o.h + ARCH })), span, [top]);
      for (const o of holes) { m.sheet(f, o.v + o.h, o.v + o.h + ARCH, -BRICK.back, PART.mortar, [], () => [o.u, o.u + o.w]); m.soldiers(f, o.u, o.u + o.w, o.v + o.h); }
    } else m.sheet(f, 0, high, 0, PART.wall, holes, span, [top]);
    holes.forEach((o, i) => fill(m, f, o, mine[i]!.door));
  });
  const y = h.deepM / 2 + EAVES_M, z0 = eavesM(h) - EAVES_M * k, l = Math.hypot(y, y * k), x = h.longM / 2 + VERGE_M;
  for (const s of [-1, 1] as const) {
    const f = face([s * x, s * y, z0], [-s, 0, 0], [0, -s * y / l, y * k / l], 2 * x), p = (u: number, v: number, d: number) => facePoint(f, u, v, d), rim = 0.012;
    if (laid) { m.sheet(f, 0, l, 0.004, PART.wood); m.tiles(f, l); } else m.sheet(f, 0, l, 0.03, PART.tile);
    m.quad(p(0, l, -0.03), p(2 * x, l, -0.03), p(2 * x, 0, -0.03), p(0, 0, -0.03), PART.wood); m.quad(p(0, 0, -0.03), p(2 * x, 0, -0.03), p(2 * x, 0, rim), p(0, 0, rim), PART.wood);
    m.quad(p(0, l, -0.03), p(0, 0, -0.03), p(0, 0, rim), p(0, l, rim), PART.wood); m.quad(p(2 * x, 0, -0.03), p(2 * x, l, -0.03), p(2 * x, l, rim), p(2 * x, 0, rim), PART.wood);
  }
  const ridge = ridgeM(h), low = ridge - 10 * COURSE, high = ridge + STACK_M, c = h.chimneyM;
  if (laid) m.ridge([-x, 0, ridge - 0.02], [x, 0, ridge - 0.02], 0.1);
  for (const f of round(c, 0, STACK_X_M, STACK_Y_M, low)) if (laid) m.lay(f, 0, high - low); else m.sheet(f, 0, high - low, 0, PART.wall);
  m.quad([c - STACK_X_M, -STACK_Y_M, high], [c + STACK_X_M, -STACK_Y_M, high], [c + STACK_X_M, STACK_Y_M, high], [c - STACK_X_M, STACK_Y_M, high], PART.mortar);
  return m.made();
}

// source: OURS, a wall too far off to show its openings has the mean of its bricks, joints, frames and panes
function fronted(h: House): MaterialRow {
  const { wood, glass } = openShares(h), wall = 1 - wood - glass;
  return { ...h.brick, sub: [h.brick.sub[0], h.mortar.sub[0], h.wood.sub[0], h.glass.sub[0]], share: [wall * (1 - JOINTS), wall * JOINTS, wood, glass] };
}

export const laidBuilding = worldKind({
  id: 'laid-building',
  under: ['body', 'system', 'galaxy'],
  reachM: ({ data: h }) => Math.hypot(h.longM / 2 + VERGE_M + 0.1, h.deepM / 2 + EAVES_M + 0.15, ridgeM(h) + STACK_M + 0.2),
  ...meshLevels<House, House>({
    version: 'laid-1', of: h => h, start: [{ corners: [90] }],
    featureM: (_, level) => [FOOT_M, BRICK.joint, BRICK.back][level]!,
    meshes: [{ names: ['faces', 'laid'], estimateMs: 250, make: (h, l) => build(h, l === 2), rows: { stride: 6, keep: [4] } }],
  }),
  row: { fixed: { size: 'vec3f', ridge: 'f32', foot: 'f32', eaves: 'f32', stack: 'vec4f', wall: 'material', front: 'material', tail: 'vec2f', brick: 'material', mortar: 'material', tile: 'material', wood: 'material', glass: 'material' } },
  fixed: (h: House) => ({
    tail: [TILE.thick, TILE.gauge] as const, front: fronted(h),
    size: [h.longM / 2, h.deepM / 2, eavesM(h)] as const, ridge: ridgeM(h), foot: FOOT_M, eaves: EAVES_M, stack: [h.chimneyM, STACK_X_M, STACK_Y_M, ridgeM(h) + STACK_M] as const, brick: h.brick, mortar: h.mortar, tile: h.tile, wood: h.wood, glass: h.glass,
    wall: { ...h.brick, sub: [h.brick.sub[0], h.mortar.sub[0], NONE, NONE] as const, share: [1 - JOINTS, JOINTS, 0, 0] as const },
  }),
  solid: { estimateMs: 5, stuff: (h: House) => h.brick, faces: (h: House) => facesOf(build(h, false), 6) },
});

const of = (id: string, rough: number): MaterialRow => materialRow({ sub: [substance(id), NONE, NONE, NONE], rough });
export const cottage = (seed: number): House => ({
  seed, longM: 7.2, deepM: 5.4, eavesCourses: 34, pitchDeg: 45, chimneyM: 2.6,
  openings: [{ wall: 0, u: 3.15, widthM: 0.9, fromCourse: 0, courses: 27, door: true }, { wall: 0, u: 1, widthM: 1.1, fromCourse: 11, courses: 16, door: false }, { wall: 0, u: 5.1, widthM: 1.1, fromCourse: 11, courses: 16, door: false },
    { wall: 1, u: 2.2, widthM: 1, fromCourse: 11, courses: 16, door: false }, { wall: 1, u: 2.3, widthM: 0.8, fromCourse: 38, courses: 13, door: false }, { wall: 2, u: 3, widthM: 1.1, fromCourse: 11, courses: 16, door: false }],
  brick: of('fired clay', 0.45), mortar: of('lime mortar', 0.5), tile: of('fired clay', 0.4), wood: of('weathered wood', 0.4), glass: of('window glass', 0.02),
});

/** One house laid of bricks under a tiled roof: from boxes far off to every brick and tile near by. It stands where it is put; settlements will put it. */
import { facesOf } from '../../engine/solid/bodies';
import { kind, type Made } from '../../engine/kind';
import { NONE, materialRow, type MaterialRow, type V3 } from '../../engine/matter/types';
import { substance } from '../../engine/matter/substances';
import { BRICK, COURSE, Mason, PART, at, face, type Face, type Hole } from './mason';
import wgsl from './house.wgsl?raw';

/** `wall`: which of the four faces (0 front, 1 right, 2 back, 3 left); `u` from its left corner, m. Heights go by whole courses. */
export interface Opening { wall: 0 | 1 | 2 | 3; u: number; widthM: number; fromCourse: number; courses: number; door: boolean }
export interface House {
  seed: number;
  /** Along the ridge, across it, up to the eaves. */
  longM: number; deepM: number; eavesCourses: number;
  pitchDeg: number;
  openings: readonly Opening[];
  /** Middle of the chimney along the ridge from the house's middle, m. */
  chimneyM: number;
  brick: MaterialRow; mortar: MaterialRow; tile: MaterialRow; wood: MaterialRow; glass: MaterialRow;
}
/** How far the walls go into the ground, the roof past the walls, the chimney over the ridge, its two half breadths, and the depth of an opening, m. */
const FOOT = 6 * COURSE, EAVES = 0.25, VERGE = 0.08, STACK = 12 * COURSE, STACK_X = 0.45, STACK_Y = 0.3, REVEAL = 0.1;
/** Bricks on end over an opening take this many courses. */
const ARCH = 3 * COURSE;
const eavesM = (h: House) => h.eavesCourses * COURSE, slope = (h: House) => Math.tan(h.pitchDeg * Math.PI / 180), ridgeM = (h: House) => eavesM(h) + h.deepM / 2 * slope(h);
/** Share of a wall's face that is mortar. */
const JOINTS = 1 - BRICK.high * (BRICK.long + BRICK.short) / (COURSE * (BRICK.long + BRICK.short + 2 * BRICK.joint));
const UP: V3 = [0, 0, 1];
/** The four upright faces round a rectangle, seen from outside. */
const round = (x: number, y: number, hx: number, hy: number, z: number): Face[] =>
  [face([x - hx, y - hy, z], [1, 0, 0], UP, 2 * hx), face([x + hx, y - hy, z], [0, 1, 0], UP, 2 * hy), face([x + hx, y + hy, z], [-1, 0, 0], UP, 2 * hx), face([x - hx, y + hy, z], [0, -1, 0], UP, 2 * hy)];

/** What fills an opening, set back in the wall. */
function fill(m: Mason, f: Face, o: Hole, door: boolean): void {
  const [a, b, c, d] = [o.u, o.u + o.w, o.v, o.v + o.h], p = (u: number, v: number, q: number) => at(f, u, v, q);
  m.quad(p(a, c, 0), p(a, c, -REVEAL), p(a, d, -REVEAL), p(a, d, 0), PART.wall); m.quad(p(b, c, -REVEAL), p(b, c, 0), p(b, d, 0), p(b, d, -REVEAL), PART.wall);
  m.quad(p(a, d, -REVEAL), p(b, d, -REVEAL), p(b, d, 0), p(a, d, 0), PART.wall); m.quad(p(a, c, 0), p(b, c, 0), p(b, c, -REVEAL), p(a, c, -REVEAL), door ? PART.wall : PART.wood);
  // A bar of wood standing out to depth q, 3 cm thick.
  const bar = (u0: number, u1: number, v0: number, v1: number, q: number) => {
    const own = m.u(), k = q - 0.03;
    m.quad(p(u0, v0, q), p(u1, v0, q), p(u1, v1, q), p(u0, v1, q), PART.wood, own); m.quad(p(u0, v0, k), p(u0, v0, q), p(u0, v1, q), p(u0, v1, k), PART.wood, own); m.quad(p(u1, v0, q), p(u1, v0, k), p(u1, v1, k), p(u1, v1, q), PART.wood, own);
    m.quad(p(u0, v1, q), p(u1, v1, q), p(u1, v1, k), p(u0, v1, k), PART.wood, own); m.quad(p(u0, v0, k), p(u1, v0, k), p(u1, v0, q), p(u0, v0, q), PART.wood, own);
  };
  if (door) {
    const n = Math.max(3, Math.round(o.w / 0.16)), w = o.w / n;
    m.quad(p(a, c, -REVEAL + 0.02), p(b, c, -REVEAL + 0.02), p(b, d, -REVEAL + 0.02), p(a, d, -REVEAL + 0.02), PART.wood);
    for (let i = 0; i < n; i++) bar(a + i * w + 0.002, a + (i + 1) * w - 0.002, c, d, -REVEAL + 0.03 + 0.002 * m.u());
    return;
  }
  m.quad(p(a, c, -REVEAL), p(b, c, -REVEAL), p(b, d, -REVEAL), p(a, d, -REVEAL), PART.glass);
  const t = 0.05, s = 0.022, across = Math.max(2, Math.round(o.w / 0.4)), up = Math.max(2, Math.round(o.h / 0.4)), q = -REVEAL + 0.035;
  bar(a, a + t, c, d, q); bar(b - t, b, c, d, q); bar(a + t, b - t, c, c + t, q); bar(a + t, b - t, d - t, d, q);
  for (let i = 1; i < across; i++) { const u = a + o.w * i / across; bar(u - s / 2, u + s / 2, c + t, d - t, q - 0.008); }
  for (let i = 1; i < up; i++) { const v = c + o.h * i / up; bar(a + t, b - t, v - s / 2, v + s / 2, q - 0.012); }
}

/** `laid`: every brick and tile; else plain faces with their openings. */
export function build(h: House, laid: boolean): Made {
  const m = new Mason(h.seed), top = FOOT + eavesM(h), k = slope(h);
  round(0, 0, h.longM / 2, h.deepM / 2, -FOOT).forEach((f, wall) => {
    const gable = wall % 2 === 1, high = gable ? FOOT + ridgeM(h) : top, mine = h.openings.filter(o => o.wall === wall), holes = mine.map(o => ({ u: o.u, v: FOOT + o.fromCourse * COURSE, w: o.widthM, h: o.courses * COURSE }));
    const span = (v: number): [number, number] => { const over = gable ? Math.min(Math.max(0, v - top) / k, f.long / 2) : 0; return [over, f.long - over]; };
    if (laid) {
      m.lay(f, 0, high, holes.map(o => ({ ...o, h: o.h + ARCH })), span, [top]);
      for (const o of holes) { m.sheet(f, o.v + o.h, o.v + o.h + ARCH, -BRICK.back, PART.mortar, [], () => [o.u, o.u + o.w]); m.soldiers(f, o.u, o.u + o.w, o.v + o.h); }
    } else m.sheet(f, 0, high, 0, PART.wall, holes, span, [top]);
    holes.forEach((o, i) => fill(m, f, o, mine[i]!.door));
  });
  // Two slopes from the eaves to the ridge, the boards under them, and the ridge.
  const y = h.deepM / 2 + EAVES, z0 = eavesM(h) - EAVES * k, l = Math.hypot(y, y * k), x = h.longM / 2 + VERGE;
  for (const s of [-1, 1] as const) {
    const f = face([s * x, s * y, z0], [-s, 0, 0], [0, -s * y / l, y * k / l], 2 * x), p = (u: number, v: number, d: number) => at(f, u, v, d), rim = 0.012;
    if (laid) { m.sheet(f, 0, l, 0.004, PART.wood); m.tiles(f, l); } else m.sheet(f, 0, l, 0.03, PART.tile);
    m.quad(p(0, l, -0.03), p(2 * x, l, -0.03), p(2 * x, 0, -0.03), p(0, 0, -0.03), PART.wood); m.quad(p(0, 0, -0.03), p(2 * x, 0, -0.03), p(2 * x, 0, rim), p(0, 0, rim), PART.wood);
    m.quad(p(0, l, -0.03), p(0, 0, -0.03), p(0, 0, rim), p(0, l, rim), PART.wood); m.quad(p(2 * x, 0, -0.03), p(2 * x, l, -0.03), p(2 * x, l, rim), p(2 * x, 0, rim), PART.wood);
  }
  const ridge = ridgeM(h), low = ridge - 10 * COURSE, high = ridge + STACK, c = h.chimneyM;
  if (laid) m.ridge([-x, 0, ridge - 0.02], [x, 0, ridge - 0.02], 0.1);
  for (const f of round(c, 0, STACK_X, STACK_Y, low)) if (laid) m.lay(f, 0, high - low); else m.sheet(f, 0, high - low, 0, PART.wall);
  m.quad([c - STACK_X, -STACK_Y, high], [c + STACK_X, -STACK_Y, high], [c + STACK_X, STACK_Y, high], [c - STACK_X, STACK_Y, high], PART.mortar);
  return m.made();
}

export const laidBuilding = kind({
  id: 'laid-building',
  under: ['body', 'system', 'galaxy'],
  reachM: ({ data: h }) => Math.hypot(h.longM / 2 + VERGE + 0.1, h.deepM / 2 + EAVES + 0.15, ridgeM(h) + STACK + 0.2),
  levels: [
    // Boxes: no openings, a thin roof.
    { error: () => ({ lengthM: 0.5, light: 0.01 }), corners: 90, bytes: () => 0 },
    // Plain faces: joints and tiles are missing, their mean is there.
    { error: () => ({ lengthM: 0.012, light: 0.01 }), needs: { job: 'faces' }, bytes: () => 60e3 },
    { error: () => ({ lengthM: 0.002, light: 0.01 }), needs: { job: 'laid' }, bytes: () => 4e6 },
  ],
  row: { fixed: { size: 'vec3f', ridge: 'f32', foot: 'f32', eaves: 'f32', stack: 'vec4f', wall: 'material', brick: 'material', mortar: 'material', tile: 'material', wood: 'material', glass: 'material' } },
  fixed: (h: House) => ({
    size: [h.longM / 2, h.deepM / 2, eavesM(h)] as const, ridge: ridgeM(h), foot: FOOT, eaves: EAVES, stack: [h.chimneyM, STACK_X, STACK_Y, ridgeM(h) + STACK] as const, brick: h.brick, mortar: h.mortar, tile: h.tile, wood: h.wood, glass: h.glass,
    // Brick and joints as one, for faces too far off to tell them apart.
    wall: { ...h.brick, sub: [h.brick.sub[0], h.mortar.sub[0], NONE, NONE] as const, share: [1 - JOINTS, JOINTS, 0, 0] as const },
  }),
  solid: { estimateMs: 5, faces: (h: House) => facesOf(build(h, false), 6) },
  jobs: { faces: { estimateMs: 5, run: (h: House) => build(h, false) }, laid: { estimateMs: 250, run: (h: House) => build(h, true) } },
  gpu: { gloss: true, wgsl },
});

const of = (id: string, rough: number): MaterialRow => materialRow({ sub: [substance(id), NONE, NONE, NONE], rough });
/** A small brick house with a door and five windows. */
export const cottage = (seed: number): House => ({
  seed, longM: 7.2, deepM: 5.4, eavesCourses: 34, pitchDeg: 45, chimneyM: 2.6,
  openings: [{ wall: 0, u: 3.15, widthM: 0.9, fromCourse: 0, courses: 27, door: true }, { wall: 0, u: 1, widthM: 1.1, fromCourse: 11, courses: 16, door: false }, { wall: 0, u: 5.1, widthM: 1.1, fromCourse: 11, courses: 16, door: false },
    { wall: 1, u: 2.2, widthM: 1, fromCourse: 11, courses: 16, door: false }, { wall: 1, u: 2.3, widthM: 0.8, fromCourse: 38, courses: 13, door: false }, { wall: 2, u: 3, widthM: 1.1, fromCourse: 11, courses: 16, door: false }],
  brick: of('fired clay', 0.45), mortar: of('lime mortar', 0.5), tile: of('fired clay', 0.4), wood: of('weathered wood', 0.4), glass: of('window glass', 0.02),
});

/** The old alien places as a maker of laid scenes (src/craft/laid): their things as they are, and the solids that stand on their land, cut finer the nearer one is. */
import type { LaidCopy, LaidMaker, LaidMesh, LaidScene, V3 } from '../craft/laid/scene';
import { type Copy, type Laid, cutShape, shapesOf } from '../craft/laid/kind';
import { net } from './old/alien-lands/net.ts';
import type { Affine, Mesh, Scene } from './old/living-ground/kit.ts';
import { type Shape as Solid, butte, tower } from './old/wild-worlds/solids.ts';
import { type AlienView, alienScene } from './places';

export const laidMesh = (M: Mesh): LaidMesh => ({ corners: M.nv, triangles: M.nt, p: M.p.a, n: M.q.a, t: M.t.a, c: M.c.a, f: M.f.a, m: M.m });
const times = (a: Affine, b: Affine): Affine => { const o: number[] = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o.push(a[4 * r]! * b[c]! + a[4 * r + 1]! * b[4 + c]! + a[4 * r + 2]! * b[8 + c]! + (c === 3 ? a[4 * r + 3]! : 0)); return o; };
const laid = new WeakMap<Scene, LaidScene>();
/** A Scene of kit.ts in the neutral form. */
export function laidScene(s: Scene): LaidScene {
  let l = laid.get(s);
  if (!l) {
    const copies: LaidCopy[] = [], same = new Map<string, number>();
    // The old makers make the same stone anew each time they put it.
    const first = s.mesh.map((M, i) => { let a = M.nv, b = M.nt; for (let k = 0; k < 3 * M.nv; k += 1 + (M.nv >> 7)) { a = Math.fround(a * 0.61803 + M.p.a[k]!); b = Math.fround(b * 0.7549 + M.c.a[k]!); } const key = `${M.nv},${M.nt},${a},${b},${M.m[0]}`, had = same.get(key); if (had === undefined) same.set(key, i); return had ?? i; });
    s.copies((obj, m, tint) => { for (const p of s.obj[obj]!) if (p.mesh !== undefined) { const t = p.tint ?? [1, 1, 1]; copies.push({ mesh: first[p.mesh]!, m: times(m, p.m), tint: [tint[0] * t[0], tint[1] * t[1], tint[2] * t[2]] }); } });
    laid.set(s, l = { meshes: s.mesh.map(laidMesh), materials: s.mat, copies });
  }
  return l;
}

/** The solids that stand on the lands, by the names their maker gave them (wild-worlds/places.ts, `raise`). */
const SOLIDS = { tower: (k: number) => tower(k * 31 + 5, 1.6 + (k % 3) * 0.8), butte: (k: number) => butte(k * 17 + 3, 0.55 + 0.2 * (k % 3)) } as const;
type SolidName = keyof typeof SOLIDS;
interface Cut { solid: SolidName; k: number; lo: V3; side: number }
const solids = new Map<string, Solid>(), solid = (n: SolidName, k: number): Solid => { const key = n + k; let s = solids.get(key); if (!s) solids.set(key, s = SOLIDS[n](k)); return s; };
/** Boxes a solid is cut into, across it, and cells along the side of a box at each level. */
const BOXES = 4, FINE = [8, 24, 64, 150] as const;
/** Two cells over the box on its low sides, so that boxes of two levels leave no crack. */
function cut({ solid: name, k, lo, side }: Cut, n: number): Mesh { const S = solid(name, k), c = side / n; return net(S.f, { lo: lo.map(x => x - 2 * c) as [number, number, number], hi: lo.map(x => x + side + c) as [number, number, number], cell: c, steep: 1.5, rough: S.rough, mat: 0 }); }
const cuts = new Map<string, Cut[]>();
function boxes(name: SolidName, k: number): Cut[] {
  const S = solid(name, k), side = (S.hi[0] - S.lo[0]) / BOXES, key = name + k; let all = cuts.get(key);
  if (!all) { all = []; for (let z = S.lo[2]; z < S.hi[2]; z += side) for (let j = 0; j < BOXES; j++) for (let i = 0; i < BOXES; i++) { const c: Cut = { solid: name, k, lo: [S.lo[0] + i * side, S.lo[1] + j * side, z], side }; if (cut(c, 12).nt) all.push(c); } cuts.set(key, all); }
  return all;
}
function rocksOf(scene: Scene): Laid[] {
  const by = new Map<string, { name: SolidName; k: number; mat: number; copies: Copy[] }>();
  for (const r of scene.rocks) {
    const name = r.name.slice(0, -String(r.stand.k).length) as SolidName, s = r.stand, c = Math.cos(s.yaw) * s.R, e = Math.sin(s.yaw) * s.R;
    if (!(name in SOLIDS)) throw new Error(`No solid named ${name}`);
    (by.get(r.name) ?? by.set(r.name, { name, k: s.k, mat: r.mat, copies: [] }).get(r.name)!).copies.push({ m: [c, -e, 0, s.x, e, c, 0, s.y, 0, 0, s.R * s.tall, s.z], tint: [1, 1, 1] });
  }
  return [...by.values()].flatMap(({ name, k, mat, copies }) => boxes(name, k).map(b => { const h = 0.7 * b.side; return { shape: cutShape(b, FINE.map(n => b.side / n), b.lo.map(x => x + b.side / 2) as unknown as V3, [h, h, h], scene.mat[mat]!), copies }; }));
}
/** All that a place holds but its ground, water and trees. */
export function alienLaid(view: AlienView): Laid[] { const { scene } = alienScene(view); return [...shapesOf(view, laidScene(scene)), ...rocksOf(scene)]; }
export const alienMaker: LaidMaker<AlienView> = { version: 'alien-1', scene: view => laidScene(alienScene(view).scene), cut: (c, level) => laidMesh(cut(c as Cut, FINE[level]!)) };

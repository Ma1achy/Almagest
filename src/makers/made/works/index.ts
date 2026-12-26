/**
 * What the old makers of buildings, streets and towns raise in their pictures, as laid scenes; and the record of the land under each, with its paths, trees and plants, which
 * src/makers/flora/sites/all.ts makes as every other living place. A picture's name begins with the letter of its makers.
 */
import type { LaidCopy, LaidMaker, LaidMaterial, LaidMesh, LaidScene, V3 } from '../../craft/laid/scene';
import { laidMesh, times } from '../../craft/laid/kit';
import type { Scene } from '../old/living-ground/kit.ts';
import { buildings } from './buildings';
import type { Family } from './family';
import { skied } from '../../../engine/light/open';
import { streets } from './streets';
import { TOWN_REACH, towns } from './towns';

const FAMILIES: Readonly<Record<string, Family>> = { b: buildings, a: streets, t: towns };
export type WorkId = `${'b' | 'a' | 't'}-${string}`;
export const WORKS: readonly WorkId[] = Object.entries(FAMILIES).flatMap(([k, f]) => f.views.map(v => `${k}-${v}` as WorkId));
const NAMES: ReadonlySet<string> = new Set(WORKS);
/** By its whole name: the small animals' places (src/makers/fauna/small) begin with a letter of these makers too. */
export const isWork = (id: string): id is WorkId => NAMES.has(id);
/** How far its own land goes, m; undefined: as other living places. */
export const farOf = (id: string): number | undefined => isWork(id) && id.startsWith('t-') ? TOWN_REACH : undefined;
const at = (id: string): [Family, string] => { const f = FAMILIES[id[0]!], view = id.slice(2); if (!f?.views.includes(view)) throw new Error(`No picture '${id}'`); return [f, view]; };
/** The land and its plants alone. */
export const recordOf = (id: string): ReturnType<Family['record']> => { const [f, v] = at(id); return f.record(v); };
export const seaOf = (id: string): number | undefined => { const [f, v] = at(id); return f.sea?.(v); };
export interface WorksAsk { view: string }
export interface Work { record: ReturnType<Family['record']>; scene: Scene }
const made = new Map<string, Work>();
export function worksOf({ view }: WorksAsk): Work {
  let w = made.get(view);
  if (!w) {
    const [f, v] = at(view); w = { record: f.record(v), scene: f.things(v) };
    if (made.size > 1) made.delete(made.keys().next().value!);
    made.set(view, w);
  }
  return w;
}

/** Most triangles of one piece, and materials (src/makers/craft/laid/mesh.ts MOST_MATS). */
const MOST = 20000, MATS = 6;
/** The makers' kinds by the numbers of src/makers/craft/laid/built.wgsl. */
const KIND: Readonly<Record<number, number>> = { 5: 22, 6: 20, 7: 21, 3: 23 };
/** One mesh in pieces: six materials each at most, near together. Water goes, the world draws its own, but for that of `keeps`. */
export function pieces(M: LaidMesh, materials: readonly LaidMaterial[], keeps: ReadonlySet<number> = new Set()): LaidMesh[] {
  const by = new Map<number, number[]>();
  for (let i = 0; i < M.triangles; i++) if (materials[M.m[i]!]!.kind !== 3 || keeps.has(M.m[i]!)) (by.get(M.m[i]!) ?? by.set(M.m[i]!, []).get(M.m[i]!)!).push(i);
  const mats = [...by.keys()].sort((a, b) => by.get(b)!.length - by.get(a)!.length || a - b), out: LaidMesh[] = [];
  const cut = (all: number[]): void => {
    if (all.length > MOST) {
      const mid = (i: number, c: number) => M.p[3 * M.f[3 * i]! + c]!, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const i of all) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c]!, mid(i, c)); hi[c] = Math.max(hi[c]!, mid(i, c)); }
      const wide = hi.map((x, c) => x - lo[c]!), c = wide.indexOf(Math.max(...wide)), sorted = [...all].sort((a, b) => mid(a, c) - mid(b, c) || a - b);
      cut(sorted.slice(0, all.length >> 1)); cut(sorted.slice(all.length >> 1)); return;
    }
    const to = new Map<number, number>(), f: number[] = [], m: number[] = [], from: number[] = [], built: boolean[] = [];
    for (const i of all) {
      const mat = M.m[i]!, own = KIND[materials[mat]!.kind] === 20; m.push(mat);
      for (let c = 0; c < 3; c++) { const v = M.f[3 * i + c]!, key = 2 * v + (own ? 1 : 0); let w = to.get(key); if (w === undefined) { to.set(key, w = from.length); from.push(v); built.push(own); } f.push(w); }
    }
    const take = (a: ArrayLike<number>) => { const o = new Float32Array(3 * from.length); from.forEach((v, i) => { for (let c = 0; c < 3; c++) o[3 * i + c] = a[3 * v + c]!; }); return o; }, t = take(M.t);
    // How damp a wall is goes to 2, a corner keeps 1.
    built.forEach((own, i) => { if (own) t[3 * i + 2] = t[3 * i + 2]! / 2; });
    out.push({ corners: from.length, triangles: m.length, p: take(M.p), n: take(M.n), t, c: take(M.c), f, m });
  };
  for (let k = 0; k < mats.length; k += MATS) cut(mats.slice(k, k + MATS).flatMap(m => by.get(m)!));
  return out;
}
/** Baked bark belongs to the trees of the engine: on a tree among laid things it is one colour, its mean, as the kit itself has it for trees far off (living-ground/tree.ts `plain`). */
function barkOf(m: LaidMaterial, scene: Scene): LaidMaterial {
  const { w, h, d } = (scene as unknown as { tex: { w: number; h: number; d: ArrayLike<number> }[] }).tex[m.tex!]!, n = w * h, mean = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) mean[c]! += (d[4 * i + c]! / 255) ** 2 / n;
  return { kind: 4, refl: mean.map((v, c) => v * m.refl[c]!) as unknown as V3, rough: 0.9 };
}
const laid = new WeakMap<Scene, LaidScene>();
/** `eye`: of the picture; round it the corners are told how much of the sky they see (engine/light/open.ts). `weather`: how wet it is there, and how much snow lies. `flows`: names of materials of water at levels of their own. */
export function worksLaid(scene: Scene, eye?: V3, weather: { wet?: number; snow?: number } = {}, flows: readonly string[] = []): LaidScene {
  let l = laid.get(scene);
  if (!l) {
    const { mat: materials } = scene as unknown as { mat: LaidMaterial[] }, keeps = new Set(flows.flatMap(n => (scene as unknown as { mats: Map<string, number> }).mats.get(n) ?? [])), to: number[][] = [], all: LaidMesh[] = [], put: LaidCopy[] = [];
    scene.copies((obj: number, own: number[], tint: V3) => { for (const p of scene.obj[obj]! as { mesh?: number; m: number[]; tint?: V3 }[]) if (p.mesh !== undefined) {
      const t = p.tint ?? [1, 1, 1]; to[p.mesh] ??= pieces(laidMesh(scene.mesh[p.mesh]!), materials, keeps).map(q => all.push(q) - 1);
      for (const k of to[p.mesh]!) put.push({ mesh: k, m: times(own, p.m), tint: [tint[0] * t[0], tint[1] * t[1], tint[2] * t[2]] });
    } });
    l = { meshes: all, copies: put, materials: materials.map(m => m.kind === 1 ? barkOf(m, scene) : { ...m, kind: KIND[m.kind] ?? m.kind, ...m.kind === 6 && (weather.wet || weather.snow) && { emit: [weather.wet ?? 0, weather.snow ?? 0, 0] as V3 } }) };
    // A pane lets light in, a lamp is small, and leaves are thinner than they are wide apart; an awning in the sun, of which a sixth goes through, is about as bright from below as the sky.
    if (eye) { const { materials: ms } = l; skied(l, eye, k => { const m = ms[k]!; return m.kind === 21 || m.kind === 22 || m.kind === 0 ? 1 : m.kind >= 20 && m.tran ? Math.min(1, 5 * Math.max(...m.tran)) : 0; }); }
    laid.set(scene, l);
  }
  return l;
}
export const worksMaker: LaidMaker<WorksAsk> = { version: 'works-6', scene: ask => { const w = worksOf(ask); return worksLaid(w.scene, w.record.at, w.record.view as { wet?: number; snow?: number }, at(ask.view)[0].flows); } };

import { broken } from '../../../../core/result';
import type { LaidCopy, LaidMaker, LaidMaterial, LaidMesh, LaidScene, Vector3 } from '../../craft/laid/scene';
import { laidMesh, times } from '../../craft/laid/kit';
import type { Scene } from '../living-ground/kit.ts';
import { buildings } from './buildings';
import type { Family } from './family';
import { skied } from '../../../../core/physics/light/open';
import { streets } from './streets';
import { TOWN_REACH, towns } from './towns';

const FAMILIES: Readonly<Record<string, Family>> = { b: buildings, a: streets, t: towns };
export type WorkId = `${'b' | 'a' | 't'}-${string}`;
export const WORKS: readonly WorkId[] = Object.entries(FAMILIES).flatMap(([k, f]) => f.views.map(v => `${k}-${v}` as WorkId));
const NAMES: ReadonlySet<string> = new Set(WORKS);
export const isWork = (id: string): id is WorkId => NAMES.has(id);
export const farOf = (id: string): number | undefined => isWork(id) && id.startsWith('t-') ? TOWN_REACH : undefined;
const at = (id: string): [Family, string] => {
  const f = FAMILIES[id[0]!], view = id.slice(2);
  if (!f?.views.includes(view)) broken(`No picture '${id}'`);
  return [f, view];
};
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

// source: src/makers/built/craft/laid/mesh.ts MOST_MATS
const MAX_PIECE_TRIANGLES = 20000, MAX_PIECE_MATERIALS = 6;
const KIND: Readonly<Record<number, number>> = { 5: 22, 6: 20, 7: 21, 3: 23 };
export function pieces(M: LaidMesh, materials: readonly LaidMaterial[], keeps: ReadonlySet<number> = new Set()): LaidMesh[] {
  const by = new Map<number, number[]>();
  for (let i = 0; i < M.triangles; i++) {
    const mi = M.m[i]!;
    if (materials[mi]!.kind !== 3 || keeps.has(mi)) {
      (by.get(mi) ?? by.set(mi, []).get(mi)!).push(i);
    }
  }
  const mats = [...by.keys()].sort((a, b) => by.get(b)!.length - by.get(a)!.length || a - b), out: LaidMesh[] = [];
  const cut = (all: number[]): void => {
    if (all.length > MAX_PIECE_TRIANGLES) {
      const mid = (i: number, c: number) => M.p[3 * M.f[3 * i]! + c]!;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const i of all) for (let c = 0; c < 3; c++) {
        lo[c] = Math.min(lo[c]!, mid(i, c));
        hi[c] = Math.max(hi[c]!, mid(i, c));
      }
      const wide = hi.map((x, c) => x - lo[c]!), c = wide.indexOf(Math.max(...wide));
      const sorted = [...all].sort((a, b) => mid(a, c) - mid(b, c) || a - b);
      cut(sorted.slice(0, all.length >> 1)); cut(sorted.slice(all.length >> 1)); return;
    }
    const to = new Map<number, number>(), f: number[] = [], m: number[] = [], from: number[] = [], built: boolean[] = [];
    for (const i of all) {
      const mat = M.m[i]!, own = KIND[materials[mat]!.kind] === 20; m.push(mat);
      for (let c = 0; c < 3; c++) {
        const v = M.f[3 * i + c]!, key = 2 * v + (own ? 1 : 0);
        let w = to.get(key);
        if (w === undefined) { to.set(key, w = from.length); from.push(v); built.push(own); }
        f.push(w);
      }
    }
    const take = (a: ArrayLike<number>) => {
      const o = new Float32Array(3 * from.length);
      from.forEach((v, i) => { for (let c = 0; c < 3; c++) o[3 * i + c] = a[3 * v + c]!; });
      return o;
    };
    const t = take(M.t);
    built.forEach((own, i) => { if (own) t[3 * i + 2] = t[3 * i + 2]! / 2; });
    out.push({ corners: from.length, triangles: m.length, p: take(M.p), n: take(M.n), t, c: take(M.c), f, m });
  };
  for (let k = 0; k < mats.length; k += MAX_PIECE_MATERIALS) {
    cut(mats.slice(k, k + MAX_PIECE_MATERIALS).flatMap(m => by.get(m)!));
  }
  return out;
}
function barkOf(m: LaidMaterial, scene: Scene): LaidMaterial {
  const { w, h, d } = scene.tex[m.tex!]!, n = w * h, mean = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) mean[c]! += (d[4 * i + c]! / 255) ** 2 / n;
  return { kind: 4, refl: [mean[0]! * m.refl[0], mean[1]! * m.refl[1], mean[2]! * m.refl[2]], rough: 0.9 };
}
const laid = new WeakMap<Scene, LaidScene>();
export function worksLaid(scene: Scene, eye?: Vector3, weather: { wet?: number; snow?: number } = {}, flows: readonly string[] = []): LaidScene {
  let l = laid.get(scene);
  if (!l) {
    const materials: readonly LaidMaterial[] = scene.mat;
    const keeps = new Set(flows.flatMap(n => scene.materialIds.get(n) ?? []));
    const to: number[][] = [], all: LaidMesh[] = [], put: LaidCopy[] = [];
    scene.copies((obj, own, tint) => {
      for (const p of scene.obj[obj]!) if (p.mesh !== undefined) {
        const t = p.tint ?? [1, 1, 1];
        to[p.mesh] ??= pieces(laidMesh(scene.mesh[p.mesh]!), materials, keeps).map(q => all.push(q) - 1);
        for (const k of to[p.mesh]!) {
          put.push({ mesh: k, m: times(own, p.m), tint: [tint[0] * t[0], tint[1] * t[1], tint[2] * t[2]] });
        }
      }
    });
    l = {
      meshes: all, copies: put,
      materials: materials.map(m => m.kind === 1
        ? barkOf(m, scene)
        : {
          ...m, kind: KIND[m.kind] ?? m.kind,
          ...m.kind === 6 && (weather.wet || weather.snow) && { emit: [weather.wet ?? 0, weather.snow ?? 0, 0] as Vector3 },
        }),
    };
    if (eye) {
      const { materials: ms } = l;
      skied(l, eye, k => {
        const m = ms[k]!;
        return m.kind === 21 || m.kind === 22 || m.kind === 0 ? 1 : m.kind >= 20 && m.tran ? Math.min(1, 5 * Math.max(...m.tran)) : 0;
      });
    }
    laid.set(scene, l);
  }
  return l;
}
export const worksMaker: LaidMaker<WorksAsk> = {
  version: 'works-6',
  scene: ask => {
    const w = worksOf(ask);
    return worksLaid(w.scene, w.record.at, w.record.view as { wet?: number; snow?: number }, at(ask.view)[0].flows);
  },
};

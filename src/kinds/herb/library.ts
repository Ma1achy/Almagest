/** The meshes of one small plant at one thinning, in three forms, as words for flora.wgsl. A corner keeps: which of the plant's materials, its tone, how far it is tinted, how open to the sky. */
import type { Made } from '../../engine/kind';
import { bunches, type Put } from '../../makers/flora/pack';
import { Mesh, sat } from '../../makers/flora/kit';
import { FORMS, gone, made, plain } from '../../makers/flora/herbs/slots';
import { PLANT, type PlantId } from './plants';

/** Each corner belongs to one material: those that two share are doubled. */
function split(M: Mesh, slot: (mat: number) => number): { mesh: Mesh; slots: number[] } {
  const out = new Mesh(), slots: number[] = [], seen = new Map<number, number>();
  for (let i = 0; i < M.nt; i++) {
    const s = slot(M.m[i]!), c = [0, 1, 2].map(k => {
      const v = M.f.a[3 * i + k]!, key = v * 4 + s; let w = seen.get(key);
      if (w === undefined) { const at = (a: Float32Array) => [a[3 * v]!, a[3 * v + 1]!, a[3 * v + 2]!] as [number, number, number]; w = out.vert(at(M.p.a), at(M.q.a), M.t.a[3 * v]!, M.t.a[3 * v + 1]!, at(M.c.a), M.t.a[3 * v + 2]!); slots.push(s); seen.set(key, w); }
      return w;
    }) as [number, number, number];
    out.tri(...c, s);
  }
  return { mesh: out, slots };
}
export function library(id: PlantId, far: number): Made {
  const own = PLANT[id].slots, forms = Array.from({ length: FORMS }, (_, form) => {
    const { mesh, paints } = made(id, form, far), q = split(mesh, m => Math.max(0, own.findIndex(s => s.name === plain(paints.names[m]!)))), c = q.mesh.c.a;
    return { mesh: q.mesh, four: (i: number) => { const t = [c[3 * i]!, c[3 * i + 1]!, c[3 * i + 2]!]; return [q.slots[i]! / 255, sat((t[0]! + t[1]! + t[2]!) / 6), gone(t, own[q.slots[i]!]!.tint), sat(q.mesh.t.a[3 * i + 2]!)] as const; } };
  });
  return bunches(forms, forms.map((_, k): Put => ({ at: [0, 0, 0], along: [0, 0, 1], up: [1, 0, 0], size: 1, tone: 0.5, lit: 1, variant: k })), 1);
}

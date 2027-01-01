import type { Made } from '../../../makers/shared/records/things';
import { bunches, type Put } from '../../../makers/life/flora/pack';
import { Mesh, sat } from '../../../makers/life/flora/kit';
import { FORMS, gone, made, plain, simplified } from '../../../makers/life/flora/herbs/slots';
import { PLANT, type PlantId } from '../../../makers/life/flora/herbs/records';

export const SLOTS = 4, VEINS_AT = 7;
export function split(M: Mesh, slot: (mat: number) => number): { mesh: Mesh; slots: number[] } {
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
// source: makers/life/flora/pack.ts bunches, a plant draws one of its forms, and the index of a mesh is as long as the longest of them
export const trianglesOf = ({ index }: Made): number => index.length / 3;
type Grown = ReturnType<typeof made>;
export const library = (id: PlantId, offM: number): Made => packed(id, form => simplified(id, form, offM));
export const drawnAs = (id: PlantId, { mesh, paints }: Grown) => {
  const own = PLANT[id].slots, q = split(mesh, m => Math.max(0, own.findIndex(s => s.name === plain(paints.names[m]!)))), c = q.mesh.c.a;
  return { mesh: q.mesh, four: (i: number) => { const t = [c[3 * i]!, c[3 * i + 1]!, c[3 * i + 2]!]; return [q.slots[i]! / 255, sat((t[0]! + t[1]! + t[2]!) / 6), gone(t, own[q.slots[i]!]!.tint), sat(q.mesh.t.a[3 * i + 2]!)] as const; } };
};
export function veinsOf(id: PlantId, paints: Grown['paints']): number {
  const own = PLANT[id].slots;
  let word = 0;
  paints.paints.forEach((p, i) => { const s = own.findIndex(o => o.name === plain(paints.names[i]!)); if (s >= 0 && s < SLOTS) word |= (p.vein ?? 0) << 8 * s | Math.min(p.nv ?? 8, 31) << 8 * s + 3; });
  return word >>> 0;
}
function packed(id: PlantId, grownAs: (form: number) => Grown): Made {
  let veins = 0;
  const forms = Array.from({ length: FORMS }, (_, form) => {
    const grown = grownAs(form);
    veins |= veinsOf(id, grown.paints);
    return drawnAs(id, grown);
  });
  const shape = bunches(forms, forms.map((_, k): Put => ({ at: [0, 0, 0], along: [0, 0, 1], up: [1, 0, 0], size: 1, tone: 0.5, lit: 1, variant: k })), 1);
  shape.words[VEINS_AT] = veins >>> 0;
  return shape;
}

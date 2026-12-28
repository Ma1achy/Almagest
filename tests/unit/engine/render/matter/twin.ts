import { run } from './probe';
import { matterAt } from '../../../../../src/engine/render/matter/compose';
import { FAMILIES } from '../../../../../src/engine/simulate/matter/families/index';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { readMaterial } from './read';
import { packMaterial } from '../../../../../src/engine/render/matter/row';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { NONE, materialRow, type Cause, type Matter, type MaterialRow, type Vector3 } from '../../../../../src/core/physics/matter/types';

export const flat = (m: Matter) => [...m.sub, ...m.share, ...m.n, m.rough, m.kelvin, m.shade, m.open, m.wet, m.film, m.filmUm, m.thickM, m.below];
export const LOOK = `for (var k = 0u; k < 4u; k++) { out[o + k] = select(f32(m.sub[k]), -1.0, m.sub[k] == NO_ROW); out[o + 4u + k] = m.share[k]; }
  out[o + 8u] = m.n.x; out[o + 9u] = m.n.y; out[o + 10u] = m.n.z; out[o + 11u] = m.rough; out[o + 12u] = m.kelvin; out[o + 13u] = m.shade; out[o + 14u] = m.open; out[o + 15u] = m.wet;
  out[o + 16u] = select(f32(m.film), -1.0, m.film == NO_ROW); out[o + 17u] = m.film_um; out[o + 18u] = m.thick_m; out[o + 19u] = select(f32(m.below), -1.0, m.below == NO_ROW);`;
export function points(n: number, seed: number) {
  let state = seed * 7919 + 7;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647,
    between = (a: number, b: number) => a + (b - a) * random(),
    all = Object.values(KINDS),
    table = new MatterTable(),
    given = new Float32Array(12 * n);
  for (let i = 0; i < n; i++) {
    const r: MaterialRow = i % 20 ? all[i % all.length]!(1 + Math.floor(random() * 2 ** 31)) : materialRow({ seed: i, rough: random() }),
      z = between(-1, 1),
      a = between(0, 6.283),
      q = Math.sqrt(1 - z * z);
    given.set(
      [
        between(-3, 3),
        between(-3, 3),
        between(-3, 3),
        table.add({ ...r, own: r.own.map(x => x * between(.8, 1.2)) }),
        q * Math.cos(a),
        q * Math.sin(a),
        z,
        10 ** between(-4, 0),
        random(),
        random(),
        between(-1, 1),
        random() < .2 ? 0 : random()
      ],
      12 * i
    );
  }
  return { table, given };
}
export const LOOKS = 20;
export const SHADER = `let g = given[3u * i]; let h = given[3u * i + 1u]; let q = given[3u * i + 2u]; let m = mat_at(u32(g.w), g.xyz, h.xyz, h.w, Cause(q.x, q.y, q.z, q.w)); ${LOOK}`;
export function apart(table: MatterTable, given: Float32Array, out: Float32Array): { far: number; family: string }[] {
  return Array.from({ length: given.length / 12 }, (_, i) => {
    const g = given.subarray(12 * i, 12 * i + 12), r = readMaterial(packMaterial(table.materials[g[3]!]!)), c: Cause = { edge: g[8]!, own: g[9]!, up: g[10]!, age: g[11]! };
    const far = flat(matterAt(r, [g[0]!, g[1]!, g[2]!], [g[4]!, g[5]!, g[6]!] as Vector3, g[7]!, c)).map((x, k) => {
      const w = x === NONE ? -1 : x, d = Math.abs(out[LOOKS * i + k]! - w) / Math.max(1, Math.abs(w));
      return d >= 0 ? d : Infinity;
    });
    return { far: Math.max(...far), family: FAMILIES[r.family]!.id };
  });
}
export function twins(part: number) {
  const { table, given } = points(1024, part);
  return apart(table, given, run(table.words({ channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]], z: 0 }), given, 1024, LOOKS, SHADER)).sort((a, b) => a.far - b.far);
}

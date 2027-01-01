import { run } from './probe';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { FAMILIES } from '../../../../../src/engine/simulate/matter/families/index';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { runNative } from '../../../helpers/native';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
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
export const LOOKS = 22;
export const SHADER = `let g = given[3u * i]; let h = given[3u * i + 1u]; let q = given[3u * i + 2u]; let m = mat_at(u32(g.w), g.xyz, h.xyz, h.w, Cause(q.x, q.y, q.z, q.w)); ${LOOK} out[o + 20u] = m.lamp.x; out[o + 21u] = m.lamp.y;`;
function native(words: Uint32Array, given: Float32Array) {
  const code = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let o = i * ${LOOKS}u;
  ${SHADER}
}`;
  const count = given.length / 12;
  return runNative(code, [words, given, new Float32Array(count * LOOKS)], count);
}

export type Sample = [MaterialRow, Vector3, Vector3, number, Cause];

export function samples(points: Sample[]): Matter[] {
  const table = new MatterTable();
  const given = new Float32Array(points.length * 12);
  points.forEach(([r, p, n, fp, c], i) => {
    given.set([...p, table.add(r), ...n, fp, c.edge, c.own, c.up, c.age], 12 * i);
  });
  const data = native(table.words(EYE), given);
  return points.map((_, i) => {
    const value = (k: number) => data[LOOKS * i + k]!;
    const index = (k: number) => value(k) === -1 ? NONE : value(k);
    return {
      sub: [index(0), index(1), index(2), index(3)], share: [value(4), value(5), value(6), value(7)],
      n: [value(8), value(9), value(10)], rough: value(11), kelvin: value(12), shade: value(13),
      open: value(14), wet: value(15), film: index(16), filmUm: value(17), thickM: value(18),
      below: index(19), lamp: [value(20), value(21)],
    };
  });
}

export function twins(part: number) {
  const { table, given } = points(1024, part);
  const words = table.words(EYE);
  const out = run(words, given, 1024, LOOKS, SHADER);
  const reference = native(words, given);
  return Array.from({ length: 1024 }, (_, i) => {
    const row = table.materials[given[i * 12 + 3]!]!;
    let far = 0;
    for (let k = i * LOOKS; k < (i + 1) * LOOKS; k++) {
      const d = Math.abs(out[k]! - reference[k]!) / Math.max(1, Math.abs(reference[k]!));
      far = Math.max(far, Number.isFinite(d) ? d : Infinity);
    }
    return { far, family: FAMILIES[row.family]!.id };
  }).sort((a, b) => a.far - b.far);
}

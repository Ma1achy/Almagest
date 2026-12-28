import { isDeepStrictEqual } from 'node:util';
import { NONE, type Matter } from '../../../../../src/core/physics/matter/types';
import source from '../../../../../src/engine/render/matter/base.wgsl?raw';
import { runReference } from '../../../makers/built/made/rust/native';

const index = (row: number) => row === NONE ? -1 : row;
const words = (m: Matter) => [...m.sub.map(index), ...m.share, ...m.n, m.rough, m.kelvin, m.shade, m.open, m.wet,
  index(m.film), m.filmUm, m.thickM, index(m.below), ...m.lamp];
const shader = `${source.slice(0, source.indexOf('var<private> heard_as'))}
${source.slice(source.indexOf('fn matter_over'), source.indexOf('struct TissueLight'))}
@group(0) @binding(0) var<storage, read> data: array<f32>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
fn row_at(i: u32) -> u32 { return select(u32(data[i]), NO_ROW, data[i] < 0.0); }
fn read_matter(i: u32) -> Matter {
  var m: Matter;
  for (var j = 0u; j < 4u; j++) {
    m.sub[j] = row_at(i + j);
    m.share[j] = data[i + 4u + j];
  }
  m.n = vec3f(data[i + 8u], data[i + 9u], data[i + 10u]);
  m.rough = data[i + 11u]; m.kelvin = data[i + 12u]; m.shade = data[i + 13u];
  m.open = data[i + 14u]; m.wet = data[i + 15u]; m.film = row_at(i + 16u);
  m.film_um = data[i + 17u]; m.thick_m = data[i + 18u]; m.below = row_at(i + 19u);
  m.lamp = vec2f(data[i + 20u], data[i + 21u]);
  return m;
}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = 45u * id.x;
  let m = matter_over(read_matter(i), read_matter(i + 22u), data[i + 44u]);
  let o = 22u * id.x;
  for (var j = 0u; j < 4u; j++) {
    result[o + j] = f32(m.sub[j]);
    result[o + 4u + j] = m.share[j];
  }
  for (var j = 0u; j < 3u; j++) { result[o + 8u + j] = m.n[j]; }
  result[o + 11u] = m.rough; result[o + 12u] = m.kelvin; result[o + 13u] = m.shade;
  result[o + 14u] = m.open; result[o + 15u] = m.wet; result[o + 16u] = f32(m.film);
  result[o + 17u] = m.film_um; result[o + 18u] = m.thick_m; result[o + 19u] = f32(m.below);
  result[o + 20u] = m.lamp.x; result[o + 21u] = m.lamp.y;
}`;

export function mixMatter(pairs: readonly (readonly [Matter, Matter, number])[]) {
  const data = Float64Array.from(pairs.flatMap(([a, b, w]) => [...words(a), ...words(b), w]));
  const out = runReference(shader, [data, new Float64Array(22 * pairs.length)], pairs.length);
  return pairs.map(([a, b], i) => {
    const v = out.subarray(22 * i, 22 * (i + 1));
    const m: Matter = {
      sub: [v[0]!, v[1]!, v[2]!, v[3]!], share: [v[4]!, v[5]!, v[6]!, v[7]!],
      n: [v[8]!, v[9]!, v[10]!], rough: v[11]!, kelvin: v[12]!, shade: v[13]!,
      open: v[14]!, wet: v[15]!, film: v[16]!, filmUm: v[17]!, thickM: v[18]!,
      below: v[19]!, lamp: [v[20]!, v[21]!],
    };
    return [a, b].find(input => isDeepStrictEqual(input, m)) ?? m;
  });
}

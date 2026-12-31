import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { SUBSTANCES } from '../../../../../src/core/physics/matter/substances/index';
import { NONE, type Matter, type Substance, type Vector3 } from '../../../../../src/core/physics/matter/types';
import type { Skin } from '../../../../../src/engine/render/matter/light';
import base from '../../../../../src/engine/render/matter/base.wgsl?raw';
import leaf from '../../../../../src/engine/render/matter/light/leaf.wgsl?raw';
import pass from '../../../../../src/engine/render/matter/light/pass.wgsl?raw';
import { rgbStuffsWgsl } from '../../../../../src/engine/render/matter/compose';
import { substanceFloats } from '../../../../../src/engine/render/matter/table';
import { runReference } from '../../../helpers/native';

type Light = [number, number, number];
const index = (row: number) => row === NONE ? -1 : row;
const matterWords = (m: Matter) => [...m.sub.map(index), ...m.share, ...m.n, m.rough, m.kelvin, m.shade, m.open, m.wet,
  index(m.film), m.filmUm, m.thickM, index(m.below), ...m.lamp];

const structs = `${base.slice(0, base.indexOf('var<private> heard_as'))}
${base.slice(base.indexOf('struct SubstanceRow'), base.indexOf('fn wide_row'))}`;

const skinShader = `${structs}
@group(0) @binding(0) var<storage, read> substances: array<vec4f>;
@group(0) @binding(1) var<storage, read> data: array<f32>;
@group(0) @binding(2) var<storage, read_write> result: array<f32>;
fn substance_row(row: u32) -> SubstanceRow {
  let o = 4u * row;
  return SubstanceRow(substances[o].xyz, substances[o].w, substances[o + 1u].xyz, substances[o + 1u].w,
    substances[o + 2u].xyz, substances[o + 2u].w, substances[o + 3u].xyz, substances[o + 3u].w);
}
${rgbStuffsWgsl()}
${leaf}
${pass.slice(0, pass.indexOf('// source: cloud/space-builders'))}
${pass.slice(pass.indexOf('fn surface_skin('), pass.indexOf('fn mirror_grow'))}
fn matter_skin(m: Matter) -> Skin { return surface_skin(m); }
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
  let s = matter_skin(read_matter(22u * id.x));
  let o = 20u * id.x;
  result[o] = s.n.x; result[o + 1u] = s.n.y; result[o + 2u] = s.n.z; result[o + 3u] = s.rough;
  result[o + 4u] = s.sent.x; result[o + 5u] = s.sent.y; result[o + 6u] = s.sent.z; result[o + 7u] = s.front;
  result[o + 8u] = s.mirror.x; result[o + 9u] = s.mirror.y; result[o + 10u] = s.mirror.z; result[o + 11u] = s.open;
  result[o + 12u] = s.warm.x; result[o + 13u] = s.warm.y; result[o + 14u] = s.warm.z; result[o + 15u] = s.clear;
  result[o + 16u] = s.through.x; result[o + 17u] = s.through.y; result[o + 18u] = s.through.z; result[o + 19u] = 0.0;
}`;

const layerShader = `${structs}
${pass.slice(pass.indexOf('struct Layer'), pass.indexOf('fn diffusion_depth_m'))}
@group(0) @binding(0) var<storage, read> data: array<f32>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = 9u * id.x;
  let s = SubstanceRow(vec3f(data[i], data[i + 1u], data[i + 2u]), 0.0, vec3f(0.0), data[i + 3u],
    vec3f(data[i + 4u], data[i + 5u], data[i + 6u]), data[i + 7u], vec3f(0.0), 0.0);
  let l = thin_layer(s, data[i + 8u]);
  let o = 6u * id.x;
  result[o] = l.back.x; result[o + 1u] = l.back.y; result[o + 2u] = l.back.z;
  result[o + 3u] = l.through.x; result[o + 4u] = l.through.y; result[o + 5u] = l.through.z;
}`;

export function matterSkins(matters: readonly Matter[], bands: Bands, substances: readonly Substance[] = SUBSTANCES): Skin[] {
  if (!matters.length) return [];
  const subs = new Float64Array(substances.length * 16);
  substances.forEach((s, i) => subs.set(substanceFloats(s, bands), 16 * i));
  const data = Float64Array.from(matters.flatMap(matterWords));
  const out = runReference(skinShader, [subs, data, new Float64Array(20 * matters.length)], matters.length);
  return matters.map((_, i) => {
    const o = 20 * i;
    return {
      n: [out[o]!, out[o + 1]!, out[o + 2]!] as Vector3, rough: out[o + 3]!,
      sent: [out[o + 4]!, out[o + 5]!, out[o + 6]!] as Light, front: out[o + 7]!,
      mirror: [out[o + 8]!, out[o + 9]!, out[o + 10]!] as Light, open: out[o + 11]!,
      warm: [out[o + 12]!, out[o + 13]!, out[o + 14]!] as Light, clear: out[o + 15]!,
      through: [out[o + 16]!, out[o + 17]!, out[o + 18]!] as Light,
    };
  });
}

export const matterSkin = (m: Matter, bands: Bands, substances: readonly Substance[] = SUBSTANCES): Skin => matterSkins([m], bands, substances)[0]!;

export function thinLayers(items: readonly (readonly [{ sent: Light; metal: number; loss: Light; scatter: number }, number])[]): { back: Light; through: Light }[] {
  if (!items.length) return [];
  const data = Float64Array.from(items.flatMap(([s, thick]) => [...s.sent, s.metal, ...s.loss, s.scatter, thick]));
  const out = runReference(layerShader, [data, new Float64Array(6 * items.length)], items.length);
  return items.map((_, i) => ({
    back: [out[6 * i]!, out[6 * i + 1]!, out[6 * i + 2]!] as Light,
    through: [out[6 * i + 3]!, out[6 * i + 4]!, out[6 * i + 5]!] as Light,
  }));
}

export const thinLayer = (s: { sent: Light; metal: number; loss: Light; scatter: number }, thick: number) => thinLayers([[s, thick]])[0]!;

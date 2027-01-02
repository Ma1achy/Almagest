import wgsl from '../../../../../../../src/kinds/land/planet/land/ground/matter.wgsl?raw';
import { groundFrameWgsl } from '../../../../../../../src/kinds/land/planet/land/page/material';
import { groundEye, groundMatterCode, groundStatsCode, groundWords, type GroundPlace } from '../../../../../../../src/engine/render/matter/surface/ground';
import { reflectance, type Substance } from '../../../../../../../src/makers/land/planet-sites/land/spectra';
import { runNative } from '../../../../../helpers/native';

export const BANDS = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, MARS: GroundPlace = { seed: 7, gravity: 3.7, ageGyr: 4, air: true, rainMm: 0 }, R = 3.39e6;
export const EARTH: GroundPlace = { seed: 7, gravity: 9.8, ageGyr: 3, air: true, rainMm: 2 };
export type V3 = readonly [number, number, number];

export const PATTERN = (soils: number[], pebbles: number) => `let g = given[i]; var s: array<f32, 8>; ${soils.map((x, k) => `s[${k}] = ${x.toFixed(4)};`).join(' ')}
  let q = ground_pattern(s, ${pebbles.toFixed(4)}, g.xyz, vec3f(0.0, 0.0, 1.0), g.w, 5u, vec2f(broad_noise(vec3f(g.xy * 11.0, g.x * 3.7), 8.0, 1u), broad_noise(vec3f(g.xy * 17.0, g.y * 5.3), 32.0, 2u))); put(o, q.sent); put(o + 3u, q.n); put(o + 6u, q.sand); out[o + 9u] = q.rough2;`;

export function groundProbe(list: readonly Substance[], place: GroundPlace) {
  const raw = groundWords(list, place, BANDS);
  const baked = runNative(groundStatsCode(), [raw], 10);
  const words = new Uint32Array(baked.buffer, baked.byteOffset, raw.length);
  function run(n: number, given: number[], body: string, each: number, eye = groundEye([0, 0, 1], R, 0, place), under: V3 = [0, 0, 1], aboveM = 2, pixelRad = .0005): Float32Array {
    const all = words.slice(); all.set(eye); const code = groundMatterCode(groundFrameWgsl + '\n' + wgsl).replace('@group(0) @binding(23) var<uniform> near_ground', '@group(0) @binding(0) var<storage, read> near_ground');
    const soil = Array.from({ length: 8 }, (_, i) => list[i] ? [.65, .55, .45].map(um => reflectance(list[i]!, um)) : [.3, .3, .3]);
    const lands = new Float32Array([...under, R / 1e3, aboveM / 1e3, pixelRad, 0, 0, ...soil.flatMap(s => [...s, 0])]);
    return runNative(`struct Lie { slope: vec3f, spread: f32, sent: vec3f, high: f32, strewn: vec4f, soils: array<f32, 8>, grain: vec3f, sand: vec3f, open: f32, mean_open: f32 }
  struct SoilHere { sent: vec3f, inertia: f32 }
  struct BodyHere { under: vec3f, radius: f32, above: f32, pixel: f32, pad0: f32, pad1: f32, soils: array<SoilHere, 8> }
  struct LandsHere { bodies: array<BodyHere, 1> }
  @group(0) @binding(2) var<storage, read> lands: LandsHere;
  var<private> ground: u32;
  ${code}
  @group(0) @binding(1) var<storage, read> given: array<vec4f>;
  @group(0) @binding(3) var<storage, read_write> out: array<f32>;
  fn put(slot_at: u32, given_v: vec3f) { out[slot_at] = given_v.x; out[slot_at + 1u] = given_v.y; out[slot_at + 2u] = given_v.z; }
  @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x; let o = i * ${each}u; ground = 0u; groundCell = near_ground.cell;
    ${body} }`, [all, new Float32Array(given), lands, new Float32Array(n * each)], n);
  }
  const mean = (soils: number[], um: number) => soils.reduce((a, x, i) => a + (x && list[i] ? x * reflectance(list[i]!, um) : x * .3), 0);
  return { mean, run };
}

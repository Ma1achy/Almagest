/**
 * The march for several filter layers at once. A picture that blends filters
 * (a preset's channelMix) sees the same dust along the same rays in every
 * layer; only the light's colour differs. `Light` in
 * the march shader is three bands wide. This rewrites its two marked blocks
 * so that it holds three bands for each of N layers, and leaves every other
 * line as it is. A galaxy's opacity is one per channel, whatever
 * filters the channel blends (spectra.ts compileBandLut).
 */
/** WGSL matrices have at most four columns. */
export const MAX_LIGHT_LAYERS = 4;
/** Words of `peak` a layer owns: its band spectra (32 a galaxy), what the near stars take from them (128, makers/galaxy/subsystems/near-field.ts drawnShares), then the colours of the regions of each galaxy (l_nebula, 16 a galaxy). */
export const LAYER_SPECTRA_WORDS = 256;
export const LAYER_NEBULA_WORDS = LAYER_SPECTRA_WORDS;
export const LAYER_PEAK_WORDS = LAYER_NEBULA_WORDS + 64;

const BLOCK = /\/\/ #light-layers begin (\w+)\n[\s\S]*?\/\/ #light-layers end\n/g;

export function lightLayers(march: string, n: number): string {
  if (n < 2 || n > MAX_LIGHT_LAYERS) throw new RangeError(`A march carries 2 to ${MAX_LIGHT_LAYERS} filter layers, not ${n}`);
  const each = (f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i));
  const light = (f: (i: number) => string) => `Light(${each(f).join(', ')})`;
  const word = (i: number, at: string) => `peak[${LAYER_PEAK_WORDS * i}u + ${at}]`;
  const bands = (i: number, at: string) =>
    `bitcast<vec3f>(vec3u(${word(i, at)}, ${word(i, `${at} + 1u`)}, ${word(i, `${at} + 2u`)}))`;
  const fold = (f: string, b: string) => each(i => `${b}(a[${i}])`).reduce((x, y) => `${f}(${x}, ${y})`);
  const blocks: Record<string, string> = {
    amounts: `alias Light = mat${n}x3f;
fn l_zero() -> Light { return ${light(() => 'vec3f(0.0)')}; }
fn l_peak(i: u32) -> Light { return ${light(i => bands(i, 'i'))}; }
fn l_mul(a: Light, b: Light) -> Light { return ${light(i => `a[${i}] * b[${i}]`)}; }
`,
    reads: `fn l_each(a: vec3f) -> Light { return ${light(() => 'a')}; }
// The layers' tables are stacked in depth. sfe_uvw keeps half a texel off the faces.
fn l_table(uvw: vec3f) -> Light {
  m_deep = textureSampleLevel(t_eye_light, s_lv, vec3f(uvw.xy, uvw.z / ${n}.0), 0.0).w;
  return ${light(i => `textureSampleLevel(t_eye_light, s_lv, vec3f(uvw.xy, (uvw.z + ${i}.0) / ${n}.0), 0.0).xyz`)};
}
// The filter layers' infrared tables are blocks 2 on; the display, the last layer here, is block 1.
fn l_dust_ir(p_abs: f32, power: f32, q_pah: f32) -> Light {
  return ${light(i => `dust_ir_block(m_sys, ${i === n - 1 ? 1 : i + 2}u, p_abs, power, q_pah)`)};
}
// Regions' light on the dust near them; the clamp keeps each layer off its neighbour in depth.
fn l_froxel(uvw: vec3f) -> Light {
  let edge = ${(0.5 * n).toFixed(1)} / f32(textureDimensions(t_froxel).z);
  let w = clamp(uvw.z, edge, 1.0 - edge);
  ${each(i => `let f${i} = textureSampleLevel(t_froxel, s_lv, vec3f(uvw.xy, (w + ${i}.0) / ${n}.0), 0.0);`).join(' ')}
  dv_ion = f0.w;
  return ${light(i => `f${i}.xyz`)};
}
fn l_cluster(tag: u32) -> Light {
  let stride = arrayLength(&cluster_sed) / ${n}u;
  return ${light(i => `cluster_sed[${i}u * stride + 2u * tag].xyz`)};
}
fn l_nebula_of(i: u32) -> Light { return ${light(i => bands(i, `${LAYER_NEBULA_WORDS}u + 16u * m_sys + 4u * i`))}; }
fn l_rim_of() -> Light { return ${light(i => `bitcast<vec3f>(vec3u(${[3, 7, 11].map(w => word(i, `${LAYER_NEBULA_WORDS + w}u + 16u * m_sys`)).join(', ')}))`)}; }
fn l_block(b: u32) -> Light { return ${light(i => `vec3f(select(0.0, 1.0, u32(bitcast<f32>(${word(i, `${LAYER_NEBULA_WORDS + 15}u + 16u * m_sys`)})) == b))`)}; }
fn l_mix(a: Light, b: Light, u: f32) -> Light { return ${light(i => `mix(a[${i}], b[${i}], u)`)}; }
fn l_any(a: Light) -> bool { return ${each(i => `any(a[${i}] != vec3f(0.0))`).join(' || ')}; }
fn l_lo(a: Light) -> f32 { return ${fold('min', 'b_lo')}; }
fn l_hi(a: Light) -> f32 { return ${fold('max', 'b_hi')}; }
fn l_attn(k: Light, x: f32, cap: f32) -> Light { return ${light(i => `b_attn(k[${i}], x, cap)`)}; }
fn l_self(k: Light, x: f32, step_t: Light) -> Light { return ${light(i => `b_self(k[${i}] * x, step_t[${i}])`)}; }
fn l_floor0(a: Light) -> Light { return ${light(i => `max(a[${i}], vec3f(0.0))`)}; }
fn l_share(a: Light, b: Light) -> Light { return ${light(i => `a[${i}] / b_floor(b[${i}])`)}; }
fn l_show(a: Light) -> vec3f { return a[${n - 1}]; }
fn l_store(at: vec2<i32>, shown: vec4f, light: Light) {
${each(i => `  textureStore(out_t, at, ${i}, vec4f(shown.x, light[${i}]));`).join('\n')}
}
`,
  };
  const put = new Set<string>();
  const out = march.replace(BLOCK, (_, name: string) => { if (put.has(name)) throw new Error(`The march has its block "${name}" of light layers twice`); put.add(name); return blocks[name] ?? ''; })
    .replace('var<storage, read> peak: array<u32, 256>;', `var<storage, read> peak: array<u32, ${LAYER_PEAK_WORDS * n}>;`)
    .replace('var out_t: texture_storage_2d<rgba32float, write>;', 'var out_t: texture_storage_2d_array<rgba32float, write>;');
  if ([...put].sort().join() !== Object.keys(blocks).sort().join() || !out.includes('texture_storage_2d_array') || !out.includes(`u32, ${LAYER_PEAK_WORDS * n}>`))
    throw new Error('The march shader lost its light-layers markers');
  return out;
}

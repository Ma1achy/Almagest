/**
 * The march for several filter layers at once. A picture that blends filters
 * (a preset's channelMix) sees the same dust along the same rays in every
 * layer; only the light's colour and the bands' opacity differ. `Light` in
 * the march shader is three bands wide. This rewrites its two marked blocks
 * so that it holds three bands for each of N layers, and leaves every other
 * line as it is. The ray end and the dust-detail rules take the least and
 * the most opaque band over all layers.
 */
/** WGSL matrices have at most four columns. */
export const MAX_LIGHT_LAYERS = 4;
/** Words of `peak` a layer owns: its band spectra, then its three opacities and a pad, then the regions' rows. */
export const LAYER_SPECTRA_WORDS = 128;
/** ... and rows of the H II regions' colours and the dust's scattering (l_nebula in the march). */
export const LAYER_NEBULA_WORDS = LAYER_SPECTRA_WORDS + 4;
export const LAYER_PEAK_WORDS = LAYER_NEBULA_WORDS + 24;

const BLOCK = /\/\/ #light-layers begin\n[\s\S]*?\/\/ #light-layers end\n/g;

export function lightLayers(march: string, n: number): string {
  if (n < 2 || n > MAX_LIGHT_LAYERS) throw new RangeError(`A march carries 2 to ${MAX_LIGHT_LAYERS} filter layers, not ${n}`);
  const each = (f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i));
  const light = (f: (i: number) => string) => `Light(${each(f).join(', ')})`;
  const word = (i: number, at: string) => `peak[${LAYER_PEAK_WORDS * i}u + ${at}]`;
  const bands = (i: number, at: string) =>
    `bitcast<vec3f>(vec3u(${word(i, at)}, ${word(i, `${at} + 1u`)}, ${word(i, `${at} + 2u`)}))`;
  const fold = (f: string, b: string) => each(i => `${b}(a[${i}])`).reduce((x, y) => `${f}(${x}, ${y})`);
  const blocks = [
    `alias Light = mat${n}x3f;
fn l_zero() -> Light { return ${light(() => 'vec3f(0.0)')}; }
fn l_peak(i: u32) -> Light { return ${light(i => bands(i, 'i'))}; }
`,
    `fn l_ext() -> Light { return ${light(i => bands(i, `${LAYER_SPECTRA_WORDS}u`))}; }
// The layers' froxels are stacked in depth; the clamp keeps each off its neighbour.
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
fn l_nebula(i: u32) -> Light { return ${light(i => bands(i, `${LAYER_NEBULA_WORDS}u + 4u * i`))}; }
fn l_rim() -> Light { return ${light(i => `bitcast<vec3f>(vec3u(${[3, 7, 11].map(w => word(i, `${LAYER_NEBULA_WORDS + w}u`)).join(', ')}))`)}; }
fn l_phase(mu: f32) -> Light { return ${light(i => `b_phase(${bands(i, `${LAYER_NEBULA_WORDS + 20}u`)}, mu)`)}; }
fn l_mul(a: Light, b: Light) -> Light { return ${light(i => `a[${i}] * b[${i}]`)}; }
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
  ];
  let k = 0;
  const out = march.replace(BLOCK, () => blocks[k++] ?? '')
    .replace('var<storage, read> peak: array<u32, 128>;', `var<storage, read> peak: array<u32, ${LAYER_PEAK_WORDS * n}>;`)
    .replace('var out_t: texture_storage_2d<rgba32float, write>;', 'var out_t: texture_storage_2d_array<rgba32float, write>;');
  if (k !== blocks.length || !out.includes('texture_storage_2d_array') || !out.includes(`u32, ${LAYER_PEAK_WORDS * n}>`))
    throw new Error('The march shader lost its light-layers markers');
  return out;
}

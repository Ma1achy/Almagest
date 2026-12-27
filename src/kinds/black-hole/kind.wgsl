struct Way { p: vec3f, energy: f32, d: vec3f, spin: f32, delay: f32, rate: f32 }
struct Medium { ext: vec3f, sca: vec3f, glow: vec3f, g: f32 }
@group(0) @binding(0) var<storage, read> rows: array<vec4f>;
@group(0) @binding(1) var store_0: texture_3d<f32>;
@group(0) @binding(2) var store_1: texture_3d<f32>;
@group(0) @binding(3) var store_s: sampler;
const STORE_FINE = 1.5;
@group(0) @binding(10) var<storage, read> planck_rows: array<vec4f>;    // ln light by ln temperature, 300 K to 3e8 K
@group(0) @binding(11) var<storage, read> slice_age: array<f32>;
fn planck(lt: f32) -> vec3f { let n = f32(arrayLength(&planck_rows)); let x = clamp((lt - 5.703782474656201) / 13.815510557964274 * (n - 1.0), 0.0, n - 1.001); let i = u32(x); return exp(mix(planck_rows[i].xyz, planck_rows[i + 1u].xyz, fract(x))); }
fn store_cells(row: u32) -> vec3f { return vec3f(textureDimensions(store_0)); }
fn store_slice(v: f32) -> f32 { let n = f32(arrayLength(&slice_age)); return clamp(floor(v * n), 0.0, n - 1.0); }
fn store_age(row: u32, uvw: vec3f) -> f32 { return slice_age[u32(store_slice(uvw.y))]; }
fn store_read(row: u32, at: vec3f, cells: f32) -> vec4f {
  let n = f32(arrayLength(&slice_age)); let k = store_slice(at.y); let level = clamp(log2(max(cells / STORE_FINE, 1e-3)), 0.0, 1.0);
  let edge = select(1.0, 0.5, level <= 0.0) / f32(textureDimensions(store_0).y); let uvw = vec3f(at.x, clamp(at.y, k / n + edge, (k + 1.0) / n - edge), at.z);
  if (level <= 0.0) { return textureSampleLevel(store_0, store_s, uvw, 0.0); }
  let coarse = textureSampleLevel(store_1, store_s, uvw, 0.0);
  if (level >= 1.0) { return coarse; }
  return mix(textureSampleLevel(store_0, store_s, uvw, 0.0), coarse, level);
}

// Before the first layer: softened copies of the picture, and the picture keyed for paint. Faint light is lifted, black becomes indigo, and arms and lanes are set off
// against their own surroundings, for paint has less range than light. Twin: keyed() in src/engine/drawn/marks/paint.ts.
struct Soften { step: vec2i, reach: i32, shrink: i32 }
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var into: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var<uniform> soften: Soften;
@group(0) @binding(4) var near: texture_2d<f32>;
@group(0) @binding(5) var far: texture_2d<f32>;
@group(0) @binding(6) var smooth_read: sampler;
const NIGHT = vec3f(0.02, 0.032, 0.1); const LIFT = 0.8; const DIM = 0.83; const SET_OFF = 4.5; const MOST = 2.6; const POINT = 2.2;

@compute @workgroup_size(8, 8)
fn shrink(@builtin(global_invocation_id) id: vec3u) { let size = textureDimensions(into); if (any(id.xy >= size)) { return; } let last = vec2i(textureDimensions(source)) - 1; let n = soften.shrink; var s = vec3f(0.0); for (var j = 0; j < n; j++) { for (var i = 0; i < n; i++) { s += textureLoad(source, min(vec2i(id.xy) * n + vec2i(i, j), last), 0).rgb; } } textureStore(into, id.xy, vec4f(s / f32(n * n), 1.0)); }
@compute @workgroup_size(8, 8)
fn blur(@builtin(global_invocation_id) id: vec3u) { let size = textureDimensions(into); if (any(id.xy >= size)) { return; } let last = vec2i(size) - 1; var s = vec3f(0.0); for (var i = -soften.reach; i <= soften.reach; i++) { s += textureLoad(source, clamp(vec2i(id.xy) + i * soften.step, vec2i(0), last), 0).rgb; } textureStore(into, id.xy, vec4f(s / f32(2 * soften.reach + 1), 1.0)); }
fn lifted(c: vec3f) -> vec3f { let m = max(max(c.x, c.y), max(c.z, 1e-4)); return c / m * DIM * pow(min(m, 1.0), LIFT); }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.59, 0.11)); }
@compute @workgroup_size(8, 8)
fn key(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(into); if (any(id.xy >= size)) { return; } let uv = (vec2f(id.xy) + 0.5) / vec2f(size); let n = luma(lifted(textureSampleLevel(near, smooth_read, uv, 0.0).rgb)); let f = luma(lifted(textureSampleLevel(far, smooth_read, uv, 0.0).rgb));
  let c = lifted(textureLoad(source, id.xy, 0).rgb) * clamp(pow((n + 0.08) / (f + 0.08), SET_OFF), 1.0 / MOST, MOST);
  // Points stand far above what is round them. They are taken out of the picture and kept beside it, as how many times brighter the place was: masses first, stars after.
  let l = luma(c); let calm = c * min(1.0, (POINT * f + 0.012) / max(l, 1e-4)); let base = min(NIGHT + (1.0 - NIGHT) * calm, vec3f(1.0)); textureStore(into, id.xy, vec4f(base, luma(min(NIGHT + (1.0 - NIGHT) * c, vec3f(1.0))) / luma(base)));
}

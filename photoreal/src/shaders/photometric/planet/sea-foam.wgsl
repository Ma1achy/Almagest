// Foam: born where the surface folds, fading while it stays on its water. G keeps the deepest fold of the last seconds.
// #import ./sea-common.wgsl
// #import ./sea-read.wgsl
@group(2) @binding(0) var fold: texture_storage_2d_array<r32float, read_write>;
@group(2) @binding(1) var<storage, read_write> bins: array<atomic<u32>>;        // 1024 a level
@group(2) @binding(2) var<storage, read_write> level_: array<f32>;               // 512 a level: the fold a share of the places lies above
@group(2) @binding(3) var<uniform> step_: vec4f;                                 // seconds since the last step, 1 at the start of a window
fn bin_of(g: f32) -> u32 { return u32(clamp((g + 1.8) / 1.8, 0.0, 0.99999) * 1024.0); }
@compute @workgroup_size(8, 8) fn grow(@builtin(global_invocation_id) id: vec3u) {
  let l = W.froth[id.z]; let n = textureDimensions(fold).x; let x = ((vec2f(id.xy) + 0.5) / f32(n) * 2.0 - 1.0) * l.z + l.xy; let s = slopes(x, 1.1, 1.1, vec2f(1.0, 0.0), true); let J = (1.0 + s.st.x) * (1.0 + s.st.y) - s.st.z * s.st.z;
  var g = -9.0; if (step_.y < 0.5) { g = textureLoad(fold, id.xy, id.z).x - step_.x * 0.15 * W.foam.x; } g = max(g, -J); textureStore(fold, id.xy, id.z, vec4f(g)); atomicAdd(&bins[id.z * 1024u + bin_of(g)], 1u);
}
@compute @workgroup_size(1) fn rank(@builtin(global_invocation_id) id: vec3u) {
  let n = f32(textureDimensions(fold).x); let all_ = n * n; var above = 0.0; var i = 1023; var c = f32(atomicLoad(&bins[id.x * 1024u + 1023u]));
  for (var b = 0u; b < 512u; b++) { let need = all_ * (f32(b) + 0.5) / 512.0 * 0.6; loop { if (above + c >= need || i == 0) { break; } above += c; i--; c = f32(atomicLoad(&bins[id.x * 1024u + u32(i)])); } level_[id.x * 512u + b] = (f32(i) + 1.0 - clamp((need - above) / max(c, 1.0), 0.0, 1.0)) / 1024.0 * 1.8 - 1.8; }
}

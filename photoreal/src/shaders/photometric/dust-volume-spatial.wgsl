// First frame after a change of the dust march: a 3 x 3 tent over the
// half-resolution march texels. Each texel sampled its segments and its
// 2 x 2 pixel block at a different point of a 2 x 2 ordered pattern
// (dust-volume-jitter.wgsl dv_jitter), and the tent weights the four
// equally, so it averages four strata of the converged mean. Later frames
// add to the running mean unfiltered; until it holds all of them the raster
// sees the mean through this tent too (DustVolume.encodeUnits), then the
// mean itself. Tau and emission are plain means; the depths are
// column-weighted, as the raster blends texels.

@group(0) @binding(0) var in_a: texture_2d<f32>;
@group(0) @binding(1) var in_b: texture_2d<f32>;
@group(0) @binding(2) var in_t: texture_2d<f32>;
@group(0) @binding(3) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(4) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var out_t: texture_storage_2d<rgba32float, write>;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let dims = vec2<i32>(textureDimensions(in_t));
  let c = vec2<i32>(gid.xy);
  if (c.x >= dims.x || c.y >= dims.y) { return; }
  var t = vec4<f32>(0.0);
  var ka = vec4<f32>(0.0);
  var kb = vec4<f32>(0.0);
  var wsum = 0.0;
  var mass = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let q = clamp(c + vec2<i32>(i, j), vec2<i32>(0), dims - 1);
      let w = f32(2 - abs(i)) * f32(2 - abs(j));
      let tt = textureLoad(in_t, q, 0);
      t += w * tt;
      wsum += w;
      let m = w * tt.x;
      mass += m;
      ka += m * textureLoad(in_a, q, 0);
      kb += m * textureLoad(in_b, q, 0);
    }
  }
  let inv = 1.0 / max(mass, 1e-30);
  textureStore(out_a, c, select(textureLoad(in_a, c, 0), ka * inv, mass > 0.0));
  textureStore(out_b, c, select(textureLoad(in_b, c, 0), kb * inv, mass > 0.0));
  textureStore(out_t, c, t / wsum);
}

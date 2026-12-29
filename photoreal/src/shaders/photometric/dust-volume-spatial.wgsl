// First frame after a change of the dust march: a 3 x 3 tent over the
// half-resolution march texels. Each texel sampled its segments and its
// 2 x 2 pixel block at its own point of the frame's Halton point rotated by
// blue noise (dust-volume-jitter.wgsl dv_jitter), so the tent averages
// neighbouring strata of the converged mean. Later frames
// add to the running mean unfiltered; until it holds all of them the raster
// sees the mean through this tent too (DustVolume.encodeUnits), then the
// mean itself. Tau and emission are plain means; the depths are
// column-weighted, as the raster blends texels.

@group(0) @binding(0) var in_a: texture_2d<f32>;
@group(0) @binding(1) var in_b: texture_2d<f32>;
@group(0) @binding(2) var in_t: texture_2d<f32>;
@group(0) @binding(3) var out_a: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var out_b: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var out_t: texture_storage_2d<rgba32float, write>;

// The group's 8 x 8 texels and the ring around them, read once.
var<workgroup> wa: array<vec4<f32>, 100>;
var<workgroup> wb: array<vec4<f32>, 100>;
var<workgroup> wt: array<vec4<f32>, 100>;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_id) lid: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let dims = vec2<i32>(textureDimensions(in_t));
  let base = vec2<i32>(wid.xy) * 8 - 1;
  for (var n = li; n < 100u; n += 64u) {
    let q = clamp(base + vec2<i32>(vec2<u32>(n % 10u, n / 10u)), vec2<i32>(0), dims - 1);
    wa[n] = textureLoad(in_a, q, 0);
    wb[n] = textureLoad(in_b, q, 0);
    wt[n] = textureLoad(in_t, q, 0);
  }
  workgroupBarrier();
  let c = base + 1 + vec2<i32>(lid.xy);
  if (c.x >= dims.x || c.y >= dims.y) { return; }
  let at = (lid.y + 1u) * 10u + lid.x + 1u;
  var t = vec4<f32>(0.0);
  var ka = vec4<f32>(0.0);
  var kb = vec4<f32>(0.0);
  var mass = 0.0;
  for (var j = 0u; j < 3u; j++) {
    for (var i = 0u; i < 3u; i++) {
      let q = at + 10u * j + i - 11u;
      let w = f32((1u + (i & 1u)) * (1u + (j & 1u)));
      let tt = wt[q];
      t += w * tt;
      let m = w * tt.x;
      mass += m;
      ka += m * wa[q];
      kb += m * wb[q];
    }
  }
  let inv = 1.0 / max(mass, 1e-30);
  textureStore(out_a, c, select(wa[at], ka * inv, mass > 0.0));
  textureStore(out_b, c, select(wb[at], kb * inv, mass > 0.0));
  textureStore(out_t, c, t / 16.0);
}

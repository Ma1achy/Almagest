// #import ./splat-types.wgsl

// The reconstructed planes and the compact complexes (dust-volume-clusters.wgsl)
// into the set the raster reads. The history itself never holds the complexes.
@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var in_a: texture_2d<f32>;
@group(0) @binding(2) var in_b: texture_2d<f32>;
@group(0) @binding(3) var in_t: texture_2d<f32>;
@group(0) @binding(4) var in_light: texture_2d<f32>;
@group(0) @binding(5) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(6) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(7) var out_t: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) g: vec3<u32>) {
  if (any(g.xy >= textureDimensions(out_t))) { return; }
  let p = vec2i(g.xy);
  textureStore(out_a, p, textureLoad(in_a, p, 0));
  textureStore(out_b, p, textureLoad(in_b, p, 0));
  // Drawn at full resolution, the complexes go to the raster directly.
  let here = select(0.0, 64.0 / max(obs.display_weights.w, 1e-30), all(textureDimensions(in_light) == textureDimensions(out_t)));
  textureStore(out_t, p, textureLoad(in_t, p, 0) + vec4f(0.0, textureLoad(in_light, p, 0).xyz * here));
}

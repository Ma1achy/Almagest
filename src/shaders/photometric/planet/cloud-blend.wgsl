// The weather of a moment: two states of the cloud pages, half an hour apart, mixed by the clock's share of the way between them. The passes after it read the result alone.
struct Mix { share: f32, pages: u32, pad0: u32, pad1: u32 }
@group(0) @binding(0) var<uniform> blend_by: Mix;
@group(0) @binding(1) var from_heights: texture_2d_array<f32>;   // the earlier state of every page, then the later
@group(0) @binding(2) var from_ext: texture_2d_array<f32>;
@group(0) @binding(3) var from_kind: texture_2d_array<f32>;
@group(0) @binding(4) var to_heights: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(5) var to_ext: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(6) var to_kind: texture_storage_2d_array<rgba8unorm, write>;
// Depth is mixed; where a layer lies and how heaped it is counts by the depth it has: a cloud that comes or goes keeps its place and only thins.
fn weigh(a: vec4f, b: vec4f, ka: vec4f, kb: vec4f) -> vec4f {
  let all = ka + kb;
  return select((a * ka + b * kb) / max(all, vec4f(1e-9)), mix(a, b, blend_by.share), all <= vec4f(1e-9));
}
@compute @workgroup_size(8, 8)
fn blend(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(to_ext).xy)) { return; }
  let e0 = textureLoad(from_ext, id.xy, id.z, 0);
  let e1 = textureLoad(from_ext, id.xy, id.z + blend_by.pages, 0);
  let k0 = e0 * (1.0 - blend_by.share);   // low, deep, ice; rain
  let k1 = e1 * blend_by.share;
  textureStore(to_ext, id.xy, id.z, k0 + k1);
  textureStore(to_heights, id.xy, id.z, weigh(textureLoad(from_heights, id.xy, id.z, 0), textureLoad(from_heights, id.xy, id.z + blend_by.pages, 0), k0.xxyy, k1.xxyy));
  textureStore(to_kind, id.xy, id.z, weigh(textureLoad(from_kind, id.xy, id.z, 0), textureLoad(from_kind, id.xy, id.z + blend_by.pages, 0), k0.yxzz, k1.yxzz));
}

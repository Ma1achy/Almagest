// Means of the tiles for places seen from afar; mean squares less squared means give the slopes left out.
@group(0) @binding(0) var t0: texture_2d_array<f32>; @group(0) @binding(1) var t1: texture_2d_array<f32>; @group(0) @binding(2) var t2: texture_2d_array<f32>;
@group(0) @binding(3) var o0: texture_storage_2d_array<rgba16float, write>; @group(0) @binding(4) var o1: texture_storage_2d_array<rgba16float, write>; @group(0) @binding(5) var o2: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn mips(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(o0))) { return; } let p = 2u * id.xy; var a = vec4f(0.0); var b = vec4f(0.0); var c = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) { let q = p + vec2u(k & 1u, k >> 1u); a += textureLoad(t0, q, id.z, 0); b += textureLoad(t1, q, id.z, 0); c += textureLoad(t2, q, id.z, 0); }
  textureStore(o0, id.xy, id.z, a * 0.25); textureStore(o1, id.xy, id.z, b * 0.25); textureStore(o2, id.xy, id.z, c * 0.25);
}

// The next level of the sky's dome: four texels to one.
@group(0) @binding(0) var from_: texture_2d<f32>;
@group(0) @binding(1) var to: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn blur(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(to))) { return; } let o = 2u * g.xy;
  textureStore(to, g.xy, 0.25 * (textureLoad(from_, o, 0) + textureLoad(from_, o + vec2u(1u, 0u), 0) + textureLoad(from_, o + vec2u(0u, 1u), 0) + textureLoad(from_, o + vec2u(1u, 1u), 0)));
}

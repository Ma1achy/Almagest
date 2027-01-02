// #import ../../shaders/srgb.wgsl
@group(0) @binding(0) var seen: texture_2d<f32>;
@group(0) @binding(1) var seenDepth: texture_depth_multisampled_2d;

@vertex fn joinVertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(4.0 * f32(i & 1u) - 1.0, 4.0 * f32(i >> 1u) - 1.0, 0.0, 1.0);
}

struct Joined { @location(0) colour: vec4f, @builtin(frag_depth) depth: f32 }
@fragment fn joinPixel(@builtin(position) at: vec4f) -> Joined {
  let pixel = vec2i(at.xy);
  let colour = textureLoad(seen, pixel, 0);
  if (colour.a <= 0.0) { discard; }
  var nearest = 0.0;
  for (var i = 0; i < 4; i++) { nearest = max(nearest, textureLoad(seenDepth, pixel, i)); }
  return Joined(vec4f(linear_to_srgb(colour.rgb / colour.a) * colour.a, colour.a), nearest);
}

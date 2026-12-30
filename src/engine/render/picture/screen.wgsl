struct Screen {
  width: u32,
  pixels: array<u32>,
}
@group(0) @binding(0) var<storage, read> screen: Screen;

@vertex fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(2.0 * p - 1.0, 0.0, 1.0);
}

@fragment fn readPixel(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return unpack4x8unorm(screen.pixels[u32(p.y) * screen.width + u32(p.x)]);
}

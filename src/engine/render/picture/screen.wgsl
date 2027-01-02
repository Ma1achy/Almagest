struct Screen {
  width: u32,
  pixels: array<u32>,
}
@group(0) @binding(0) var<storage, read> screen: Screen;
@group(0) @binding(1) var<storage, read> before: Screen;
@group(0) @binding(2) var<uniform> passed: vec4f;

@vertex fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(2.0 * p - 1.0, 0.0, 1.0);
}

@fragment fn readPixel(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let at = u32(p.y) * screen.width + u32(p.x);
  let now = unpack4x8unorm(screen.pixels[at]);
  if (passed.x >= 1.0 || before.width != screen.width) { return now; }
  let then = unpack4x8unorm(before.pixels[at]);
  if (then.w == 0.0) { return now; }
  return mix(then, now, passed.x);
}

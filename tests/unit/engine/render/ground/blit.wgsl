@group(0) @binding(0) var<uniform> screen_size: vec4u;
@group(0) @binding(1) var<storage, read> pixels: array<vec2u>;

@vertex
fn ground_blit_vs(@builtin(vertex_index) vid: u32) -> @builtin(position) vec4f {
  let x = select(-1.0, 3.0, vid == 1u);
  let y = select(-1.0, 3.0, vid == 2u);
  return vec4f(x, y, 0.0, 1.0);
}

@fragment
fn ground_blit_fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let width = max(screen_size.x, 1u);
  let height = max(screen_size.y, 1u);
  let px = min(u32(pos.x), width - 1u);
  let py = min(u32(pos.y), height - 1u);
  let rgba_word = pixels[py * width + px].x;
  let r = f32(rgba_word & 255u) / 255.0;
  let g = f32((rgba_word >> 8u) & 255u) / 255.0;
  let b = f32((rgba_word >> 16u) & 255u) / 255.0;
  let a = f32((rgba_word >> 24u) & 255u) / 255.0;
  return vec4f(r, g, b, a);
}

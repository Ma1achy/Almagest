// See: which thing is first in each of a pixel's four samples. Drawn strip by strip, so that four samples of a large picture need little memory.
// Follows on a kind's text (compose.ts kindCode). PIECE_WORDS and K_pose are put in by host.ts.

struct Eye {
  size: vec2f, focal: f32, near: f32,   // pixels; m
  top: f32, height: f32, pad0: f32, pad1: f32,   // of this strip, pixels
}
@group(0) @binding(0) var<uniform> eye: Eye;
@group(0) @binding(1) var<storage, read> pool: array<u32>;
@group(1) @binding(0) var<uniform> drawn: vec4u;   // level, first word of what its job made, mesh, its own row in the list of levels

struct Corner {
  @builtin(position) at: vec4f,
  @location(0) @interpolate(flat) id: vec3u,        // the item's place among the heads, from 1; its part; row in the list of levels
  @location(1) @interpolate(perspective, centroid) n: vec3f,
  @location(2) @interpolate(perspective, centroid) uv: vec2f,
  @location(3) @interpolate(perspective, centroid) edge: f32,
  @location(4) @interpolate(flat) own: f32,
}
struct Seen { @location(0) what: vec4u, @location(1) form: vec4u }

@vertex fn see_corner(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Corner {
  let piece = i * PIECE_WORDS;
  let head = pool[piece];
  var it = head_read(head);
  it.level = drawn.x;
  it.made = drawn.y;
  it.mesh = drawn.z;
  let c = K_pose(it, piece, v);
  let p = it.at + it.x * c.p.x + it.y * c.p.y + it.z * c.p.z;
  var o: Corner;
  // Reversed depth without a far plane; the picture's y runs down.
  o.at = vec4f(2.0 * eye.focal * p.x / eye.size.x, (2.0 * eye.top + eye.height - eye.size.y) / eye.height * -p.z - 2.0 * eye.focal * p.y / eye.height, eye.near, -p.z);
  o.id = vec3u(head / HEAD_WORDS + 1u, c.part, drawn.w);
  o.n = c.n;
  o.uv = c.uv;
  o.edge = c.edge;
  o.own = c.own;
  return o;
}

@fragment fn see_pixel(c: Corner) -> Seen {
  let n = pack2x16snorm(folded(c.n + vec3f(0.0, 0.0, 1e-20)));
  let uv = pack2x16float(c.uv);
  let wear = vec2u(vec2f(clamp(c.edge, 0.0, 1.0), clamp(c.own, 0.0, 1.0)) * 255.0 + 0.5);
  return Seen(vec4u(c.id, wear.x | (wear.y << 8u)), vec4u(n & 0xffffu, n >> 16u, uv & 0xffffu, uv >> 16u));
}

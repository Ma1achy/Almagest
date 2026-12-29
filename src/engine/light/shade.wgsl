// The things as the strongest source sees them: depth only, into one square of the sun view. Follows on a kind's text and view-struct.wgsl.
@group(0) @binding(0) var<uniform> sun_view: SunView;
@group(0) @binding(1) var<storage, read> pool: array<u32>;
@group(1) @binding(0) var<uniform> drawn: vec4u;
@group(2) @binding(0) var<uniform> square: vec4u;

@vertex fn shade_corner(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> @builtin(position) vec4f {
  let piece = i * PIECE_WORDS;
  var it = head_read(pool[piece]);
  it.level = drawn.x;
  it.made = drawn.y;
  it.mesh = drawn.z;
  let c = K_pose(it, piece, v);
  // #film
  let p = it.at + it.x * c.p.x + it.y * c.p.y + it.z * c.p.z;
  let s = sun_view.squares[square.x];
  let at = vec3f(dot(p, sun_view.x), dot(p, sun_view.y), dot(p, sun_view.z)) - s.xyz;
  return vec4f(at.x / s.w, -at.y / s.w, 0.5 + 0.5 * at.z / sun_view.deep, 1.0);
}

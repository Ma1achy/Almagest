@group(0) @binding(7) var<storage, read> surrounding: array<vec2u>;
fn cornerOffset(triangle: u32) -> u32 { return surrounding[triangle * SURROUNDING + 11u].x; }
fn environment(at: u32) -> vec4f {
  return bitcast<vec4f>(vec4u(surrounding[at], surrounding[at + 1u]));
}

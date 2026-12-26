// Follows on view-struct.wgsl: whoever takes this in declares var<uniform> sun_view: SunView (carried.ts).
// Do the things of this layer stand there as bodies? Until then the ground's surface carries them. `face`: of the cube; uv: on it, -1 to 1.
fn carried_there(layer: u32, face: u32, uv: vec2f) -> bool {
  let w = sun_view.carried[layer].window;
  if (w.x != face + 1u) { return false; }
  let cell = vec2i(floor((uv * 0.5 + 0.5) * f32(w.y))) - vec2i(w.zw);
  if (any(cell < vec2i(0)) || any(cell > vec2i(31))) { return false; }
  let row = sun_view.carried[layer].rows[u32(cell.y) / 4u];
  return ((row[u32(cell.y) % 4u] >> u32(cell.x)) & 1u) == 1u;
}

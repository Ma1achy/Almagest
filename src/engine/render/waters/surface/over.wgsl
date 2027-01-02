// #import ./plain.wgsl
// source: pass.wgsl crossingHit, a pixel of water holds the number of its triangle below nought and its place in the triangle beside the light of the bed
fn res_plain_sea(idx: u32, px: i32, py: i32, over: Over) -> Over {
  let corners = bitcast<u32>(resolve_cfg.seaBands.w);
  let at = 5u * idx;
  let mark = surface_grid[at + 4u].w;
  if (corners == 0u || mark >= 0.0) { return over; }
  let x = f32(px) + 0.5 - 0.5 * f32(resolve_cfg.width);
  let y = f32(py) + 0.5 - 0.5 * f32(resolve_cfg.height);
  let toEye = -normalize(x * resolve_cfg.seaRight.xyz + y * resolve_cfg.seaDown.xyz - resolve_cfg.focalPx * resolve_cfg.seaBack.xyz);
  let sea = water_plain(corners - 1u, mark, vec2f(surface_grid[at + 2u].w, surface_grid[at + 3u].w), toEye, resolve_cfg.seaBands.xyz);
  return Over(over.light + over.through * sea.light, over.through * sea.lets);
}

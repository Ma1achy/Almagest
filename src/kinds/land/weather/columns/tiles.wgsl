struct Tile { from_: vec2i, wide: u32, piece: vec2u, side: u32 }
@group(0) @binding(6) var<uniform> tile: Tile;
@group(0) @binding(7) var<storage, read> cyclones: array<Cyclone>;
@compute @workgroup_size(8, 8) fn tiles(@builtin(global_invocation_id) g0: vec3u) {
  if (any(g0.xy >= vec2u(tile.side))) { return; }
  let g = g0.xy + tile.piece;
  let id = vec2i(g) + tile.from_; let at = g.y * tile.wide + g.x;
  // source: ground/footprint.rs, angular limit in radians.
  let offset = vec2f(id) + 0.5 - f32(P.size) * 0.5;
  if (length(offset) * P.texel > 1.75 * P.r || any(id < vec2i(0)) || any(id >= vec2i(i32(P.size)))) { for (var k = 0u; k < K; k++) { page[at * K + k] = 0.0; } return; }
  if (arrayLength(&cyclones) > 1u) { storm = cyclones[at]; }
  let c = column(at_(f32(id.x), f32(id.y)), at);
  for (var k = 0u; k < K; k++) { page[at * K + k] = c[k]; }
}

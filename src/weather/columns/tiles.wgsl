// Follows column.wgsl, whose text is that of cloud/planet-clouds-4. A page made in tiles: the same column at the same place as `pages` there, but what goes in and
// comes out is only the tile's, so that a page of any size fits. A dispatch makes a piece of it, 32 texels wide, so that no work is long.
struct Tile { from_: vec2i, wide: u32, piece: u32 }     // the tile's first texel, which may lie before the page; its width; the piece's first texel in it, two halves
@group(0) @binding(6) var<uniform> tile: Tile;
@compute @workgroup_size(8, 8) fn tiles(@builtin(global_invocation_id) g0: vec3u) {
  let g = g0.xy + vec2u(tile.piece & 0xffffu, tile.piece >> 16u); if (g.x >= tile.wide || g.y >= tile.wide) { return; }
  let id = vec2i(g) + tile.from_; let at = g.y * tile.wide + g.x;
  if (any(id < vec2i(0)) || any(id >= vec2i(i32(P.size)))) { for (var k = 0u; k < K; k++) { page[at * K + k] = 0.0; } return; }
  let c = column(at_(f32(id.x), f32(id.y)), at);
  for (var k = 0u; k < K; k++) { page[at * K + k] = c[k]; }
}

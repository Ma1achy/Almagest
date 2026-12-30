fn facingFacet(page: u32, triangle: u32) -> u32 {
  if (triangle < FACETS) { return triangle; }
  let tile = pages[page].tile;
  let last = (1u << tile.y) - 1u;
  let edges = array<bool, 4>(tile.z == 0u, tile.z == last, tile.w == 0u, tile.w == last);
  let side = u32(SOIL_SIDE);
  var edge = (triangle - FACETS) / (side * 2u);
  let k = ((triangle - FACETS) / 2u) % side;
  for (var i = 0u; i < 4u; i++) {
    if (!edges[i]) { continue; }
    if (edge == 0u) {
      let border = (i % 2u) * (side - 1u);
      return 2u * select(k + side * border, k * side + border, i < 2u) + i % 2u;
    }
    edge--;
  }
  return 0u;
}

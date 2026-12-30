struct Facing { facet: u32, nodes: vec3u }
fn facing(page: u32, triangle: u32) -> Facing {
  if (triangle < FACETS) { return Facing(triangle, facetNodes(page, triangle)); }
  let side = u32(SOIL_SIDE);
  var edge = (triangle - FACETS) / (side * 2u);
  let k = ((triangle - FACETS) / 2u) % side;
  for (var i = 0u; i < 4u; i++) {
    if ((pages[page].edges & (1u << i)) == 0u) { continue; }
    if (edge == 0u) {
      let border = i % 2u;
      let upright = i < 2u;
      let square = select(k + side * border * (side - 1u), k * side + border * (side - 1u), upright);
      let step = select(1u, side + 1u, upright);
      let a = border * side * select(side + 1u, 1u, upright) + k * step;
      let b = a + step;
      return Facing(2u * square + border, vec3u(a, b, select(a, b, triangle % 2u == 1u)));
    }
    edge--;
  }
  return Facing(0u, facetNodes(page, 0u));
}

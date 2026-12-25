// A box of a floating piece of land. ISLE_COLOURS comes from index.ts. Colours are kept as square roots.
fn floating_isle_pose(it: Head, piece: u32, v: u32) -> Vertex {
  if (it.level == 0u) {
    // A lump of the rock's mean colour.
    let b = ball_corner(v, 1u);
    return Vertex(0.35 * floating_isle_read(it.row).side * b, b, vec2f(0.412, 0.385), 0u, 0.358, 0.0);
  }
  let o = it.made + v * 5u;
  let c = unpack4x8unorm(pool[o + 4u]);
  return Vertex(vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])), unfolded(unpack2x16snorm(pool[o + 3u])), c.rg, 0u, c.b, 0.0);
}

fn floating_isle_matter(it: Head, h: Hit, fp: f32) -> Matter {
  var c = vec3f(h.uv, h.edge);
  c *= c;
  let all = c.r + c.g + c.b;
  let most = max(all, 1.0);
  return Matter(ISLE_COLOURS, vec4f(c, max(1.0 - all, 0.0)) / most, normalize(h.n), 0.4, 0.0, most, 1.0, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0));
}

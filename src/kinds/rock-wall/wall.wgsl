// A tile of a rock wall. WALL_COLOURS comes from index.ts. Colours are kept as square roots, and the share of snow with them.
fn rock_wall_pose(it: Head, piece: u32, v: u32) -> Vertex {
  if (it.level == 0u) {
    let row = rock_wall_read(it.row);
    let q = array<vec3f, 6>(row.a, row.b, row.c, row.b, row.d, row.c)[v];
    let c = sqrt(max(row.sent, vec3f(0.0)));
    return Vertex(q, normalize(cross(row.b - row.a, row.c - row.a)), c.rg, 0u, c.b, 0.0);
  }
  let o = it.made + v * 5u;
  let c = unpack4x8unorm(pool[o + 4u]);
  return Vertex(vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])), unfolded(unpack2x16snorm(pool[o + 3u])), c.rg, 0u, c.b, c.a);
}

fn rock_wall_matter(it: Head, h: Hit, fp: f32) -> Matter {
  var c = vec3f(h.uv, h.edge);
  c *= c;
  let all = c.r + c.g + c.b;
  let most = max(all, 1.0);
  // Rock breaks rough; old snow is smoother.
  return Matter(WALL_COLOURS, vec4f(c, max(1.0 - all, 0.0)) / most, normalize(h.n), mix(0.4, 0.25, h.own), 0.0, most, 1.0, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0));
}

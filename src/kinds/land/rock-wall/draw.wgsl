fn rock_wall_pose(it: Head, piece: u32, v: u32) -> Vertex {
  if (it.level == 0u) {
    let row = rock_wall_read(it.row);
    let q = array<vec3f, 6>(row.a, row.b, row.c, row.b, row.d, row.c)[v];
    return Vertex(q, normalize(cross(row.b - row.a, row.c - row.a)), vec2f(0.0), 0u, 0.0, row.snow);
  }
  let o = it.made + v * 5u;
  let snow = unpack4x8unorm(pool[o + 4u]).a;
  return Vertex(vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])), unfolded(unpack2x16snorm(pool[o + 3u])), vec2f(0.0), 0u, 0.0, snow);
}

fn rock_wall_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let row = rock_wall_read(it.row);
  let p = row.mid + h.p;
  let n = normalize(h.n);
  let cause = Cause(h.edge, h.own, dot(n, it.up), 0.0);
  let stone = mat_at(row.mat, p, n, fp, cause);
  if (h.own <= 0.0) { return stone; }
  return matter_over(stone, mat_at(row.cover, p, n, fp, cause), h.own);
}

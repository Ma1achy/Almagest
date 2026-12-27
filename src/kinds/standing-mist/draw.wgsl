// Nothing of it is drawn: its three corners are one point.
fn standing_mist_pose(it: Head, piece: u32, v: u32) -> Vertex {
  return Vertex(vec3f(0.0, 0.0, 0.01), vec3f(0.0, 0.0, 1.0), vec2f(0.0), 0u, 0.0, 0.0);
}
fn standing_mist_matter(it: Head, h: Hit, fp: f32) -> Matter {
  return mat_at(standing_mist_read(it.row).mat, h.p, normalize(h.n), fp, Cause(h.edge, h.own, dot(h.n, it.up), 0.0));
}

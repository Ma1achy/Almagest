// A red deer: mesh 0 its skin and hard parts, 1 the tufts of its coat. Part: what it is there (makers/fauna/core/src/form.rs). On a coat uv holds the shares of red and of dark hair, and edge how bare it is.
fn red_deer_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let deer = red_deer_read(it.row);
  let size = deer.size * arrived(it, it.at, 2.0, deer.seen, deer.own);
  if (it.level == 0u) {
    // A trunk from its row, until a job has grown the rest.
    let d = ball_corner(v, 1u);
    return Vertex(size * (vec3f(0.0, 0.0, 0.85) + d * vec3f(0.75, 0.25, 0.32)), d, vec2f(0.8, 0.1), 0u, 0.0, deer.own);
  }
  let c = fauna_corner(it.made, v, deer.now);
  let hairy = c.stuff < 2u || c.stuff == 5u;
  return Vertex(size * c.p, c.n, select(unpack2x16snorm(c.last), c.coat.yz, hairy), c.stuff, select(0.0, c.coat.w, hairy), deer.own);
}
fn red_deer_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let deer = red_deer_read(it.row);
  let n = normalize(h.n);
  let cause = Cause(0.0, h.own, dot(n, it.up), 0.3);
  switch h.part {
    case 2u: { return mat_at(select(deer.eye, deer.white, length(h.uv) * 4.0 > 1.6), h.p, n, fp, cause); }
    case 3u: { return mat_at(deer.horn, h.p, n, fp, cause); }
    case 4u: { return mat_at(deer.antler, h.p, n, fp, cause); }
    default: {}
  }
  let hair = 1.0 - h.edge;
  return mat_mixed(vec4u(deer.pale, deer.red, deer.dark, deer.hide), vec4f(max(1.0 - h.uv.x - h.uv.y, 0.0) * hair, h.uv.x * hair, h.uv.y * hair, h.edge), h.p, n, fp, cause);
}

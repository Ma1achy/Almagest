fn template_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let ball = template_read(it.row);
  var n: vec3f;
  var swell = 1.1455;
  if (it.level == 0u) { n = ball_corner(v, 1u); }
  else if (it.level == 1u) { n = ball_corner(v, 4u); swell = 1.0094; }
  else {
    // Made by the job: three words a point.
    let o = it.made + 3u * v;
    n = vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u]));
    swell = 1.0006;
  }
  return Vertex(n * ball.radius * swell, n, vec2f(0.0), 0u, 0.0, 0.5);
}

fn template_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let ball = template_read(it.row);
  return mat_at(ball.mat, h.p, normalize(h.n), fp, Cause(h.edge, h.own, dot(h.n, it.up), 0.0));
}

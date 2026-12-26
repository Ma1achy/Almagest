// An animal, KIND the kind's id: mesh 0 its skin and all that is triangles, 1 its hair, 2 its scales (src/makers/fauna/plans).
fn KIND_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = KIND_read(it.row);
  let size = one.size * arrived(it, it.at, one.reach, one.seen, one.own);
  if (it.level == 0u) {
    // Its trunk's room, until a job has grown the rest.
    let d = ball_corner(v, 1u);
    return Vertex(size * (one.middle + 0.7 * d * one.half), normalize(d / one.half), vec2f(0.0), 0u, 0.0, 0.0);
  }
  let number = KIND_piece_read(piece).number;
  var c: Vertex;
  switch it.mesh {
    case 1u: { c = being_strand(it.made, number, v, one.now, vec3f(dot(it.at, it.x), dot(it.at, it.y), dot(it.at, it.z)) / -size); }
    case 2u: { c = being_plate(it.made, number, v, one.now); }
    default: { c = being_corner(it.made, number, v, one.now); }
  }
  c.p = size * (c.p + one.go * one.now);
  return c;
}
fn KIND_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let one = KIND_read(it.row);
  if (it.level == 0u) { var far = being_plain(one.mean, normalize(h.n)); far.kelvin = one.kelvin; return far; }
  // Asked on the body as it was grown.
  let size = one.size * arrived(it, it.at, one.reach, one.seen, one.own);
  var g = h;
  g.p = h.p / size - one.go * one.now;
  var i = it;
  i.at = it.at / size;
  being_size = size;
  var m = being_matter(i, g, fp / size, one.now);
  if (one.kelvin > 0.0) { m.kelvin = one.kelvin; }
  return m;
}

// A station: mesh 0 its plain bodies from afar, 1 beam, 2 a wing, 3 a cooler, 4 hulls, 5 the craft at its docks.
fn space_station_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = space_station_piece_read(piece);
  var c: Vertex;
  if (it.mesh == 0u) { c = craft_body(one.half, one.round == 1u, one.stuff, v); } else { c = craft_corner(it.made, v); }
  c.p = turned(c.p, one.turn) + one.at;
  c.n = turned(c.n, one.turn);
  if (one.turns == 1u) {
    // Its cells look along y; about the beam, x, to where the sun is highest over them.
    let across = length(it.sun.yz);
    let to = select(vec2f(1.0, 0.0), it.sun.yz / max(across, 1e-6), across > 1e-3);
    c.p = vec3f(c.p.x, to.x * c.p.y - to.y * c.p.z, to.y * c.p.y + to.x * c.p.z);
    c.n = vec3f(c.n.x, to.x * c.n.y - to.y * c.n.z, to.y * c.n.y + to.x * c.n.z);
  }
  return c;
}
fn space_station_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let row = space_station_read(it.row);
  let n = craft_facing(it, h.p, normalize(h.n));
  return craft_matter(space_station_stuff(row, h.part), row.foil, h, n, dot(n, it.up), fp, 0.0, row.lit);
}

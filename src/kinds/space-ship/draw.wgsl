// A ship between worlds: mesh 0 its plain bodies from afar, 1 drive and coolers, 2 tanks and goods, 3 the cabins, which turn about z.
fn space_ship_round(v: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
fn space_ship_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = space_ship_piece_read(piece);
  let ship = space_ship_read(it.row);
  var c: Vertex;
  if (it.mesh == 0u) { c = craft_body(one.half, one.round == 1u, one.stuff, v); } else { c = craft_corner(it.made, v); }
  c.p = turned(c.p, one.turn) + one.at;
  c.n = turned(c.n, one.turn);
  if (one.turns == 1u) { c.p = space_ship_round(c.p, ship.way); c.n = space_ship_round(c.n, ship.way); }
  return c;
}
// Its patterns follow the sheets they lie on, so nothing swims over what turns.
fn space_ship_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let ship = space_ship_read(it.row);
  let n = craft_facing(it, h.p, normalize(h.n));
  return craft_matter(space_ship_stuff(ship, h.part), ship.foil, h, n, dot(n, it.up), fp, ship.warm_k, ship.lit);
}

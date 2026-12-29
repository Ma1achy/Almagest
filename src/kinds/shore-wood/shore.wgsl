// Trees, scrub, boulders and trunks across the mountain lake. The words of the forms are those of src/ground/valley/src/lake.rs `library`: forms, boughs each, where the boughs begin; for each form
// how many boughs, where its crown begins, its reach, half its trunk; for each bough its root 3, tip 3, how wide its twigs hang to each side at the trunk, how far down, the share of that sheet they fill, its tone.
fn shore_num(o: u32) -> f32 { return bitcast<f32>(pool[o]); }
fn shore_vec(o: u32) -> vec3f { return vec3f(shore_num(o), shore_num(o + 1u), shore_num(o + 2u)); }
fn shore_face(v: u32) -> vec3f {
  let face = v / 3u;
  let s = vec3f(select(-1.0, 1.0, (face & 1u) == 0u), select(-1.0, 1.0, (face & 2u) == 0u), select(-1.0, 1.0, (face & 4u) == 0u));
  return array<vec3f, 3>(vec3f(s.x, 0.0, 0.0), vec3f(0.0, s.y, 0.0), vec3f(0.0, 0.0, s.z))[v % 3u];
}
fn shore_wood_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = shore_wood_piece_read(piece);
  let what = one.what & 255u;
  let c = cos(one.turn);
  let s = sin(one.turn);
  let none = Vertex(one.at, vec3f(0.0, 0.0, 1.0), vec2f(0.0), 0u, 0.0, 1.0);
  if (what > 1u) {
    let col = sqrt(clamp(one.sent * select(0.5, 1.0, what == 3u), vec3f(0.0), vec3f(1.0)));
    if (v >= 24u) { return none; }
    let d = shore_face(v);
    if (what == 3u) {
      // A trunk lies from its foot along `lean`, and thins to its end.
      let x = normalize(one.lean);
      let y = normalize(vec3f(-x.y, x.x, 0.0));
      let r = one.wide * mix(1.0, 0.45, 0.5 + 0.5 * d.x);
      return Vertex(one.at + x * ((0.5 + 0.5 * d.x) * one.tall) + (y * d.y + cross(x, y) * d.z) * r, y * d.y + cross(x, y) * d.z + 0.2 * x * d.x, col.rg, 0u, col.b, 1.0);
    }
    // A boulder: its three axes as the old stones have them, one of its corners struck off more than the next.
    let p = d * vec3f(0.5, 0.375, 0.3) * one.tall * (0.85 + 0.35 * fract(one.own * 7.0 + dot(d, vec3f(1.7, 2.3, 3.1))));
    let n = normalize(d / vec3f(0.5, 0.375, 0.3));
    return Vertex(one.at + vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z), vec3f(c * n.x - s * n.y, s * n.x + c * n.y, n.z), col.rg, 0u, col.b, 1.0);
  }
  let foot = it.at + it.x * one.at.x + it.y * one.at.y + it.z * one.at.z;
  let far = length(foot);
  if (it.level == 0u) {
    // It stands for all of the crown: a body that is widest a quarter up.
    if (v >= 24u) { return none; }
    let col = sqrt(clamp(one.sent * 0.46, vec3f(0.0), vec3f(1.0)));
    let d = shore_face(v);
    let p = vec3f(d.xy * 0.13 * one.wide, one.tall * select(0.28 + 0.2 * d.z, 0.98, d.z > 0.5));
    return Vertex(one.at + vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z) + vec3f(one.lean.xy * p.z, 0.0), vec3f(c * d.x - s * d.y, s * d.x + c * d.y, max(d.z, 0.3)), col.rg, 1u, col.b, clamp(p.z / one.tall, 0.0, 1.0));
  }
  if (v < 3u) {
    // The leader and the trunk: one thin face towards the eye, never under half a pixel wide.
    let look = normalize(vec2f(dot(foot, it.x), dot(foot, it.y)) + vec2f(1e-6, 0.0));
    let half_ = max(0.0125 * one.wide, 0.35 * far * it.pixel);
    let q = array<vec3f, 3>(vec3f(-look.y, look.x, 0.0) * half_, vec3f(look.y, -look.x, 0.0) * half_, vec3f(0.0, 0.0, 0.985 * one.tall))[v];
    let col = sqrt(clamp(one.sent * vec3f(0.34, 0.30, 0.25), vec3f(0.0), vec3f(1.0)));
    return Vertex(one.at + q + vec3f(one.lean.xy * q.z, 0.0), vec3f(-look, 0.3), col.rg, 1u, col.b, q.z / one.tall);
  }
  let i = v - 3u;
  let number = i / 6u;
  let form = one.what >> 8u;
  let boughs = pool[it.made + 4u + 4u * form];
  let shown = min(SHORE_BOUGHS[min(it.level, 3u)], boughs);
  if (number >= shown) { return none; }
  let o = it.made + pool[it.made + 2u] + (form * pool[it.made + 1u] + number) * 10u;
  let root = shore_vec(o);
  let tip = shore_vec(o + 3u);
  let along = tip - root;
  let side = normalize(vec3f(-along.y, along.x, 0.0) + vec3f(1e-9, 0.0, 0.0));
  // As wide as its twigs' area, and wider where it stands for others; not wider than it is long.
  let wide = min(shore_num(o + 6u) * shore_num(o + 8u) * f32(boughs) / f32(shown), 0.9 * length(along));
  let hang = shore_num(o + 7u) * wide / max(shore_num(o + 6u), 1e-6);
  let right = select(-1.0, 1.0, i % 6u > 2u);
  let k = i % 3u;
  var p = root;
  if (k == 1u) { p = tip; }
  if (k == 2u) { p = root + 0.1 * along + side * (right * wide) - vec3f(0.0, 0.0, min(hang, 0.8 * wide)); }
  var n = normalize(cross(along, side * right * wide + 0.1 * along - vec3f(0.0, 0.0, min(hang, 0.8 * wide))) * right);
  if (n.z < 0.0) { n = -n; }
  let scale = vec3f(one.wide, one.wide, one.tall);
  p *= scale;
  n = normalize(n / scale);
  let col = sqrt(clamp(one.sent * shore_num(o + 9u) * select(0.85, 1.12, k == 1u), vec3f(0.0), vec3f(1.0)));
  return Vertex(one.at + vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z) + vec3f(one.lean.xy * p.z, 0.0), vec3f(c * n.x - s * n.y, s * n.x + c * n.y, n.z), col.rg, 1u, col.b, clamp(p.z / one.tall, 0.0, 1.0));
}
fn shore_wood_matter(it: Head, h: Hit, fp: f32) -> Matter {
  var c = vec3f(h.uv, h.edge);
  c *= c;
  let n = normalize(h.n);
  let sum = c.r + c.g + c.b;
  let over = max(sum, 1.0);
  if (h.part == 0u) { return Matter(SHORE_SOLID, vec4f(c, max(1.0 - sum, 0.0)) / over, n, 0.5, 0.0, over, 1.0, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0)); }
  // Trees stand close: low down their neighbours take most of the sky (an estimate; the old picture followed the light itself).
  return Matter(SHORE_LEAF, vec4f(c, max(1.0 - sum, 0.0)) / over, n, 0.3, 0.0, over, mix(0.3, 1.0, h.own), 0.0, NO_ROW, 0.0, SHORE_THICK, NO_ROW, vec2f(0.0));
}

// Broken stones, many to a thing. STONE_PLANES and STONE_BITES come from shape.ts.
const STONE_FACES = 12u;
const STONE_HOLLOWS = 6u;

struct StoneWay { r: f32, n: vec3f }
// How far the body of a shape reaches in a direction, by its planes and the bites out of it. Twin: plainWay.
fn stone_way(shape: u32, d: vec3f) -> StoneWay {
  var o = StoneWay(9.0, d);
  for (var i = 0u; i < STONE_FACES; i++) {
    let p = STONE_PLANES[shape * STONE_FACES + i];
    let c = dot(p.xyz, d);
    if (c > 1e-3 && p.w / c < o.r) { o = StoneWay(p.w / c, p.xyz); }
  }
  for (var i = 0u; i < STONE_HOLLOWS; i++) {
    let b = STONE_BITES[shape * STONE_HOLLOWS + i];
    let m = dot(b.xyz, d);
    let q = m * m - dot(b.xyz, b.xyz) + b.w * b.w;
    if (b.w > 0.0 && m > 0.0 && q > 0.0) {
      let l = m - sqrt(q);
      if (l < o.r) { o = StoneWay(l, normalize(b.xyz - d * l)); }
    }
  }
  return o;
}

fn loose_stones_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let all = loose_stones_read(it.row);
  let one = loose_stones_piece_read(piece);
  let shape = one.shape & 7u;
  let own = f32(one.shape >> 8u) / 255.0;
  // Towards the end of their reach stones sink away one by one, each at a distance of its own: none is seen to come or go.
  let middle = it.at + it.x * one.at.x + it.y * one.at.y + it.z * one.at.z;
  let end = all.reach * (0.6 + 0.4 * own);
  let size = one.size * clamp((end - length(middle)) / (0.2 * end), 0.0, 1.0);
  var p: vec3f;
  var n: vec3f;
  var edge = 0.0;
  if (it.level < 2u) {
    let d = ball_corner(v, select(4u, 2u, it.level == 0u));
    let way = stone_way(shape, d);
    p = d * way.r * select(1.0, 1.06, it.level == 0u);
    n = way.n;
  } else {
    let points = select(10242u, 1442u, it.level == 2u);
    let o = it.made + (shape * points + v) * 5u;
    p = vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u]));
    n = unfolded(unpack2x16snorm(pool[o + 3u]));
    edge = bitcast<f32>(pool[o + 4u]);
  }
  return Vertex(one.at + turned(p * size, one.turn), turned(n, one.turn), vec2f(0.0), (piece - it.pieces) / PIECE_WORDS, edge, own);
}

fn loose_stones_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let one = loose_stones_piece_read(it.pieces + h.part * PIECE_WORDS);
  let back = vec4f(-one.turn.xyz, one.turn.w);
  // As the stone was before it came to lie: its pattern goes with it.
  var m = mat_at(loose_stones_read(it.row).mat, turned(h.p - one.at, back), normalize(turned(h.n, back)), fp, Cause(h.edge, h.own, dot(h.n, it.up), h.own));
  m.n = turned(m.n, one.turn);
  m.shade *= 0.75 + 0.5 * h.own;
  return m;
}

// source: OURS, eight blades of this size cover as much as the leaves of a full fern, 0.378 square metres in the mean of its four forms (tests/unit/kinds/life/fern/levels.test.ts)
const FERN_FAR = 0.773;
fn fern_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = fern_piece_read(piece);
  let own = f32(one.form >> 8u) / 255.0;
  let middle = it.at + it.x * one.at.x + it.y * one.at.y + it.z * one.at.z;
  let size = one.size * arrived(it, middle, one.size, fern_read(it.row).seen, own);
  if (it.level == 0u) {
    let k = v / 3u;
    let a = 2.399963 * f32(k) + 6.2831853 * own;
    let out = vec3f(cos(a), sin(a), 0.0);
    let side = vec3f(-out.y, out.x, 0.0);
    let blade = array<vec3f, 3>(out * 0.04 - side * 0.02, out * 0.36 + side * 0.13 + vec3f(0.0, 0.0, 0.34), out * 0.6 - side * 0.05 + vec3f(0.0, 0.0, 0.22));
    let n = normalize(cross(blade[1] - blade[0], blade[2] - blade[0]));
    let p = FERN_FAR * blade[v % 3u];
    return Vertex(one.at + herb_swayed(turned(p * size, one.turn), one.at, 0.4 * size), turned(select(-n, n, n.z > 0.0), one.turn), vec2f(0.5), 1u, clamp(p.z / 0.3, 0.2, 1.0), own);
  }
  let g = flora_bunch(it.made, one.form & 255u, v);
  corner_blade = g.blade;
  return Vertex(one.at + herb_swayed(turned(g.p * size, one.turn), one.at, 0.4 * size), turned(g.n, one.turn), g.four.zw, select(1u, 0u, g.four.x > 0.5), clamp(g.p.z / 0.3, 0.2, 1.0), clamp(own * 0.5 + g.four.y * 0.5, 0.0, 1.0));
}

fn fern_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let row = fern_read(it.row);
  let n = normalize(h.n);
  var m = mat_at(select(row.stalk, row.blade, h.part == 1u), h.p, n, fp, Cause(0.0, h.own, dot(n, it.up), 0.2));
  if (h.part == 1u && it.level > 0u) {
    // source: living-ground/plants.ts mats dark, four veins and no spots
    let shown = leaf_shown(corner_span);
    leaf_marks = leaf_marked(1u, 4.0, 0.0, corner_blade, h.p, shown);
    m.n = leaf_quilted(m.n, corner_blade, shown);
  }
  m.shade *= 0.8 + 0.4 * h.own;
  m.open *= 0.3 + 0.7 * h.edge;
  return m;
}

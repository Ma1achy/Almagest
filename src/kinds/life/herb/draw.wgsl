fn herb_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = herb_piece_read(piece);
  let row = herb_read(it.row);
  let own = f32((one.form >> 8u) & 255u) / 255.0;
  corner_sky = f32((one.form >> 16u) & 255u) / 255.0;
  let middle = it.at + it.x * one.at.x + it.y * one.at.y + it.z * one.at.z;
  let far = length(middle);
  let near = select(1.0, smoothstep(0.75, 1.0, far / max(row.begins, 0.01)), row.begins > 0.0);
  let size = one.size * near * arrived(it, middle, abs(row.high) * one.size, row.seen, own);
  if (it.level == 0u) {
    let k = v / 3u;
    let a = 2.399963 * f32(k) + 6.2831853 * own;
    let out = vec3f(cos(a), sin(a), 0.0);
    let side = vec3f(-out.y, out.x, 0.0);
    let flower = k >= 5u && row.flower > 0u;
    let w = row.across * select(0.16, 0.3, flower);
    let foot = select(0.0, 0.7, flower) * row.high;
    let top = row.high * select(0.62 + 0.05 * f32(k), 0.98, flower);
    let p = array<vec3f, 3>(out * 0.25 * row.across - side * w + vec3f(0.0, 0.0, foot), out * 0.3 * row.across + side * w + vec3f(0.0, 0.0, foot), out * 0.5 * row.across + vec3f(0.0, 0.0, top))[v % 3u];
    return Vertex(herb_blown(one.at, turned(p * size, one.turn), row.high * size), turned(normalize(out + vec3f(0.0, 0.0, 0.6)), one.turn), vec2f(0.0, 0.5), select(0u, row.flower, flower), clamp(select(0.4 + p.z / max(row.high, 0.01), 0.8, row.high < 0.0), 0.0, 1.0), own);
  }
  let g = flora_bunch(it.made, one.form & 255u, v);
  corner_blade = g.blade;
  return Vertex(herb_blown(one.at, turned(g.p * size, one.turn), row.high * size), turned(g.n, one.turn), vec2f(g.four.z, g.four.y), u32(g.four.x * 255.0 + 0.5), g.four.w, own);
}

fn herb_blown(rootM: vec3f, p: vec3f, highM: f32) -> vec3f { return rootM + herb_swayed(p, rootM, highM); }

fn herb_matter(it: Head, h: Hit, fp: f32) -> Matter {
  under_leaves = true;
  let row = herb_read(it.row);
  let n = normalize(h.n);
  let bare = array<u32, 4>(row.a, row.b, row.c, row.d)[min(h.part, 3u)];
  let gone = array<u32, 4>(row.a2, row.b2, row.c2, row.d2)[min(h.part, 3u)];
  var m = mat_mixed(vec4u(bare, gone, NO_ROW, NO_ROW), vec4f(1.0 - h.uv.x, h.uv.x, 0.0, 0.0), h.p, n, fp, Cause(0.0, h.own, dot(n, it.up), 0.2));
  if (it.level > 0u) {
    let pattern = (pool[it.made + 7u] >> (8u * min(h.part, 3u))) & 255u;
    let vein = pattern & 7u;
    let shown = leaf_shown(corner_span);
    leaf_marks = leaf_marked(vein, f32(pattern >> 3u), 0.0, corner_blade, h.p, shown);
    if (vein == 4u) { m.n = leaf_crumpled(m.n, corner_blade, shown * f32(pattern >> 3u)); }
    else if (vein > 0u) { m.n = leaf_quilted(m.n, corner_blade, shown); }
  }
  m.shade *= 2.0 * h.uv.y * (0.86 + 0.28 * h.own);
  m.open *= 0.35 + 0.65 * h.edge;
  return m;
}

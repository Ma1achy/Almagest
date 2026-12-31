fn herb_wide(one: herb_piece_Row, p: vec3f) -> vec3f { return vec3f(p.xy * (1.0 + f32(one.form >> 24u) / 16.0), p.z); }
fn herb_facing(one: herb_piece_Row, n: vec3f) -> vec3f { return turned(normalize(vec3f(n.xy, n.z * (1.0 + f32(one.form >> 24u) / 16.0))), one.turn); }
fn herb_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = herb_piece_read(piece);
  let row = herb_read(it.row);
  let own = f32((one.form >> 8u) & 255u) / 255.0;
  corner_sky = f32((one.form >> 16u) & 255u) / 255.0;
  let middle = it.at + it.x * one.at.x + it.y * one.at.y + it.z * one.at.z;
  let far = length(middle);
  let near = select(1.0, smoothstep(0.75, 1.0, far / max(row.begins, 0.01)), row.begins > 0.0);
  let size = one.size * near * arrived(it, middle, abs(row.high) * one.size, row.seen, own);
  if (it.level < HERB_FIRST && HERB_BLADES[it.level] > 8u) { return herb_clump(it, one, row, v, size, own); }
  if (it.level < HERB_FIRST) {
    let k = v / 3u;
    let a = 2.399963 * f32(k) + 6.2831853 * own;
    let out = vec3f(cos(a), sin(a), 0.0);
    let side = vec3f(-out.y, out.x, 0.0);
    let flower = k >= 5u && row.flower > 0u;
    let foot = vec2f(0.2 * row.tip, select(0.0, 0.7, flower) * row.high);
    let top = vec2f(row.tip, row.high * select(0.62 + 0.05 * f32(k), 0.98, flower));
    let long = max(length(top - foot), 1e-3);
    let w = min(0.125 * select(row.leaf_m2, row.bloom_m2, flower) / long, sqrt(max(row.reach * row.reach - dot(foot, foot), 0.0)));
    let p = array<vec3f, 3>(out * foot.x - side * w + vec3f(0.0, 0.0, foot.y), out * foot.x + side * w + vec3f(0.0, 0.0, foot.y), out * top.x + vec3f(0.0, 0.0, top.y))[v % 3u];
    let lies = (top.x - foot.x) / long;
    return Vertex(herb_blown(one.at, turned(herb_wide(one, p) * size, one.turn), row.high * size), herb_facing(one, out * (1.0 - lies) + vec3f(0.0, 0.0, 0.6 + lies)), vec2f(0.0, 0.5), select(row.leaf, row.flower - 1u, flower), clamp(select(0.4 + p.z / max(row.high, 0.01), 0.8, row.high < 0.0), 0.0, 1.0), own);
  }
  let g = flora_bunch(it.made, one.form & 255u, v);
  corner_blade = g.blade;
  return Vertex(herb_blown(one.at, turned(herb_wide(one, g.p) * size, one.turn), row.high * size), herb_facing(one, g.n), vec2f(g.four.z, g.four.y), u32(g.four.x * 255.0 + 0.5), g.four.w, own);
}

// source: OURS, a plant without a mesh: leaves of its own leaf area along stems that lean from its foot to its reach, and its flowers as rosettes of eight petals at their heads
const HERB_HEADS = 3u;
fn herb_clump(it: Head, one: herb_piece_Row, row: herb_Row, v: u32, size: f32, own: f32) -> Vertex {
  let blades = HERB_BLADES[it.level];
  let leaves = blades / 2u;
  let k = v / 6u;
  let blooms = select(0u, 3u * leaves / 8u, row.flower > 0u);
  let lot = fract(vec4f(0.8566749, 0.7338919, 0.6287067, 0.5385973) * f32(k + 1u) + own * vec4f(3.17, 5.71, 7.31, 1.93));
  let flower = k < blooms;
  let stem = select(k, k % HERB_HEADS, flower);
  let a = 2.399963 * f32(stem) + 6.2831853 * own;
  let away = vec3f(cos(a), sin(a), 0.0);
  let grows = select(0.35 + 0.65 * sqrt(lot.x), 0.85 + 0.13 * fract(0.618 * f32(stem) + own), flower);
  let lean = select(sqrt(lot.y), 0.6, flower);
  let foot = away * 0.2 * row.tip * lot.z;
  let head = away * row.tip * lean + vec3f(0.0, 0.0, grows * row.high);
  let area = select(row.leaf_m2 / f32(leaves), row.bloom_m2 / f32(leaves), flower);
  let long = min(sqrt(2.0 * area * select(row.slender, 1.6, flower)), length(head - foot));
  let slender = long * long / (2.0 * max(area, 1e-9));
  let rises = normalize(head - foot + vec3f(0.0, 0.0, 1e-4));
  let b = select(6.2831853 * lot.w, 0.7853982 * f32(k / HERB_HEADS), flower);
  let turned_out = vec3f(cos(b), sin(b), 0.0);
  let along = normalize(select(mix(rises, turned_out, 0.35 * (1.0 - clamp(row.slender / 14.0, 0.0, 1.0)) + 0.1), turned_out + vec3f(0.0, 0.0, 0.35), flower));
  let side = normalize(cross(vec3f(0.0, 0.0, 1.0) + 0.6 * (2.0 * lot.xyz - 1.0), along) + vec3f(0.001, 0.002, 0.0));
  let up = cross(along, side);
  let starts = select(mix(foot, head, lot.w * max(0.0, 1.0 - long / max(length(head - foot), 1e-4))), head, flower);
  let q = sqrt(area) * flora_leaf(v % 6u, slender);
  let p = starts + up * q.x + side * q.y + along * q.z;
  let n = normalize(up + vec3f(0.0, 0.0, 0.2));
  return Vertex(herb_blown(one.at, turned(herb_wide(one, p) * size, one.turn), row.high * size), herb_facing(one, select(-n, n, n.z > 0.0)), vec2f(0.0, 0.5), select(row.leaf, row.flower - 1u, flower), clamp(select(0.4 + p.z / max(row.high, 0.01), 0.8, row.high < 0.0), 0.0, 1.0), own);
}

fn herb_blown(rootM: vec3f, p: vec3f, highM: f32) -> vec3f { return rootM + herb_swayed(p, rootM, highM); }

fn herb_matter(it: Head, h: Hit, fp: f32) -> Matter {
  under_leaves = true;
  let row = herb_read(it.row);
  let n = normalize(h.n);
  let bare = array<u32, 4>(row.a, row.b, row.c, row.d)[min(h.part, 3u)];
  let gone = array<u32, 4>(row.a2, row.b2, row.c2, row.d2)[min(h.part, 3u)];
  var m = mat_mixed(vec4u(bare, gone, NO_ROW, NO_ROW), vec4f(1.0 - h.uv.x, h.uv.x, 0.0, 0.0), h.p, n, fp, Cause(0.0, h.own, dot(n, it.up), 0.2));
  if (it.level >= HERB_FIRST) {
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

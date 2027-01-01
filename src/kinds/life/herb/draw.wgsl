fn herb_for(one: herb_piece_Row) -> f32 { return 1.0 + f32(one.form >> 24u) / 16.0; }
fn herb_wide(one: herb_piece_Row, p: vec3f) -> vec3f { return vec3f(p.xy * herb_for(one), p.z); }
fn herb_facing(one: herb_piece_Row, n: vec3f) -> vec3f { return turned(vec3f(n.xy, n.z * herb_for(one)), one.turn); }
fn herb_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = herb_piece_read(piece);
  let row = herb_read(it.row);
  let own = f32((one.form >> 8u) & 255u) / 255.0;
  corner_sky = f32((one.form >> 16u) & 255u) / 255.0;
  let middle = it.at + it.x * one.at.x + it.y * one.at.y + it.z * one.at.z;
  let far = length(middle);
  let size = one.size * herb_stands(far, row.begins, row.ends, own) * arrived(it, middle, abs(row.high) * one.size, row.seen, own);
  if (it.level < HERB_BARE) { return herb_clump(it, one, row, v, size, own); }
  if (it.level < HERB_FIRST) { return herb_strokes(it, one, row, v, size, own); }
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


fn herb_strokes(it: Head, one: herb_piece_Row, row: herb_Row, v: u32, size: f32, own: f32) -> Vertex {
  let form = one.form & 255u;
  let count = pool[it.made];
  let areas = it.made + STROKE_HEAD;
  let means = areas + 24u * pool[it.made + 1u];
  let o = means + 12u * (1u + LIES_WORDS) + (form * count + v / 6u) * STROKE_WORDS;
  let a = unpack2x16float(pool[o]);
  let b = pool[o + 1u];
  let ways = unpack4x8snorm(pool[o + 2u]);
  let along = unfolded(ways.xy);
  let lit = unfolded(ways.zw);
  let sheet = normalize(lit - dot(lit, along) * along + 1e-4 * vec3f(along.y, along.z, -along.x));
  let told = unpack4x8unorm(pool[o + 3u]);
  let stuff = pool[o + 3u] & 3u;
  let shown = 0.5 * f32(HERB_BLADES[it.level]);
  let alone = clamp(shown / STROKES_ALONE, 0.0, 1.0);
  let four = mix(unpack4x8unorm(pool[means + 4u * form + stuff]), told, alone);
  let longest = STROKE_LONG.x * pow(STROKE_LONG.y / STROKE_LONG.x, f32((b >> 24u) & 127u) / STROKE_LONG.z);
  let thin = STROKE_THIN.x * pow(STROKE_THIN.y / STROKE_THIN.x, f32((b >> 16u) & 255u) / STROKE_THIN.z);
  let sized = areas + 8u * (form * pool[it.made + 1u] + STROKE_STEP[it.level]) + stuff;
  let sight = -normalize(it.at + it.x * one.at.x + it.y * one.at.y + it.z * one.at.z);
  let eye = turned(vec3f(dot(it.x, sight), dot(it.y, sight), dot(it.z, sight)), vec4f(-one.turn.xyz, one.turn.w));
  var area = f32((pool[o + 3u] >> 2u) & 63u) / 63.0 * mix(bitcast<f32>(pool[sized]), bitcast<f32>(pool[sized + 4u]), eye.z * eye.z);
  let few = alone < 1.0;
  let skin = means + 12u + LIES_WORDS * (4u * form + stuff);
  let first = (255.0 * unpack4x8unorm(pool[skin]) - 127.5) / 127.5;
  let last = (255.0 * unpack4x8unorm(pool[skin + 1u]) - 127.5) / 127.5;
  let turns = (255.0 * unpack4x8unorm(pool[skin + 2u]).xy - 127.5) / 127.5;
  let rises = mix(turns.x, turns.y, clamp((eye.z - EYES_AT.x) / (EYES_AT.y - EYES_AT.x), 0.0, 1.0)) * (1.0 - eye.z * eye.z);
  let even = first.xyz;
  let off = vec3f(first.w, last.xy);
  let leans = exp2(4.0 * last.zw);
  if (few) { area *= sqrt(3.0) * max(0.05, sqrt(max(0.0, dot(eye, herb_lies_to(even, off, eye))))); }
  let slender = min(thin, max(STROKE_WIDE, longest * longest / (2.0 * area)));
  let round = few || (b >> 31u) == 1u;
  let across = cross(eye, along);
  let side = select(cross(sheet, along), normalize(across + vec3f(0.0, 1e-6, 0.0)), round && length(across) > 1e-3);
  let faces = select(sheet, cross(along, side), round);
  let leaf = flora_leaf(v % 6u, slender);
  let q = sqrt(area) * (leaf - vec3f(0.0, 0.0, 0.5 * sqrt(2.0 * slender)));
  corner_cover = vec2f(select(1.0, STROKE_SHARE, few), fract(0.6180340 * f32(v / 6u) + own));
  corner_blade = size * q.yz;
  let p = vec3f(a + herb_among(v / 6u, own, herb_for(one), row.tip), unpack2x16float(b).x) + faces * q.x + side * q.y * herb_for(one) + along * q.z;
  let own_way = select(lit, normalize(leans.y * faces + sign(leaf.y) * side), round);
  let n = select(normalize(own_way + 1e-4 * faces), herb_even(even, off, eye, side, vec2f(sign(leaf.y), 2.0 * leaf.z / sqrt(2.0 * slender) - 1.0), leans.x) + vec3f(0.0, 0.0, rises), few);
  return Vertex(herb_blown(one.at, turned(p * size, one.turn), row.high * size), turned(n, one.turn), four.zy, stuff, four.w, own);
}

fn herb_blown(rootM: vec3f, p: vec3f, highM: f32) -> vec3f { return rootM + herb_swayed(p, rootM, highM); }

fn herb_matter(it: Head, h: Hit, fp: f32) -> Matter {
  under_leaves = true;
  let row = herb_read(it.row);
  let n = normalize(h.n);
  let bare = array<u32, 4>(row.a, row.b, row.c, row.d)[min(h.part, 3u)];
  let gone = array<u32, 4>(row.a2, row.b2, row.c2, row.d2)[min(h.part, 3u)];
  var m = mat_mixed(vec4u(bare, gone, NO_ROW, NO_ROW), vec4f(1.0 - h.uv.x, h.uv.x, 0.0, 0.0), h.p, n, fp, Cause(0.0, h.own, dot(n, it.up), 0.2));
  if (it.level >= HERB_BARE) {
    let pattern = (pool[it.made + select(2u, 7u, it.level >= HERB_FIRST)] >> (8u * min(h.part, 3u))) & 255u;
    let vein = pattern & 7u;
    let shown = select(0.0, leaf_shown(corner_span), it.level >= HERB_FIRST);
    leaf_marks = leaf_marked(vein, f32(pattern >> 3u), 0.0, corner_blade, h.p, shown);
    if (vein == 4u) { m.n = leaf_crumpled(m.n, corner_blade, shown * f32(pattern >> 3u)); }
    else if (vein > 0u) { m.n = leaf_quilted(m.n, corner_blade, shown); }
  }
  m.shade *= 2.0 * h.uv.y * (0.86 + 0.28 * h.own);
  m.open *= 0.35 + 0.65 * h.edge;
  return m;
}

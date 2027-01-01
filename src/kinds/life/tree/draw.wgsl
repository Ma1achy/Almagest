fn tree_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let tree = tree_read(it.row);
  let size = tree.size * arrived(it, it.at, 10.0, select(1e9, tree.seen, tree.log > 0.5), tree.own);
  let gone = select(smoothstep(0.75 * tree.seen, tree.seen, length(it.at)), 0.0, tree.log > 0.5);
  if (it.level < TREE_FIRST && it.level >= TREE_BARE) { return tree_boughs(it, tree, v, size, 1.0 - gone); }
  if (it.level < TREE_FIRST && it.mesh == 0u) {
    let k = v % 6u;
    let side = f32(v / 6u % 4u) + select(0.0, 1.0, k == 1u || k == 2u || k == 4u);
    let high = select(0.0, 1.0, k == 2u || k == 4u || k == 5u);
    let a = 1.5707963 * side + 0.785;
    let way = vec3f(cos(a), sin(a), 0.0);
    corner_sky = tree_sky(tree.open, tree.crown, tree.log, high * 0.75 * tree.crown.z);
    return Vertex(tree_blown(tree, size * (way * tree.thick * mix(1.2, 0.35, high) + vec3f(0.0, 0.0, high * 0.75 * tree.crown.z))), way, tree.bark.yz, 0u, tree.bark.x, 0.5);
  }
  if (it.level < TREE_FIRST) {
    let sprays = TREE_SPRAYS[it.level];
    let spray = flora_clump(v / 6u, sprays, tree.own);
    let leaf = flora_leaf(v % 6u, 1.6);
    let q = select(flora_spray(v % 6u, spray.outline), leaf - vec3f(0.0, 0.0, 0.9), sprays > CROWN_BOUGHS);
    let half = 0.5 * (tree.crown.z - tree.crown.y);
    let middle = vec3f(0.85 * tree.crown.x * spray.at.xy, tree.crown.y + half * (1.0 + 0.85 * spray.at.z));
    // source: OURS, sprays enough to lay the crown's own ground four times over
    let side = sqrt(4.0 * 3.14159265 / f32(sprays)) * tree.crown.x * far_stays(f32(v / 6u), tree.own, 1.0 - gone);
    return Vertex(tree_blown(tree, size * (middle + side * (spray.up * q.x + cross(spray.along, spray.up) * q.y + spray.along * q.z))), spray.up, vec2f(0.5), 1u, spray.deep, 0.6 * spray.tone + 0.25);
  }
  if (it.mesh == 0u) {
    let c = flora_corner(it.made + 6u * v);
    corner_sky = tree_sky(tree.open, tree.crown, tree.log, c.p.z);
    return Vertex(tree_blown(tree, size * c.p), c.n, c.four.yz, 0u, c.four.x, tree.own);
  }
  let bunch = tree_piece_read(piece).number;
  let g = flora_bunch(it.made, bunch, v);
  corner_blade = g.blade;
  let shoot = f32(bunch * pool[it.made + 1u] + v / pool[it.made]);
  let stays = far_stays(shoot, tree.own, 1.0 - gone);
  let lot = fract(0.754877666 * f32(v / 3u) + 0.569840291 * shoot + tree.own);
  let left = unpack2x16float(pool[it.made + 6u]);
  let part = select(select(1u, 3u, g.four.x > 0.1), 2u, g.four.x > 0.5);
  let stood = select(part, select(select(1u, 3u, lot < left.x + left.y), 2u, lot < left.x), part == 1u);
  return Vertex(tree_blown(tree, size * mix(g.mid, g.p, stays)), g.n, g.four.zw, stood, g.lit, clamp(g.tone * 0.6 + g.four.y * 0.5, 0.0, 1.0));
}

fn tree_mark(it: Head, number: u32) -> vec4f {
  let o = it.made + BOUGH_HEAD + MARK_WORDS * number;
  return vec4f(unpack2x16float(pool[o]), unpack2x16float(pool[o + 1u]));
}
fn tree_boughs(it: Head, tree: tree_Row, v: u32, size: f32, kept: f32) -> Vertex {
  let marks = pool[it.made];
  if (it.mesh == 0u) {
    let limb = v / (6u * LIMB_SIDES);
    if (limb >= pool[it.made + 1u]) { return Vertex(vec3f(0.0), vec3f(0.0, 0.0, 1.0), vec2f(0.0), 0u, 0.0, 0.5); }
    let o = it.made + BOUGH_HEAD + MARK_WORDS * marks + LIMB_WORDS * limb;
    let a = vec4f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u]), bitcast<f32>(pool[o + 3u]));
    let b = vec4f(bitcast<f32>(pool[o + 4u]), bitcast<f32>(pool[o + 5u]), bitcast<f32>(pool[o + 6u]), bitcast<f32>(pool[o + 7u]));
    let corner = tree_limb_corner(a, b, unfolded(unpack2x16snorm(pool[o + 8u])), unfolded(unpack2x16snorm(pool[o + 9u])), v % (6u * LIMB_SIDES));
    corner_sky = tree_sky(tree.open, tree.crown, tree.log, corner[0].z);
    return Vertex(tree_blown(tree, size * corner[0]), corner[1], tree.bark.yz, 0u, tree.bark.x, 0.5);
  }
  let number = v / 6u;
  let sprays = TREE_SPRAYS[it.level];
  if (marks == 0u) { return Vertex(vec3f(0.0), vec3f(0.0, 0.0, 1.0), vec2f(0.5), 1u, 0.0, 0.5); }
  let mark = tree_mark(it, number % marks);
  let held = vec4f(bitcast<f32>(pool[it.made + 2u]), bitcast<f32>(pool[it.made + 3u]), bitcast<f32>(pool[it.made + 8u]), bitcast<f32>(pool[it.made + 9u]));
  let sideM = sqrt(bitcast<f32>(pool[it.made + 4u]) / f32(sprays)) * bitcast<f32>(pool[it.made + 10u + TREE_STEP[it.level]]) * far_stays(f32(number), tree.own, kept);
  let corner = tree_spray_corner(mark, number, marks, v % 6u, tree.own, tree.crown, held, bitcast<f32>(pool[it.made + BOUGH_HEAD - 1u]), sideM);
  return Vertex(tree_blown(tree, size * corner[0].xyz), corner[1].xyz, vec2f(0.5), u32(corner[0].w), clamp(0.15 + 0.85 * mark.w * mark.w, 0.0, 1.0), corner[1].w);
}

fn tree_blown(tree: tree_Row, p: vec3f) -> vec3f { return tree_swayed(p, select(tree.crown.z * tree.size, 0.0, tree.log > 0.5), tree.thick * tree.size); }

fn tree_sky(open: f32, crown: vec3f, log: f32, high: f32) -> f32 { return select(mix(open, 1.0, smoothstep(crown.y, crown.z, high)), open, log > 0.5); }

fn silica_foot(risesM: f32, highM: f32) -> f32 { return f32(risesM > 0.0) * (1.0 - smoothstep(0.23 * risesM, risesM + 1e-6, highM)); }

fn tree_matter(it: Head, h: Hit, fp: f32) -> Matter {
  under_leaves = true;
  let tree = tree_read(it.row);
  let n = normalize(h.n);
  let p = h.p / tree.size;
  let up = dot(n, it.up);
  if (h.part > 0u) {
    var m = mat_at(array<u32, 3>(tree.leaf, tree.twig, tree.tip)[min(h.part - 1u, 2u)], p, n, fp, Cause(0.0, h.own, up, 0.2));
    if (h.part == 2u) { return m; }
    if (h.part == 1u) {
      let shown = select(0.0, leaf_shown(corner_span), it.level > TREE_FIRST + 2u);
      leaf_marks = leaf_marked(u32(tree.veins.x), tree.veins.y, tree.veins.z, corner_blade, h.p + 31.0 * tree.own, shown);
      m.n = leaf_quilted(m.n, corner_blade, shown);
    }
    m.shade *= 0.8 + 0.4 * h.own;
    m.open *= 0.25 + 0.75 * h.edge;
    return m;
  }
  // source: living-ground snagMatter, silica dries on the trunk as high as the wood draws the water, thinning towards its edge
  let wet = silica_foot(tree.silica, h.p.z + 0.3 * tree.silica * (h.edge - 0.5));
  let crust = max(h.uv.x * (1.0 - h.uv.y) * f32(tree.silica <= 0.0), 0.97 * wet);
  let moss = h.uv.y * (1.0 - wet);
  let bare = 1.0 - moss - crust;
  var m = mat_mixed(vec4u(tree.ridge, tree.furrow, tree.crust, tree.moss), vec4f(bare * (1.0 - h.edge), bare * h.edge, crust, moss), p, n, fp, Cause(h.edge, h.own, up, 0.6));
  m.open *= 1.0 - 0.6 * h.edge;
  return m;
}

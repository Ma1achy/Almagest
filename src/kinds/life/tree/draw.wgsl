fn tree_stood(it: Head, piece: u32, v: u32) -> Vertex {
  let tree = tree_read(it.row);
  let size = tree.size * arrived(it.at, select(1e9, tree.seen, tree.log > 0.5), tree.own);
  let gone = select(smoothstep(0.75 * tree.seen, tree.seen, length(it.at)), 0.0, tree.log > 0.5);
  if (it.level < TREE_FIRST && it.level >= TREE_BARE) { return tree_boughs(it, tree, v, size, 1.0 - gone); }
  if (it.level < TREE_FIRST && it.mesh == 0u) {
    let k = v % 6u;
    let side = f32(v / 6u % 4u) + select(0.0, 1.0, k == 1u || k == 2u || k == 4u);
    let high = select(0.0, 1.0, k == 2u || k == 4u || k == 5u);
    let a = 1.5707963 * side + 0.785;
    let way = vec3f(cos(a), sin(a), 0.0);
    corner_sky = tree_sky(tree.open, tree.crown, tree.log, high * 0.75 * tree.crown.z);
    return Vertex(size * (way * tree.thick * mix(1.2, 0.35, high) + vec3f(0.0, 0.0, high * 0.75 * tree.crown.z)), way, tree.bark.yz, 0u, tree.bark.x, 0.5);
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
    return Vertex(size * (middle + side * (spray.up * q.x + cross(spray.along, spray.up) * q.y + spray.along * q.z)), spray.up, vec2f(0.5), 1u, spray.deep, 0.6 * spray.tone + 0.25);
  }
  if (it.mesh == 0u) {
    let c = flora_corner(it.made + 6u * v);
    corner_sky = tree_sky(tree.open, tree.crown, tree.log, c.p.z);
    return Vertex(size * c.p, c.n, c.four.yz, 0u, c.four.x, tree.own);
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
  return Vertex(size * mix(g.mid, g.p, stays), g.n, g.four.zw, stood, g.lit, clamp(g.tone * 0.6 + g.four.y * 0.5, 0.0, 1.0));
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
    return Vertex(size * corner[0], corner[1], tree.bark.yz, 0u, tree.bark.x, 0.5);
  }
  let number = v / 6u;
  let sprays = TREE_SPRAYS[it.level];
  if (marks == 0u) { return Vertex(vec3f(0.0), vec3f(0.0, 0.0, 1.0), vec2f(0.5), 1u, 0.0, 0.5); }
  let mark = tree_mark(it, number % marks);
  let axis = unfolded(unpack2x16snorm(pool[it.made + BOUGH_HEAD + MARK_WORDS * (number % marks) + 2u]));
  let faces = unfolded(unpack2x16snorm(pool[it.made + BOUGH_HEAD + MARK_WORDS * (number % marks) + 3u]));
  let grown = bitcast<f32>(pool[it.made + BOUGH_HEAD - 1u]) > 0.5;
  let held = vec4f(bitcast<f32>(pool[it.made + 2u]), bitcast<f32>(pool[it.made + 3u]), bitcast<f32>(pool[it.made + 8u]), bitcast<f32>(pool[it.made + 9u]));
  let sized = it.made + 10u + 2u * TREE_STEP[it.level];
  let high = dot(it.z, normalize(it.at + 0.5 * size * (tree.crown.y + tree.crown.z) * it.z));
  let sideM = sqrt(bitcast<f32>(pool[it.made + 4u]) / f32(sprays)) * mix(bitcast<f32>(pool[sized]), bitcast<f32>(pool[sized + 1u]), high * high);
  let headM = bitcast<f32>(pool[it.made + BOUGH_HEAD - 4u]);
  let share = bitcast<f32>(pool[it.made + BOUGH_HEAD - 2u]);
  let strewn = tree_strewn(headM, share, sideM);
  let corner = tree_spray_corner(mark, axis, faces, grown, number, marks, v % 6u, tree.own, tree.crown, vec4f(held.xyz, select(held.w, 0.0, strewn)), bitcast<f32>(pool[it.made + BOUGH_HEAD - 3u]), select(headM, 0.0, strewn), share, sideM * far_stays(f32(number), tree.own, kept));
  // source: Roberts (2018), lots of the golden ratio lie evenly over neighbours in number
  corner_cover = vec2f(min(1.0, share * corner[2].z), fract(0.6180340 * f32(number) + tree.own));
  // source: tree_matter below, a leaf is 0.8 and 0.4 of its tone as bright as its kind
  let lit = bitcast<f32>(pool[it.made + BOUGH_HEAD - 4u - STEPS_TOLD + TREE_STEP[it.level]]);
  let tone = 2.5 * (lit * (0.8 + 0.4 * corner[1].w) - 0.8);
  let open = mark.w - select(0.0, 2.0, mark.w > 1.5);
  corner_blade = size * corner[2].xy;
  return Vertex(size * corner[0].xyz, corner[1].xyz, vec2f(0.5), select(u32(corner[0].w), 4u, strewn && held.w > 0.0 && corner[0].w == 1.0), select(clamp(0.15 + 0.85 * open * open, 0.0, 1.0), open, grown), tone);
}

// source: OURS, the wind is asked in one place for every form of a tree, or its program would lay it out once for each
fn tree_pose(it: Head, piece: u32, v: u32) -> Vertex {
  var corner = tree_stood(it, piece, v);
  corner.p = tree_blown(tree_read(it.row), corner.p);
  return corner;
}

fn tree_blown(tree: tree_Row, p: vec3f) -> vec3f { return tree_swayed(p, select(tree.crown.z * tree.size, 0.0, tree.log > 0.5), tree.thick * tree.size); }

fn tree_sky(open: f32, crown: vec3f, log: f32, high: f32) -> f32 { return select(mix(open, 1.0, smoothstep(crown.y, crown.z, high)), open, log > 0.5); }

fn silica_foot(risesM: f32, highM: f32) -> f32 { return f32(risesM > 0.0) * (1.0 - smoothstep(0.23 * risesM, risesM + 1e-6, highM)); }

// source: OURS, blossom that lies on its leaves is told one by one where a pixel is smaller, and by its share of the light where it is not
fn tree_strewn_share(it: Head, own: f32, fp: f32) -> f32 {
  let share = bitcast<f32>(pool[it.made + 9u]) / max(1e-3, 1.0 - bitcast<f32>(pool[it.made + 8u]));
  let headM = max(1e-3, bitcast<f32>(pool[it.made + BOUGH_HEAD - 4u]));
  let lot = cover_start(u32(own * 255.0) << 8u, corner_blade, headM, 0u);
  return mix(f32(lot < share), share, smoothstep(0.5, 1.5, fp / headM));
}

fn tree_matter(it: Head, h: Hit, fp: f32) -> Matter {
  under_leaves = true;
  let tree = tree_read(it.row);
  let n = normalize(h.n);
  let p = h.p / tree.size;
  let up = dot(n, it.up);
  if (h.part > 0u) {
    let strewn = h.part == 4u;
    let row = array<u32, 4>(tree.leaf, tree.twig, tree.tip, tree.leaf)[min(h.part - 1u, 3u)];
    var m: Matter;
    for (var top = 0u; top < select(1u, 2u, strewn); top++) {
      let one = mat_at(select(row, tree.tip, top == 1u), p, n, fp, Cause(0.0, h.own, up, 0.2));
      if (top == 0u) { m = one; } else { m = matter_over(m, one, tree_strewn_share(it, h.own, fp)); }
    }
    if (h.part == 2u) { return m; }
    if (h.part == 1u) {
      let shown = select(0.0, leaf_shown(corner_span), it.level > TREE_FIRST + 3u);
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

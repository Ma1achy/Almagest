// A tree: mesh 0 its wood, 1 its leaves in bunches, 2 the crown from afar. At level 0 wood and crown come from the row alone.
fn tree_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let tree = tree_read(it.row);
  // On the way into the far wood a tree gives up its blades one by one, and the far wood takes them on (../far-wood): the crown keeps its size. A log has no other form and sinks away.
  let size = tree.size * arrived(it, it.at, 10.0, select(1e9, tree.seen, tree.log > 0.5), tree.own);
  let gone = select(smoothstep(0.75 * tree.seen, tree.seen, length(it.at)), 0.0, tree.log > 0.5);
  if (it.level == 0u && it.mesh == 0u) {
    // A trunk of four sides, up into the crown.
    let k = v % 6u;
    let side = f32(v / 6u % 4u) + select(0.0, 1.0, k == 1u || k == 2u || k == 4u);
    let high = select(0.0, 1.0, k == 2u || k == 4u || k == 5u);
    let a = 1.5707963 * side + 0.785;
    let way = vec3f(cos(a), sin(a), 0.0);
    corner_sky = tree_sky(tree.open, tree.crown, tree.log, high * 0.75 * tree.crown.z);
    return Vertex(size * (way * tree.thick * mix(1.2, 0.35, high) + vary_place(vec3f(0.0, 0.0, high * 0.75 * tree.crown.z), tree.vary, tree.crown.x, tree.crown.z).xyz), way, vec2f(0.25, 0.0), 0u, 0.0, 0.5);
  }
  if (it.level == 0u) {
    if (gone > 0.5) { return Vertex(vec3f(0.0), vec3f(0.0, 0.0, 1.0), vec2f(0.5), 1u, 0.0, 0.5); }
    let d = ball_corner(v, 2u);
    let half = 0.5 * (tree.crown.z - tree.crown.y);
    let p = vec3f(0.85 * tree.crown.x * d.xy, tree.crown.y + half * (1.0 + 0.95 * d.z));
    return Vertex(size * vary_place(p, tree.vary, tree.crown.x, tree.crown.z).xyz, d, vec2f(0.5), 1u, clamp(0.55 + 0.35 * d.z, 0.0, 1.0), 0.5);
  }
  if (it.mesh == 0u) {
    let c = flora_corner(it.made + 5u * v);
    corner_sky = tree_sky(tree.open, tree.crown, tree.log, c.p.z);
    let put = vary_place(c.p, tree.vary, tree.crown.x, tree.crown.z);
    return Vertex(size * put.xyz, vary_turned(c.n, put.w), c.four.yz, 0u, c.four.x, tree.own);
  }
  let bunch = tree_piece_read(piece).number;
  let g = flora_bunch(it.made, bunch, v);
  let stays = far_stays(f32(bunch * pool[it.made + 1u] + v / pool[it.made]), tree.own, vary_density(tree.vary) * (1.0 - gone));
  // Twigs of a shoot are wood, its blades leaf: their corners never mix in one triangle.
  // A shoot goes with its bough, whole.
  let bough = vary_place(g.mid, tree.vary, tree.crown.x, tree.crown.z);
  return Vertex(size * (bough.xyz + stays * vary_turned(g.p - g.mid, bough.w)), vary_turned(g.n, bough.w), g.four.zw, select(select(1u, 3u, g.four.x > 0.1), 2u, g.four.x > 0.5), g.lit, clamp(g.tone * 0.6 + g.four.y * 0.5, 0.0, 1.0));
}

// Under its crown and its neighbours' a stem sees what the wood leaves open of the sky, more and more of it the higher up in the crown. Leaves have the depth of their own crown (tree_matter).
fn tree_sky(open: f32, crown: vec3f, log: f32, high: f32) -> f32 { return select(mix(open, 1.0, smoothstep(crown.y, crown.z, high)), open, log > 0.5); }

fn tree_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let tree = tree_read(it.row);
  let n = normalize(h.n);
  let p = h.p / tree.size;
  let up = dot(n, it.up);
  if (h.part == 1u) {
    var m = mat_at(tree.leaf, p, n, fp, Cause(0.0, h.own, up, 0.2));
    // Veins are paler; each leaf has its own tone; deep in the crown the others hide the sky.
    let rib = select(0.0, 1.0 - smoothstep(0.0, 0.08, abs(h.uv.x - 0.5)), it.level > 3u);
    m.shade *= (0.8 + 0.4 * h.own) * (1.0 + 0.3 * rib * clamp(1.0 - fp / 0.004, 0.0, 1.0));
    m.open *= 0.25 + 0.75 * h.edge;
    return m;
  }
  if (h.part == 3u) {
    var m = mat_at(tree.tip, p, n, fp, Cause(0.0, h.own, up, 0.2));
    m.shade *= 0.8 + 0.4 * h.own;
    m.open *= 0.25 + 0.75 * h.edge;
    return m;
  }
  if (h.part == 2u) { return mat_at(tree.twig, p, n, fp, Cause(0.0, h.own, up, 0.2)); }
  // How much of ridge, furrow, crust and moss is known from the stem's own rules (src/flora/bark.ts).
  let crust = h.uv.x * (1.0 - h.uv.y);
  let bare = 1.0 - h.uv.y - crust;
  var m = mat_mixed(vec4u(tree.ridge, tree.furrow, tree.crust, tree.moss), vec4f(bare * (1.0 - h.edge), bare * h.edge, crust, h.uv.y), p, n, fp, Cause(h.edge, h.own, up, 0.6));
  m.open *= 1.0 - 0.6 * h.edge;
  return m;
}

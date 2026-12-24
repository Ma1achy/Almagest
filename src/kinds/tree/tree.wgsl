// A tree is two things of this kind, its wood and its leaves (index.ts). At level 0 both come from the rows alone.
fn tree_any(k: u32, own: f32) -> f32 { return fract(sin(f32(k) * 12.9898 + own * 78.233) * 43758.547); }

fn tree_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let tree = tree_read(it.row);
  let one = tree_piece_read(piece);
  let size = tree.size * arrived(it, it.at, 10.0, tree.seen, tree.own);
  let number = (piece - it.pieces) / PIECE_WORDS;
  if (it.level == 0u) {
    if (tree.leafy < 0.5) {
      // A trunk of four sides, up into the crown.
      let k = v % 6u;
      let side = f32(v / 6u % 4u) + select(0.0, 1.0, k == 1u || k == 2u || k == 4u);
      let high = select(0.0, 1.0, k == 2u || k == 4u || k == 5u);
      let a = 1.5707963 * side + 0.785;
      let way = vec3f(cos(a), sin(a), 0.0);
      return Vertex(size * (way * tree.trunk.y * mix(1.2, 0.35, high) + vec3f(0.0, 0.0, high * tree.trunk.x)), way, vec2f(0.0, 0.25), 0u, 0.0, 0.5);
    }
    // Eight large leaves for each bunch, where the bunch is.
    let t = v / 3u;
    let z = 1.0 - (2.0 * f32(t) + 1.0) / 8.0;
    let a = 2.399963 * f32(t) + 6.2831853 * one.own;
    let out = vec3f(sqrt(1.0 - z * z) * vec2f(cos(a), sin(a)), z);
    let n = normalize(out + 0.8 * vec3f(tree_any(t, one.own) - 0.5, tree_any(t + 9u, one.own) - 0.5, tree_any(t + 17u, one.own)));
    let x = normalize(cross(n, vec3f(0.31, 0.95, 0.05)));
    let b = 2.0943951 * f32(v % 3u);
    let p = one.at + one.reach * (0.5 * out + 0.48 * (x * cos(b) + cross(n, x) * sin(b)));
    return Vertex(size * p, n, vec2f(0.5, 0.5), 1u, clamp(one.at.z / tree.trunk.x, 0.3, 1.0), one.own);
  }
  if (tree.leafy < 0.5) {
    let c = flora_corner(it.made + 5u * v);
    return Vertex(size * c.p, c.n, c.four.yz, 0u, c.four.x, tree.own);
  }
  let g = flora_bunch(it.made, number, v);
  // Twigs of a shoot are wood, its blades leaf: their corners never mix in one triangle.
  return Vertex(size * g.p, g.n, g.four.zw, select(1u, 2u, g.four.x > 0.5), g.lit, clamp(g.tone * 0.6 + g.four.y * 0.5, 0.0, 1.0));
}

fn tree_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let tree = tree_read(it.row);
  let n = normalize(h.n);
  if (h.part == 1u) {
    var m = mat_at(tree.leaf, h.p / tree.size, n, fp, Cause(0.0, h.own, dot(n, it.up), 0.2));
    // Veins are paler; each leaf has its own tone; deep in the crown the others hide the sky.
    let rib = 1.0 - smoothstep(0.0, 0.08, abs(h.uv.x - 0.5));
    m.shade *= (0.8 + 0.4 * h.own) * (1.0 + 0.3 * rib * clamp(1.0 - fp / 0.004, 0.0, 1.0));
    m.open *= 0.25 + 0.75 * h.edge;
    return m;
  }
  if (h.part == 2u) { return mat_at(tree.twig, h.p / tree.size, n, fp, Cause(0.0, h.own, dot(n, it.up), 0.2)); }
  var m = mat_at(tree.bark, h.p / tree.size, n, fp, Cause(h.edge, h.own, dot(n, it.up), 0.6));
  // Ridge, furrow, crust and moss, in the order of the record's four substances: how much of each is known from the stem's own rules.
  let moss = h.uv.y;
  let crust = h.uv.x * (1.0 - moss);
  let bare = 1.0 - moss - crust;
  m.share = vec4f(bare * (1.0 - h.edge), bare * h.edge, crust, moss);
  m.open *= 1.0 - 0.6 * h.edge;
  return m;
}

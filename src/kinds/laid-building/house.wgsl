// A house: boxes from its row alone at level 0, corners made by its jobs after that (mason.ts).
fn house_corner(k: u32) -> vec2f { return vec2f(f32(k == 1u || k == 2u || k == 4u), f32(k == 2u || k == 4u || k == 5u)); }
fn house_box(v: u32, low: vec3f, high: vec3f) -> Vertex {
  let c = house_corner(v % 6u);
  let side = v / 6u;
  let far = f32(side & 1u);
  let face = 2.0 * far - 1.0;
  switch side / 2u {
    case 0u: { return Vertex(mix(low, high, vec3f(far, c.x, c.y)), vec3f(face, 0.0, 0.0), vec2f(0.0), 0u, 0.0, 0.5); }
    case 1u: { return Vertex(mix(low, high, vec3f(c.x, far, c.y)), vec3f(0.0, face, 0.0), vec2f(0.0), 0u, 0.0, 0.5); }
    default: { return Vertex(mix(low, high, vec3f(c.x, c.y, far)), vec3f(0.0, 0.0, face), vec2f(0.0), 0u, 0.0, 0.5); }
  }
}

fn laid_building_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let h = laid_building_read(it.row);
  if (it.level > 0u) {
    let o = it.made + 6u * v;
    let what = pool[o + 4u];
    return Vertex(vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])), unfolded(unpack2x16snorm(pool[o + 3u])),
      unpack2x16unorm(pool[o + 5u]) * 16.0, what & 255u, f32((what >> 8u) & 255u) / 255.0, f32((what >> 16u) & 255u) / 255.0);
  }
  if (v < 36u) { return house_box(v, vec3f(-h.size.xy, -h.foot), h.size); }
  if (v < 72u) { return house_box(v - 36u, vec3f(h.stack.x - h.stack.y, -h.stack.z, h.ridge - 0.75), vec3f(h.stack.x + h.stack.y, h.stack.z, h.stack.w)); }
  if (v < 84u) {
    // The two slopes.
    let c = house_corner((v - 72u) % 6u);
    let s = select(-1.0, 1.0, v >= 78u);
    let run = h.size.y + h.eaves;
    let low = h.size.z - h.eaves * (h.ridge - h.size.z) / h.size.y;
    return Vertex(vec3f((2.0 * c.x - 1.0) * (h.size.x + 0.08), s * run * (1.0 - c.y), mix(low, h.ridge, c.y) + 0.03), normalize(vec3f(0.0, s * (h.ridge - low), run)), vec2f(0.0), 3u, 0.0, 0.5);
  }
  // The two gables.
  let k = (v - 84u) % 3u;
  let s = select(-1.0, 1.0, v >= 87u);
  return Vertex(vec3f(s * h.size.x, (f32(k) - 1.0) * h.size.y, select(h.size.z, h.ridge, k == 1u)), vec3f(s, 0.0, 0.0), vec2f(0.0), 0u, 0.0, 0.5);
}

fn laid_building_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let house = laid_building_read(it.row);
  var row = house.wall;
  switch h.part {
    case 1u: { row = house.brick; }
    case 2u: { row = house.mortar; }
    case 3u: { row = house.tile; }
    case 4u: { row = house.wood; }
    case 5u: { row = house.glass; }
    default: {}
  }
  let n = normalize(h.n);
  var m = mat_at(row, h.p, n, fp, Cause(h.edge, h.own, dot(n, it.up), 0.3));
  // Pieces of one firing, one tree: each a little lighter or darker than the next.
  if (h.part == 1u || h.part == 3u || h.part == 4u) { m.shade *= 0.72 + 0.56 * h.own; }
  return m;
}

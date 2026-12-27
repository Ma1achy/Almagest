// Things of the beech wood. The words are those of src/makers/ground/valley/src/things.rs `put`: how many copies, corners of a shape, where copies and corners begin, every which copy is drawn;
// a copy: place 3, long axis, up, size, colour as roots, shape; a corner: place 3, normal, colour as roots with the share of light that a leaf lets through.
fn beech_float(o: u32) -> f32 { return bitcast<f32>(pool[o]); }
fn beech_place(o: u32) -> vec3f { return vec3f(beech_float(o), beech_float(o + 1u), beech_float(o + 2u)); }

fn beech_wood_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let row = beech_wood_read(it.row);
  if (it.level == 0u) {
    let c = sqrt(row.sent);
    // It stands for the whole: the first piece has it, the others nothing.
    if (beech_wood_piece_read(piece).first > 0u) { return Vertex(vec3f(0.0), vec3f(0.0, 0.0, 1.0), c.rg, 0u, c.b, 0.0); }
    if (row.far == 0u) {
      let leaf = v / 3u;
      let turn = 2.4 * f32(leaf);
      let way = turn + 2.0943951 * f32(v % 3u);
      let r = 0.7 * row.reach * sqrt((f32(leaf) + 0.5) / 8.0);
      return Vertex(vec3f(r * cos(turn) + 0.14 * row.reach * cos(way), r * sin(turn) + 0.14 * row.reach * sin(way), row.middle + 0.02), vec3f(0.0, 0.0, 1.0), c.rg, 0u, c.b, 0.0);
    }
    if (row.far == 1u) {
      // Four sides up to the top of what stands there.
      let side = v / 6u;
      let q = v % 6u;
      let along = select(0.0, 1.0, q == 1u || q == 2u || q == 4u);
      let high = select(0.0, 1.0, q == 2u || q == 4u || q == 5u);
      let a = (f32(side) + along) * 1.5707963;
      let out = vec3f(cos(a), sin(a), 0.0);
      let r = min(0.02 * row.middle, 0.25) * row.wide * mix(1.0, 0.6, high);
      return Vertex(vec3f(out.xy * r, 2.0 * row.middle * high), out, c.rg, 0u, c.b, 0.0);
    }
    let face = v / 3u;
    let s = vec3f(select(-1.0, 1.0, (face & 1u) == 0u), select(-1.0, 1.0, (face & 2u) == 0u), select(-1.0, 1.0, (face & 4u) == 0u));
    let d = array<vec3f, 3>(vec3f(s.x, 0.0, 0.0), vec3f(0.0, s.y, 0.0), vec3f(0.0, 0.0, s.z))[v % 3u];
    return Vertex(vec3f(0.0, 0.0, row.middle) + d * vec3f(0.48, 0.48, 0.68) * row.reach, d, c.rg, 1u, c.b, 0.0);
  }
  let o = it.made;
  let copies = pool[o];
  let most = pool[o + 1u];
  let corner = o + pool[o + 3u] + (v % most) * 5u;
  if (copies == 0u) {
    let c = unpack4x8unorm(pool[corner + 4u]);
    let p = beech_place(corner);
    let n = unfolded(unpack2x16snorm(pool[corner + 3u]));
    return Vertex(row.size * vec3f(p.xy * row.wide, p.z), normalize(vec3f(n.xy, n.z * row.wide)), c.rg, 0u, c.b, c.a);
  }
  let one = o + pool[o + 2u] + (beech_wood_piece_read(piece).first + v / most * pool[o + 4u]) * 8u;
  let size = beech_float(one + 5u);
  let shape = o + pool[o + 3u] + (pool[one + 7u] * most + v % most) * 5u;
  let p = beech_place(shape) * size;
  let n = unfolded(unpack2x16snorm(pool[shape + 3u]));
  let x = unfolded(unpack2x16snorm(pool[one + 3u]));
  let z = unfolded(unpack2x16snorm(pool[one + 4u]));
  let y = cross(z, x);
  let c = unpack4x8unorm(pool[shape + 4u]);
  let t = unpack4x8unorm(pool[one + 6u]);
  return Vertex(beech_place(one) + x * p.x + y * p.y + z * p.z, x * n.x + y * n.y + z * n.z, c.rg * t.rg, 1u, c.b * t.b, c.a);
}

// Share of the sky left open at a height in the wood, m: 5.8 m2 of leaf over a square metre, from 5 to 18 m up, light that comes through leaves counted in.
fn beech_open(high: f32) -> f32 { return exp(-2.3 * (1.0 - smoothstep(5.0, 18.0, high))); }

fn beech_wood_matter(it: Head, h: Hit, fp: f32) -> Matter {
  var c = vec3f(h.uv, h.edge);
  c *= c;
  let open = beech_open(dot(h.p, it.up));
  let n = normalize(h.n);
  // A twig in a spray lets nothing through; a fallen leaf and the ribs a quarter of what a fresh leaf does.
  if (h.own < 0.1) {
    let all_three = c.r + c.g + c.b;
    let most = max(all_three, 1.0);
    return Matter(BEECH_SOLID, vec4f(c, max(1.0 - all_three, 0.0)) / most, n, select(0.7, 0.3, h.part == 1u), 0.0, most, open, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0));
  }
  c *= 2.0;
  let sum = c.r + c.g + c.b;
  let over = max(sum, 1.0);
  return Matter(select(BEECH_DRY, BEECH_LEAF, h.own > 0.5), vec4f(c, max(1.0 - sum, 0.0)) / over, n, 0.3, 0.0, over, open, 0.0, NO_ROW, 0.0, BEECH_THICK, NO_ROW, vec2f(0.0));
}

// A tree of the far wood: corners 0 to 11 its trunk, then its blades, or at level 0 a body of eight faces. FAR_WOOD_SOME comes from index.ts, the words from `library` there.
fn far_wood_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = far_wood_piece_read(piece);
  let row = far_wood_read(it.row);
  let own = f32((one.what >> 8u) & 255u) / 255.0;
  let leaf = 1u + ((one.what >> 16u) & 7u);
  let more = f32(one.what >> 20u) / 31.0;
  let foot = it.at + it.x * one.at.x + it.y * one.at.y + it.z * one.at.z;
  let far = length(foot);
  // It comes over from ../tree at ten times its height, and goes over into the gathered trees, or sinks away at the end of all (tree/sown.ts `handOverM`, `gatherM`).
  let meet = max(FAR_WOOD_OWN.x, FAR_WOOD_OWN.y * one.tall);
  let into = smoothstep(0.75 * meet, meet, far);
  let near = FAR_WOOD_OWN.z * one.tall;
  var share = select(smoothstep(0.75 * near, near, far), into, row.gather == 2u);
  if (row.gather == 1u) { share *= 1.0 - into; }
  if (row.seen > 0.0) { share *= clamp((row.seen * (0.75 + 0.25 * own) - far) / (0.15 * row.seen), 0.0, 1.0); }
  share *= it.there;
  let none = Vertex(one.at, vec3f(0.0, 0.0, 1.0), vec2f(0.5), 0u, 0.0, 0.5);
  if (share <= 0.0) { return none; }
  let c = cos(one.turn);
  let s = sin(one.turn);
  // Base, top and radius of the crown, half the trunk, all leaf.
  var body = array<f32, 5>(0.45 * one.tall / one.size, one.tall / one.size, 0.25 * one.tall / one.size, 0.015 * one.tall / one.size, 1.0);
  if (it.level > 0u) { let o = it.made + pool[it.made + 2u] + (one.what & 255u) * 8u; for (var k = 0u; k < 5u; k++) { body[k] = bitcast<f32>(pool[o + k]); } }
  if (v < 12u) {
    if (share < 0.5) { return none; }
    let k = v % 6u;
    let across = select(-1.0, 1.0, k == 1u || k == 2u || k == 4u);
    let high = select(0.0, 1.0, k == 2u || k == 4u || k == 5u);
    let way = select(vec2f(c, s), vec2f(-s, c), v >= 6u);
    let half_ = max(one.size * body[3], 0.4 * far * it.pixel) * mix(1.15, 0.4, high);
    return Vertex(one.at + vec3f(way * across * half_, 0.0) + one.size * vary_turned(vary_place(vec3f(0.0, 0.0, high * mix(body[0], body[1], 0.55)), one.vary, body[2], body[1]).xyz, one.turn), normalize(vec3f(way * across + 0.7 * vec2f(-way.y, way.x), 0.0)), vec2f(0.5), 0u, 0.5, own);
  }
  if (it.level == 0u) {
    let i = v - 12u;
    let face = i / 3u;
    let sx = select(-1.0, 1.0, (face & 1u) == 0u);
    let sy = select(-1.0, 1.0, (face & 2u) == 0u);
    let sz = select(-1.0, 1.0, (face & 4u) == 0u);
    let d = array<vec3f, 3>(vec3f(sx, 0.0, 0.0), vec3f(0.0, sy, 0.0), vec3f(0.0, 0.0, sz))[i % 3u];
    let mid = 0.5 * (body[0] + body[1]);
    let wide = one.size * sqrt(share);
    return Vertex(one.at + vec3f(d.xy * 1.1 * body[2] * wide, one.size * mid + d.z * 0.55 * (body[1] - body[0]) * wide), d, vec2f(0.5), leaf, clamp(0.5 + 0.35 * d.z, 0.0, 1.0), 0.55);
  }
  let i = v - 12u;
  let number = i / 6u;
  // As many blades as keep one ten pixels wide; together they have the area of all its leaves.
  let area = body[4] * one.size * one.size * more * row.open * vary_density(one.vary);
  let wide = 10.0 * far * it.pixel;
  let count = clamp(area / max(wide * wide, 1e-9), 24.0, FAR_WOOD_SOME[min(it.level, 3u)]);
  if (area <= 0.0 || f32(number) >= count) { return none; }
  let o = it.made + pool[it.made + 3u] + ((one.what & 255u) * pool[it.made] + number) * 6u;
  let last = pool[o + 5u];
  let kind_ = f32((last >> 16u) & 3u);
  let w = 0.62 + 0.12 * kind_;
  let h = 1.0 / w;
  let q = array<vec3f, 6>(vec3f(0.0, 0.0, -0.5 * h), vec3f(0.12, w, -h * (0.12 - 0.08 * kind_)), vec3f(0.0, 0.0, 0.5 * h), vec3f(0.0, 0.0, -0.5 * h), vec3f(0.0, 0.0, 0.5 * h), vec3f(0.12, -w, -h * (0.02 + 0.06 * kind_)))[i % 6u];
  // As ../tree has it: the blade goes with its bough.
  let bough = vary_place(vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])), one.vary, body[2], body[1]);
  let z = vary_turned(unfolded(unpack2x16snorm(pool[o + 3u])), bough.w);
  let x = vary_turned(unfolded(unpack2x16snorm(pool[o + 4u])), bough.w);
  let y = cross(z, x);
  // Few wide blades lie behind one another less than many small ones: with less area they hide as much of the sky (far-wood.test.ts).
  let thin = 1.0 - 0.29 * clamp(log2(200.0 / count) / 2.32, 0.0, 1.3);
  // The last blade is on its way.
  let side = sqrt(thin * area / count) * far_stays(f32(number), own, share) * clamp(count - f32(number), 0.0, 1.0);
  let p = bough.xyz * one.size + side * (x * q.x + y * q.y + z * q.z);
  return Vertex(one.at + vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z), vec3f(c * x.x - s * x.y, s * x.x + c * x.y, x.z), vec2f(0.5), leaf, f32((last >> 8u) & 255u) / 255.0, 0.6 * f32(last & 255u) / 255.0 + 0.25);
}

fn far_wood_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let row = far_wood_read(it.row);
  let n = normalize(h.n);
  let up = dot(n, it.up);
  if (h.part == 0u) { return mat_at(row.bark, h.p, n, fp, Cause(0.3, h.own, up, 0.4)); }
  // As ../tree has its leaves.
  var m = mat_at(array<u32, 5>(row.leaf0, row.leaf1, row.leaf2, row.leaf3, row.leaf4)[min(h.part - 1u, 4u)], h.p, n, fp, Cause(0.0, h.own, up, 0.2));
  m.shade *= 0.8 + 0.4 * h.own;
  m.open *= 0.25 + 0.75 * h.edge;
  return m;
}

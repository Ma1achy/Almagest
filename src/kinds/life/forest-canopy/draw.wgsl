// source: half the diagonal of a pixel, the least width that no row of pixel centres can miss
const FAR_TRUNK_HALF_PX: f32 = 0.71;

fn far_wood_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = far_wood_piece_read(piece);
  let row = far_wood_read(it.row);
  let own = f32((one.what >> 8u) & 255u) / 255.0;
  let leaf = 1u + ((one.what >> 16u) & 7u);
  let more = f32(one.what >> 20u) / 31.0;
  let foot = it.at + it.x * one.at.x + it.y * one.at.y + it.z * one.at.z;
  let far = length(foot);
  let meet = max(FAR_WOOD_OWN.x, FAR_WOOD_OWN.y * one.tall);
  let into = smoothstep(0.75 * meet, meet, far);
  let near = FAR_WOOD_OWN.z * one.tall;
  // source: run/level/gives-way.ts, how far the nearer and the farther wood have come that take over from this one
  var share = mix(1.0, select(smoothstep(0.75 * near, near, far), into, row.gather == 2u), it.gives.x);
  if (row.gather == 1u) { share *= mix(1.0, 1.0 - into, it.gives.y); }
  if (row.seen > 0.0) { share *= clamp((row.seen * (0.75 + 0.25 * own) - far) / (0.15 * row.seen), 0.0, 1.0); }
  let none = Vertex(one.at, vec3f(0.0, 0.0, 1.0), vec2f(0.5), 0u, 0.0, 0.5);
  if (share <= 0.0) { return none; }
  let c = cos(one.turn);
  let s = sin(one.turn);
  let high_ = one.tall / one.size;
  // source: trees of makers/life/flora at a third of their height have a fifth of their crown's width and a tenth of their stem's
  let wide_ = row.crown.y * one.tall * sqrt(one.tall) / one.size;
  // source: leaf area index over the ground under a round crown
  var body = array<f32, 5>(row.crown.x * high_, high_, wide_, 0.5 * row.crown.z * one.tall * high_, row.lai * 3.14159265 * wide_ * wide_);
  let grown = it.level >= FAR_WOOD_GROWN;
  if (grown) { let o = it.made + pool[it.made + 2u] + (one.what & 255u) * 8u; for (var k = 0u; k < 5u; k++) { body[k] = bitcast<f32>(pool[o + k]); } }
  if (v < 12u) {
    if (share < 0.5) { return none; }
    let k = v % 6u;
    let across = select(-1.0, 1.0, k == 1u || k == 2u || k == 4u);
    let high = select(0.0, 1.0, k == 2u || k == 4u || k == 5u);
    let way = select(vec2f(c, s), vec2f(-s, c), v >= 6u);
    let real = one.size * body[3] * mix(1.15, 0.4, high);
    let half_ = max(real, FAR_TRUNK_HALF_PX * far * it.pixel);
    corner_share = real / half_;
    return Vertex(one.at + vec3f(way * across * half_, high * one.size * mix(body[0], body[1], 0.55)), normalize(vec3f(way * across + 0.7 * vec2f(-way.y, way.x), 0.0)), vec2f(0.5, high * one.size * mix(body[0], body[1], 0.55)), 0u, 0.5, own);
  }
  let i = v - 12u;
  let number = i / 6u;
  let area = body[4] * one.size * one.size * more * row.open;
  // source: OURS, a spray narrower than this is lost between the samples of a pixel's neighbours
  let wide = 4.0 * far * it.pixel;
  let most = FAR_WOOD_SOME[min(it.level, 4u)];
  let count = clamp(area / max(wide * wide, 1e-9), min(24.0, most), most);
  if (area <= 0.0 || f32(number) >= count) { return none; }
  var spray = CrownSpray();
  if (grown) {
    let o = it.made + pool[it.made + 3u] + ((one.what & 255u) * pool[it.made] + number) * 6u;
    let last = pool[o + 5u];
    spray = CrownSpray(vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])), unfolded(unpack2x16snorm(pool[o + 3u])), unfolded(unpack2x16snorm(pool[o + 4u])),
      f32((last >> 8u) & 255u) / 255.0, f32(last & 255u) / 255.0, f32((last >> 16u) & 3u));
  } else {
    spray = flora_crown(number, u32(ceil(count)), own);
    spray.at = vec3f(body[2] * spray.at.xy, mix(body[0], body[1], 0.5 + 0.5 * spray.at.z));
  }
  let q = flora_spray(i % 6u, spray.outline);
  let z = spray.along;
  let x = spray.up;
  let y = cross(z, x);
  let thin = 1.0 - 0.29 * clamp(log2(200.0 / count) / 2.32, 0.0, 1.3);
  let side = sqrt(thin * area / count) * far_stays(f32(number), own, share) * clamp(count - f32(number), 0.0, 1.0);
  let p = spray.at * one.size + side * (x * q.x + y * q.y + z * q.z);
  return Vertex(one.at + far_leaned(vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z), one.at, one.tall, 2.0 * body[3] * one.size), vec3f(c * x.x - s * x.y, s * x.x + c * x.y, x.z), vec2f(0.5), leaf, spray.deep, 0.6 * spray.tone + 0.25);
}

fn far_wood_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let row = far_wood_read(it.row);
  let n = normalize(h.n);
  let up = dot(n, it.up);
  if (h.part == 0u) {
    let foot = f32(row.silica > 0.0) * (1.0 - smoothstep(0.23 * row.silica, row.silica + 1e-6, h.uv.y));
    return mat_mixed(vec4u(row.bark, row.foot, row.bark, row.bark), vec4f(1.0 - 0.97 * foot, 0.97 * foot, 0.0, 0.0), h.p, n, fp, Cause(0.3, h.own, up, 0.4));
  }
  var m = mat_at(array<u32, 5>(row.leaf0, row.leaf1, row.leaf2, row.leaf3, row.leaf4)[min(h.part - 1u, 4u)], h.p, n, fp, Cause(0.0, h.own, up, 0.2));
  m.shade *= 0.8 + 0.4 * h.own;
  m.open *= 0.25 + 0.75 * h.edge;
  return m;
}

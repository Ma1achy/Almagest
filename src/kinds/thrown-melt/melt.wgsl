// Clots of melt and strokes of lightning: streaks that face the eye. The constants come from index.ts.
// c: corner 0 to 3 of a square end to end, 8 to 13 of six corners, each with the area of the round one; travel: m; r: half its width, m.
fn melt_corner(it: Head, p: vec3f, travel: vec3f, r: f32, c: u32) -> Vertex {
  let eye = -vec3f(dot(it.at, it.x), dot(it.at, it.y), dot(it.at, it.z));
  let to = normalize(eye - p + vec3f(0.0, 0.0, 1e-6));
  let way = travel - to * dot(travel, to);
  let far = length(way);
  let across = normalize(cross(to, select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(to.z) > 0.9)));
  let along = select(across, way / max(far, 1e-6), far > 0.02 * r);
  var e = vec2f(select(-0.7854, 0.7854, c == 2u || c == 3u), select(-1.0, 1.0, c == 1u || c == 2u));
  if (c >= 8u) { let a = 1.0471976 * f32(c - 8u); e = 1.0996 * vec2f(cos(a), sin(a)); }
  return Vertex(p + along * (e.x * r + select(0.0, far, e.x > 0.0)) + cross(to, along) * (e.y * r), to, vec2f(0.0), 0u, 0.0, 0.0);
}
fn thrown_melt_pose(it: Head, piece: u32, v: u32) -> Vertex {
  if (it.level == 0u) {
    let row = thrown_melt_read(it.row);
    let at = (fract(vec3f(0.7548777, 0.5698403, 0.4301597) * f32(v / 6u) + 0.5) * 2.0 - 1.0) * row.half * 0.98;
    var o = melt_corner(it, at, vec3f(0.0), 0.004 * length(row.half), array<u32, 6>(0u, 1u, 2u, 0u, 2u, 3u)[v % 6u]);
    o.uv = vec2f(row.kelvin / 1000.0, log(max(row.share, 1e-20)));
    return o;
  }
  let w = it.made + (v / 16u) * 6u;
  let p = vec3f(bitcast<f32>(pool[w]), bitcast<f32>(pool[w + 1u]), bitcast<f32>(pool[w + 2u]));
  let travel = MELT_FAR * vec3f(unpack2x16snorm(pool[w + 3u]), unpack2x16snorm(pool[w + 4u] & 0xffffu).x);
  let warm = unpack2x16unorm(pool[w + 5u]);
  var o = melt_corner(it, p, travel, MELT_WIDEST * unpack2x16unorm(pool[w + 4u]).y, v % 16u);
  o.uv = vec2f(0.6 * pow(40.0, warm.x), MELT_LOW + MELT_SPAN * warm.y);
  return o;
}
fn thrown_melt_matter(it: Head, h: Hit, fp: f32) -> Matter {
  return Matter(vec4u(MELT_DARK, NO_ROW, NO_ROW, NO_ROW), vec4f(1.0, 0.0, 0.0, 0.0), normalize(h.n), 0.9, 0.0, 1.0, 1.0, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(1000.0 * h.uv.x, exp(h.uv.y)));
}

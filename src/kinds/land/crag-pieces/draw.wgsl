fn laid_things_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = laid_things_piece_read(piece);
  let row = laid_things_read(it.row);
  var p: vec3f;
  var n: vec3f;
  if (it.level == 0u) {
    let face = v / 3u;
    let s = vec3f(select(-1.0, 1.0, (face & 1u) == 0u), select(-1.0, 1.0, (face & 2u) == 0u), select(-1.0, 1.0, (face & 4u) == 0u));
    let d = array<vec3f, 3>(vec3f(s.x, 0.0, 0.0), vec3f(0.0, s.y, 0.0), vec3f(0.0, 0.0, s.z))[v % 3u];
    let mid = mix(0.5 * (row.low + row.high), vec3f(0.5 * (row.low.xy + row.high.xy), mix(row.low.z, row.high.z, 0.25)), row.leaf);
    p = mid + select(mid - row.low, row.high - mid, d > vec3f(0.0)) * d * mix(1.0, 0.8, row.leaf * (1.0 - abs(d.z)));
    n = normalize(d + 0.4 * s);
  } else {
    let o = it.made + v * 4u;
    p = vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u]));
    n = unfolded(unpack2x16snorm(pool[o + 3u]));
  }
  let long = max(one.a.xyz * one.a.xyz + one.b.xyz * one.b.xyz + one.c.xyz * one.c.xyz, vec3f(1e-12));
  let q = n / long;
  return Vertex(vec3f(dot(one.a.xyz, p) + one.a.w, dot(one.b.xyz, p) + one.b.w, dot(one.c.xyz, p) + one.c.w), normalize(vec3f(dot(one.a.xyz, q), dot(one.b.xyz, q), dot(one.c.xyz, q))), vec2f(0.0), 0u, 0.0, 0.0);
}
fn laid_things_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let row = laid_things_read(it.row);
  let n = normalize(h.n);
  return mat_at(row.mat, h.p, n, fp, Cause(h.edge, h.own, dot(n, it.up), h.own));
}

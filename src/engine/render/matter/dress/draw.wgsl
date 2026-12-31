var<private> posed_film: bool;
fn KIND_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let k = KIND_piece_read(piece);
  var p: vec3f;
  var n: vec3f;
  var uv = vec2f(0.3);
  var col = vec3f(1.0);
  var last = 31u;
  if (it.level == 0u) {
    let b = ball_corner(v, 1u);
    let half = max(old_v(it.row + 3u), vec3f(1e-5));
    p = old_v(it.row) + 0.8 * half * b;
    n = normalize(b / half);
  } else {
    let o = it.made + v * 6u;
    p = old_v(o);
    n = select(unfolded(unpack2x16snorm(pool[o + 3u])), short_way(pool[o + 3u]), LAID_SKIED);
    if (LAID_SKIED) { corner_sky = f32(pool[o + 3u] >> 24u) / 255.0; corner_pane = pool[it.row + LAID_MATS + OLD_MAT_WORDS * min(pool[o + 5u] >> 29u, 5u)] == bitcast<u32>(21.0); }
    uv = unpack2x16float(pool[o + 4u]);
    let c = pool[o + 5u];
    col = 2.0 * unpack4x8unorm(c).rgb;
    last = c >> 24u;
  }
  let law = it.row + LAID_MATS + OLD_MAT_WORDS * min(last >> 5u, 5u);
  posed_film = old_mat(law).kind == 14u || (old_mat(law).kind == 75u && (u32(old_f(law + 1u)) >= 128u || u32(old_f(law + 1u)) == 13u));
  let q = vec4f(p, 1.0);
  let x = vec3f(k.a.x, k.b.x, k.c.x);
  let y = vec3f(k.a.y, k.b.y, k.c.y);
  let z = vec3f(k.a.z, k.b.z, k.c.z);
  let turned_n = cross(y, z) * n.x + cross(z, x) * n.y + cross(x, y) * n.z;
  if (it.level > 0u && old_mat(law).kind == 75u) {
    let code = pool[it.made + v * 6u + 5u];
    let one = (last >> 5u) | ((code & 255u) << 3u) | (((code >> 16u) & 31u) << 11u);
    return Vertex(vec3f(dot(k.a, q), dot(k.b, q), dot(k.c, q)), normalize(turned_n * sign(dot(cross(x, y), z))), uv, one, min(0.5 * col.g * sqrt(max(k.tint.g, 0.0)), 1.0), f32(last & 31u) / 31.0);
  }
  let c = min(col * k.tint, vec3f(1.99));
  if (old_mat(law).kind == 61u) {
    let amounts = (last >> 5u) | (u32(clamp(c.y * 0.5, 0.0, 1.0) * 63.0 + 0.5) << 3u) | (u32(clamp(c.z * 0.5, 0.0, 1.0) * 63.0 + 0.5) << 9u);
    return Vertex(KIND_gone(it, vec3f(dot(k.a, q), dot(k.b, q), dot(k.c, q))), KIND_faced(it, normalize(turned_n * sign(dot(cross(x, y), z)))), uv, amounts, c.x * 0.5, f32(last & 31u) / 31.0);
  }
  let hue = clamp(vec2f(c.r, c.b) / max(c.g, 1e-3) * 0.5, vec2f(0.0), vec2f(1.0));
  let part = (last >> 5u) | (u32(hue.x * 63.0 + 0.5) << 3u) | (u32(hue.y * 63.0 + 0.5) << 9u);
  return Vertex(KIND_gone(it, vec3f(dot(k.a, q), dot(k.b, q), dot(k.c, q))), KIND_faced(it, normalize(turned_n * sign(dot(cross(x, y), z)))), uv, part, c.g * 0.5, f32(last & 31u) / 31.0);
}
KIND_MOVING
fn KIND_matter(it: Head, h: Hit, fp: f32) -> Matter {
  var m = KIND_dressed(it, h, fp);
  let warm = old_warm(it.row + LAID_MATS + OLD_MAT_WORDS * min(h.part & 7u, 5u), h.p.z, h.n);
  if (warm > 0.0) { m.kelvin = warm; }
  return m;
}
fn KIND_dressed(it: Head, h: Hit, fp: f32) -> Matter {
  if (!LAID_SKIED) { corner_sky = 1.0; }
  let m = old_mat(it.row + LAID_MATS + OLD_MAT_WORDS * min(h.part & 7u, 5u));
  let g = 2.0 * h.edge;
  let col = g * vec3f(2.0 * f32((h.part >> 3u) & 63u) / 63.0, 1.0, 2.0 * f32((h.part >> 9u) & 63u) / 63.0);
  let n = normalize(h.n);
  if (WEARS_SEA && m.kind == 71u) { return sea_matter(it.row + LAID_MATS + OLD_MAT_WORDS * min(h.part & 7u, 5u), vec2f(f32((h.part >> 3u) & 63u), f32((h.part >> 9u) & 63u)) / 63.0, max(2.0 * g - 0.03, 0.0) / 0.97, h.own, h.uv, h.p, n, normalize(h.p + vec3f(dot(it.at, it.x), dot(it.at, it.y), dot(it.at, it.z))), fp); }
  if (WEARS_ISLE && m.kind == 72u) { return isle_matter(it.row + LAID_MATS + OLD_MAT_WORDS * min(h.part & 7u, 5u), h.uv, h.own, h.p, n, fp); }
  if (WEARS_BED && m.kind == 74u) { return bed_matter(it.row + LAID_MATS + OLD_MAT_WORDS * min(h.part & 7u, 5u), h.uv, h.own, g, h.p, n, fp); }
  if (WEARS_TINY && m.kind == 75u) { return tiny_matter(it.row + LAID_MATS + OLD_MAT_WORDS * min(h.part & 7u, 5u), select(it.made, ~0u, it.level == 0u), select(h.part, 272u << 3u, it.level == 0u), select(h.edge, 0.5, it.level == 0u), h.own, h.uv, h.p, n, -normalize(h.p + vec3f(dot(it.at, it.x), dot(it.at, it.y), dot(it.at, it.z))), fp); }
  if (WEARS_REEF && m.kind == 61u) { return reef_matter(it.row + LAID_MATS + OLD_MAT_WORDS * min(h.part & 7u, 5u), vec3f(2.0 * h.edge, 2.0 * f32((h.part >> 3u) & 63u) / 63.0, 2.0 * f32((h.part >> 9u) & 63u) / 63.0), h.own, h.uv, h.p, n, fp); }
  if (WEARS_BUILT && m.kind >= 20u && m.kind < 30u) { return built_matter(m, col, h.own, h.uv, h.p, n, fp); }
  if (WEARS_STUFF && m.kind >= 10u && m.kind < 70u) { if (m.kind == 14u) { stuff_mu = abs(dot(n, normalize(h.p + vec3f(dot(it.at, it.x), dot(it.at, it.y), dot(it.at, it.z))))); } return stuff_matter(it.row + LAID_MATS + OLD_MAT_WORDS * min(h.part & 7u, 5u), m.kind, col, h.own, h.uv, h.p, n, fp); }
  if (!WEARS_PLAIN) { return Matter(); }
  let d = old_dress(m, col, h.own, h.uv, h.p, n, fp);
  var made = old_matter(m, d, m.emit * col * (h.own * select(1.0, old_alive(h.p, 0.7, fp), old_f(it.row + LAID_MATS + OLD_MAT_WORDS * min(h.part & 7u, 5u) + 3u) > 0.0)));
  KIND_HEAT
  return made;
}

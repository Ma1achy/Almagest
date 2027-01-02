// #import ./shaders/skin-noise.wgsl

fn rock_wall_pose(it: Head, piece: u32, v: u32) -> Vertex {
  if (it.level == 0u) {
    let row = rock_wall_read(it.row);
    let q = array<vec3f, 6>(row.a, row.b, row.c, row.b, row.d, row.c)[v];
    return Vertex(q, normalize(cross(row.b - row.a, row.c - row.a)), vec2f(0.0), 0u, 0.0, row.snow);
  }
  let o = it.made + v * 5u;
  let marks = unpack4x8unorm(pool[o + 4u]);
  return Vertex(
    vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])),
    unfolded(unpack2x16snorm(pool[o + 3u])),
    vec2f(marks.g, marks.b),
    0u,
    marks.r,
    marks.a,
  );
}

fn rock_wall_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let row = rock_wall_read(it.row);
  let p = row.mid + h.p;
  let n = normalize(h.n);
  let cause = Cause(h.edge, h.own, dot(n, it.up), 0.0);
  var stone = mat_at(row.mat, p, n, fp, cause);
  let crack = clamp(h.edge, 0.0, 1.0);
  let wet_streak = clamp(h.uv.x, 0.0, 1.0);
  let lichen = clamp(h.uv.y, 0.0, 1.0);
  let has_seeded_marks = crack > 0.0 || wet_streak > 0.0 || lichen > 0.0;
  if (has_seeded_marks && fp < 0.25) {
    let eps = max(0.7 * fp, 0.0005);
    let h0 = 0.009 * rock_f3_oct(p.x, p.y, p.z, 0.35, 0.8, fp, 101u, 6);
    let hx = (0.009 * rock_f3_oct(p.x + eps, p.y, p.z, 0.35, 0.8, fp, 101u, 6) - h0) / eps;
    let hy = (0.009 * rock_f3_oct(p.x, p.y + eps, p.z, 0.35, 0.8, fp, 101u, 6) - h0) / eps;
    let hz = (0.009 * rock_f3_oct(p.x, p.y, p.z + eps, 0.35, 0.8, fp, 101u, 6) - h0) / eps;
    let grad = vec3f(hx, hy, hz);
    let tangent = grad - stone.n * dot(grad, stone.n);
    stone.n = normalize(stone.n - clamp(tangent, vec3f(-1.5), vec3f(1.5)) * rock_step(0.25, 0.02, fp));
  }
  if (crack > 0.0) {
    let fine_c = rock_step(-0.1, 0.35, crag_gn(p.x * 0.25, p.y * 0.25, p.z * 0.25, 440u));
    stone.open *= 1.0 - (0.50 + 0.25 * fine_c) * crack;
  }
  if (wet_streak > 0.0) {
    let streak_n = rock_step(-0.1, 0.55, crag_gn(p.x / 1.3, p.y / 1.3, p.z / 45.0, 432u) + 0.55 * crag_gn(p.x / 3.6, p.y / 3.6, p.z / 70.0, 433u));
    let wet_here = clamp(wet_streak * (0.45 + 0.55 * streak_n), 0.0, 1.0);
    stone.wet = clamp(max(stone.wet, wet_here), 0.0, 1.0);
    stone.open *= 1.0 - 0.35 * wet_here * streak_n;
  }
  if (lichen > 0.0) {
    var patch_w = lichen;
    if (fp < 0.085) {
      let cc = rock_c3_cell(p.x / 0.17, p.y / 0.17, p.z / 0.17, 177u);
      let rad = 0.12 + 0.32 * rock_bit(u32(cc.w), 10u);
      let rim = rock_step(rad, rad - 0.08, cc.x + 0.08 * rock_noise3(p.x * 18.0, p.y * 18.0, p.z * 18.0, 178u));
      patch_w = mix(lichen, lichen * (0.35 + 0.65 * rim), rock_step(0.085, 0.02, fp));
    }
    stone.film_um = max(stone.film_um, 400.0 * patch_w);
    stone.rough = mix(stone.rough, 0.96, 0.5 * patch_w);
  }
  if (h.own <= 0.0) { return stone; }
  return matter_over(stone, mat_at(row.cover, p, n, fp, cause), h.own);
}

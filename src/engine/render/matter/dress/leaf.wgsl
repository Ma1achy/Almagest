// source: OURS, the means over 60,000 places of a blade of what leaf_marked draws there, for any number of veins; dead spots grow as the cube of their share
fn leaf_mean(vein: u32, spot: f32) -> LeafMarks {
  if (vein == 4u) { return LeafMarks(0.0, 0.0, 0.0, 0.0, 0.0, 0.135, 0.0); }
  return LeafMarks(select(0.049, 0.0725, vein == 2u), select(0.174, 0.0, vein == 2u), 0.014, 0.281 * spot, 0.74 * spot * spot * spot, 0.0, 0.0);
}

// source: cloud/living-places adea8756b living-ground/draw main.rs dress
fn leaf_marked(vein: u32, veins: f32, spot: f32, uv: vec2f, p: vec3f, shown: f32) -> LeafMarks {
  if (vein == 0u) { return LEAF_UNMARKED; }
  let far = leaf_mean(vein, spot);
  if (shown <= 0.0) { return far; }
  let u = uv.x;
  let v = uv.y;
  var m = LEAF_UNMARKED;
  if (vein == 4u) {
    let q = u * (7.0 + 5.0 * v) + 0.5 * old_noise(vec3f(u * 4.0, v * 6.0, 1.0));
    m.line = old_smooth(0.62, 0.98, abs(q - floor(q) - 0.5) * 2.0) * old_smooth(1.0, 0.3, v);
    m.thin = old_noise(vec3f(u * 6.0, v * 9.0, 4.0));
  } else {
    let mid = pow(1.0 - min(abs(u) / 0.05, 1.0), 2.0);
    var side = 0.0;
    if (vein == 1u) { let q = (v - 0.32 * abs(u)) * veins; side = old_smooth(0.86, 1.0, abs(q - floor(q) - 0.5) * 2.0) * old_smooth(1.0, 0.6, abs(u)); }
    else if (vein == 2u) { let q = u * veins; side = old_smooth(0.6, 1.0, abs(q - floor(q) - 0.5) * 2.0) * 0.6; }
    else { let a = atan2(abs(u), v + 0.02) * veins; side = old_smooth(0.9, 1.0, abs(a - floor(a) - 0.5) * 2.0); }
    m.vein = old_sat(mid + 0.45 * side);
    if (vein != 2u) { m.net = old_smooth(0.16, 0.02, old_cells(u * 9.0, v * 24.0)) * (1.0 - m.vein); }
    m.fleck = old_noise(vec3f(u * 9.0, v * 30.0, 0.5));
    if (spot > 0.0) {
      let e = min(u * u, 1.0) * 0.30 + 0.22 * v * v;
      let sick = 0.5 + 0.5 * old_noise(p * 2.7);
      let k = 0.62 * old_noise(p * 41.0) + 0.38 * old_noise(p * 97.0) + e;
      m.dead = old_smooth(1.0 - spot * (0.5 + sick), 1.16 - spot * (0.5 + sick), k);
      m.yellow = spot * old_sat(old_noise(p * 9.0) + 0.2);
    }
  }
  return LeafMarks(mix(far.vein, m.vein, shown), mix(far.net, m.net, shown), mix(far.fleck, m.fleck, shown), mix(far.yellow, m.yellow, shown),
    mix(far.dead, m.dead, shown), mix(far.line, m.line, shown), mix(far.thin, m.thin, shown));
}

fn leaf_crumpled(n: vec3f, uv: vec2f, deep: f32) -> vec3f {
  let ab = old_basis(n);
  return normalize(n + (0.11 * deep) * (ab.a * old_noise(vec3f(uv.x * 11.0, uv.y * 5.0, 3.0)) + ab.b * old_noise(vec3f(uv.x * 11.0, uv.y * 5.0, 9.0))));
}

fn leaf_quilted(n: vec3f, uv: vec2f, shown: f32) -> vec3f {
  let ab = old_basis(n);
  return normalize(n + (shown * 0.10) * (ab.a * old_noise(vec3f(uv.x * 5.0, uv.y * 16.0, 3.0)) + ab.b * old_noise(vec3f(uv.x * 5.0, uv.y * 16.0, 9.0))));
}

// source: OURS, a cell of the net is a ninth of the half blade wide; it goes as the pixel nears its size
fn leaf_shown(span: f32) -> f32 { return 1.0 - smoothstep(0.012, 0.05, span); }

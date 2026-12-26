// Skins of built things (cloud/buildings 18d744f11, living-ground/draw built.rs, the same file on cloud/architecture and cloud/settlements), line by line. Kind 20 is its kind 6, 21 a pane (7),
// 22 a lamp (5). By `vein`: 0 stone, 1 brick, 2 plaster or lime wash, 3 wood (grain along uv.y, m), 4 straw and reed, 5 painted or rusting metal, 6 cast concrete, 7 cloth.
// nv: width of its largest marks, m; spot: how strong they are. p: metres on the building's axes; ng: the face; px: metres a pixel covers.
fn built_seen(l: f32, px: f32) -> f32 { return old_smooth(0.7, 0.25, px / l); }
fn built_stone(q: vec3f, l: f32, px: f32) -> f32 {
  let k = 1.0 / max(l, 1e-3);
  let a = built_seen(l, px);
  let b = built_seen(l * 0.3, px);
  let c = built_seen(l * 0.09, px);
  var h = 0.0;
  if (a > 0.0) { h += a * old_noise(q * k); }
  if (b > 0.0) { h += 0.42 * b * old_noise(q * (k * 3.3) + 7.0); }
  if (c > 0.0) { h += 0.2 * c * old_noise(q * (k * 11.0) + 3.0); }
  return h;
}
fn built_coat(q: vec3f, px: f32) -> f32 { return built_seen(0.35, px) * old_noise(q * 2.9) + 0.35 * built_seen(0.09, px) * old_noise(q * 11.0) + 0.12 * built_seen(0.02, px) * old_noise(q * 48.0); }
fn built_dress(m: OldMat, col: vec3f, open: f32, uv: vec2f, p: vec3f, ng: vec3f, px: f32) -> Dressed {
  var n = ng;
  var refl = m.refl * col;
  var rough = m.rough;
  let grain = m.spot;
  let at = old_basis(ng);
  switch m.vein {
    case 0u, 1u, 6u: {
      let l = m.nv;
      let h = built_stone(p, l, px);
      let e = max(px * 0.7, l * 0.03);
      var g = vec3f(built_stone(p + vec3f(e, 0.0, 0.0), l, px) - h, built_stone(p + vec3f(0.0, e, 0.0), l, px) - h, built_stone(p + vec3f(0.0, 0.0, e), l, px) - h) / e;
      g -= ng * dot(g, ng);
      n = normalize(n - g * (m.bump * min(1.0, 0.9 / max(length(g * m.bump), 1e-6))));
      let s = built_seen(0.006, px);
      let speck = select(0.0, s * old_noise(p * 260.0), s > 0.0);
      let hue = old_noise(p * 2.3 + 5.0) * 0.5 + old_noise(p * 9.0) * 0.5 * built_seen(0.1, px);
      refl *= max(1.0 + grain * (0.55 * h + 0.45 * speck), 0.25);
      refl *= vec3f(1.0 + 0.10 * hue * grain, 1.0, 1.0 - 0.14 * hue * grain);
      let burnt = built_seen(0.03, px);
      if (m.vein == 1u && burnt > 0.0) { refl *= 1.0 - 0.35 * old_smooth(0.35, 0.7, old_noise(p * 31.0) + 0.4 * old_noise(p * 77.0)) * burnt * grain; }
      if (m.vein == 6u) {
        refl *= 1.0 - 0.5 * old_smooth(0.62, 0.74, old_noise(p * 60.0)) * built_seen(0.015, px);
        refl *= 1.0 + 0.10 * old_noise(vec3f(p.x * 5.0, p.y * 5.0, p.z * 0.35));
      }
    }
    case 2u: {
      let h = built_coat(p, px);
      let e = max(px * 0.7, 0.004);
      var g = vec3f(built_coat(p + vec3f(e, 0.0, 0.0), px) - h, built_coat(p + vec3f(0.0, e, 0.0), px) - h, built_coat(p + vec3f(0.0, 0.0, e), px) - h) / e;
      g -= ng * dot(g, ng);
      n = normalize(n - g * m.bump);
      let run = old_noise(vec3f(p.x * 7.0, p.y * 7.0, p.z * 0.5));
      let bare = old_smooth(0.42, 0.50, old_fbm(p * 1.1 + vec3f(3.0, 8.0, 1.0), 5) + 0.12 * run) * grain;
      refl *= 1.0 + 0.10 * h + 0.07 * run * grain;
      refl = mix(refl, refl * vec3f(0.66, 0.60, 0.52), bare);
    }
    case 3u: {
      let q = uv;
      let c = vec2f(floor(q.x * 3.1), floor(q.y * 0.9));
      let knot = 0.5 + 0.5 * old_noise(vec3f(c.x * 1.37 + 0.31, c.y * 1.71 + 0.17, 2.0));
      let warp = 0.6 * old_noise(vec3f(q.x * 9.0, q.y * 0.7, 1.0)) + 0.3 * knot;
      let ring = old_noise(vec3f(q.x * 55.0 + warp * 5.0, q.y * 1.1, 4.0));
      let fine = old_noise(vec3f(q.x * 310.0 + warp * 9.0, q.y * 4.0, 9.0));
      let crack = old_smooth(0.60, 0.78, old_noise(vec3f(q.x * 26.0 + warp, q.y * 0.8, 6.0)) + 0.25 * old_noise(vec3f(q.x * 90.0, q.y * 2.2, 8.0)));
      let s = built_seen(0.012, px);
      refl *= max(1.0 + grain * (0.28 * ring * built_seen(0.02, px) + 0.20 * fine * built_seen(0.0035, px)), 0.3) * (1.0 - 0.72 * crack * s * grain);
      refl *= 1.0 + 0.16 * old_noise(vec3f(q.x * 2.0, q.y * 0.35, 3.0));
      n = normalize(n + (at.a * old_noise(p * 40.0) + at.b * old_noise(p * 40.0 + 9.0)) * (0.12 * m.bump * 60.0 * s * (0.3 + abs(ring))));
    }
    case 4u: {
      let f = old_noise(vec3f(uv.x * 160.0, uv.y * 3.0, 1.0)) + 0.7 * old_noise(vec3f(uv.x * 420.0, uv.y * 7.0, 5.0)) * built_seen(0.004, px);
      let a = built_seen(0.012, px);
      refl *= max(1.0 + 0.38 * a * f * grain, 0.25);
      n = normalize(n + at.a * (0.30 * a * f));
    }
    case 5u: {
      let r = old_fbm(p * 1.7, 5) + 0.35 * old_noise(vec3f(p.x * 9.0, p.y * 9.0, p.z * 0.6));
      let w = old_smooth(0.62 - 1.1 * grain, 0.74 - 1.1 * grain, r);
      let pit = old_noise(p * 120.0) * built_seen(0.01, px);
      refl = mix(refl * (1.0 + 0.05 * r), vec3f(0.165, 0.062, 0.026) * (1.0 + 0.5 * old_noise(p * 13.0) + 0.3 * pit), w);
      rough = rough * (1.0 - w) + 0.85 * w;
      n = normalize(n + (at.a * old_noise(p * 1.3) + at.b * old_noise(p * 1.3 + 4.0)) * m.bump + (at.a * pit) * (0.2 * w));
    }
    default: {
      let f = old_noise(p * 1.9) * 0.6 + 0.4 * old_noise(p * 6.0);
      n = normalize(n + (at.a * f + at.b * old_noise(p * 2.3 + 4.0)) * m.bump);
      refl *= 1.0 + 0.10 * f * grain + 0.2 * old_noise(vec3f(uv.x * 900.0, uv.y * 900.0, 1.0)) * built_seen(0.002, px);
    }
  }
  if (m.lichen > 0.0 && m.vein != 5u) {
    let li = 0.6 * old_noise(p * 1.1 + 2.0) + 0.5 * old_noise(p * 6.1) + 0.4 * old_noise(p * 17.0) * built_seen(0.05, px) + 0.3 * old_noise(p * 55.0) * built_seen(0.015, px);
    let w = old_smooth(0.72, 0.84, li + 0.75 * m.lichen + 0.12 * n.z) * 0.8;
    if (w > 0.0) {
      let hue = old_noise(p * 3.7);
      let c = select(select(vec3f(0.20, 0.215, 0.165), vec3f(0.33, 0.33, 0.285), hue > -0.15), vec3f(0.36, 0.23, 0.045), hue > 0.5);
      refl = mix(refl, c * (1.0 + 0.25 * old_noise(p * 90.0) * built_seen(0.01, px)), w);
      rough = 0.95;
    }
  }
  let moss = m.moss * min(open, 2.0);
  if (moss > 0.0 && m.vein != 5u) {
    let k = 0.55 * old_fbm(p * 2.1, 4) + 0.35 * old_noise(p * 23.0) * built_seen(0.04, px) + 0.75 * n.z + 0.12 * n.y;
    let w = old_smooth(0.0, 0.25, k - 1.05 + moss) * 0.95;
    if (w > 0.0) {
      let q = p * 300.0;
      let s = built_seen(0.004, px);
      refl = mix(refl, mix(vec3f(0.040, 0.060, 0.012), vec3f(0.110, 0.125, 0.030), old_sat(0.5 + 0.6 * old_noise(p * 8.0))) * (0.85 + 0.3 * old_noise(q) * s), w);
      n = normalize(n + vec3f(old_noise(q), old_noise(q + vec3f(9.0, 3.0, 1.0)), old_noise(q + vec3f(2.0, 8.0, 5.0))) * (0.5 * w * s));
      rough = 1.0;
    }
  }
  return Dressed(refl, m.tran * col, n, rough);
}
// Rain and snow of the old picture (draw/main.rs, weather and the end of dress), kept where a lamp has its light: emit.x how wet, emit.y how much snow.
fn built_weathered(m: OldMat, d: Dressed, p: vec3f, ng: vec3f) -> Dressed {
  var o = d;
  let wet = m.emit.x;
  let snow = m.emit.y;
  if (wet > 0.0) {
    let l = dot(o.refl, vec3f(0.2126, 0.7152, 0.0722));
    o.refl *= 1.0 - wet * (0.52 - 0.35 * l);
    o.rough *= 1.0 - 0.52 * wet;
  }
  if (snow > 0.0) {
    let w = old_smooth(0.92 - 0.75 * snow, 1.08 - 0.75 * snow, o.n.z + 0.22 * old_noise(p * 3.0) + 0.16 * old_noise(p * 17.0) - 0.42);
    old_most = 0.90;
    if (w > 0.0) {
      o.refl = mix(o.refl, vec3f(0.84, 0.86, 0.885), w);
      o.rough = mix(o.rough, 0.7, w);
      let q = p * 60.0;
      o.n = normalize(o.n + vec3f(old_noise(q), old_noise(q + vec3f(9.0, 3.0, 1.0)), 0.0) * (0.12 * w));
    }
  }
  return o;
}
fn built_pane_h(p: vec3f) -> f32 { return old_noise(p * 5.0) + 0.35 * old_noise(p * 17.0); }
// `open` comes halved: the makers go to 2, a corner keeps 1.
fn built_matter(m: OldMat, col: vec3f, open: f32, uv: vec2f, p: vec3f, ng: vec3f, px: f32) -> Matter {
  if (m.kind == 22u) { return old_matter(m, Dressed(vec3f(0.0), vec3f(0.0), ng, 1.0), m.refl * col); }
  if (m.kind == 23u) {
    // Water at a level of its own: its bed is out of sight, what is seen is the sky in it and a little light from below.
    let at = old_basis(ng);
    let n = normalize(ng + (at.a * old_noise(p * 1.7) + at.b * old_noise(p * 1.7 + 5.3)) * (0.5 * m.bump * built_seen(0.6, px)));
    var out = old_matter(m, Dressed(vec3f(0.006, 0.009, 0.007) * col, vec3f(0.0), n, 0.05), vec3f(0.0));
    maker_mirror = old_bands(vec3f(0.02));
    return out;
  }
  if (m.kind == 21u) {
    // Old glass bends what it mirrors, plate glass hardly. Both faces mirror (0.043 straight on); the rest goes on into the room, tinted (engine/surface/more.ts).
    let at = old_basis(ng);
    let f1 = 2.0 * 0.043 / 1.043;
    let n = normalize(ng + (at.a * built_pane_h(p) + at.b * built_pane_h(p + 3.7)) * (0.02 * m.bump));
    var out = old_matter(m, Dressed(vec3f(0.0), vec3f(0.0), n, 0.05), vec3f(0.0));
    maker_mirror = old_bands(max(f1, m.f0) * mix(vec3f(1.0), m.refl, min(m.f0 * 8.0, 1.0)));
    pane_through = max((1.0 - max(f1, m.f0)) * old_bands(m.tran * col), vec3f(1e-4));
    return out;
  }
  return old_matter(m, built_weathered(m, built_dress(m, col, 2.0 * open, uv, p, ng, px), p, ng), vec3f(0.0));
}

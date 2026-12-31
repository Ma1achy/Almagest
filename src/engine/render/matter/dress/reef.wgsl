// source: cloud/reef-life living-ground/draw/src/sea.rs dress, noise_hash, cells3, nv3; its sixteen bands are read at 610, 550 and 465 nm
fn reef_hash(q: vec3f, s: u32) -> f32 {
  let c = bitcast<vec3u>(vec3i(q));
  var h = (c.x * 0x8da6b343u) ^ (c.y * 0xd8163841u) ^ (c.z * 0xcb1ab31fu) ^ (s * 0x9E3779B1u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) >> 8u) / 16777216.0;
}
struct ReefCell { nearest: f32, to: vec3f, id: f32 }
fn reef_cells(p: vec3f) -> ReefCell {
  let c = floor(p);
  var best = 9.0;
  var o = ReefCell(3.0, vec3f(0.0), 0.0);
  for (var k = -1; k < 2; k++) { for (var j = -1; j < 2; j++) { for (var i = -1; i < 2; i++) {
    let q = c + vec3f(f32(i), f32(j), f32(k));
    let d = q + 0.12 + 0.76 * vec3f(reef_hash(q, 1u), reef_hash(q, 2u), reef_hash(q, 3u)) - p;
    let l = dot(d, d);
    if (l < best) { best = l; o.to = d; o.id = reef_hash(q, 4u); }
  } } }
  o.nearest = sqrt(best);
  return o;
}
fn reef_three(p: vec3f) -> vec3f { return stuff_three(p, vec3f(31.3, 7.7, 3.1), vec3f(2.9, 18.1, 45.7)); }
fn reef_matter(o: u32, amounts: vec3f, open: f32, uv: vec2f, p: vec3f, n0: vec3f, fp: f32) -> Matter {
  let thin = old_f(o + 10u);
  let bump = old_f(o + 14u);
  let fine = old_f(o + 15u);
  let skin = u32(old_f(o + 16u));
  var mirror = old_f(o + 11u);
  var rough = old_f(o + 12u);
  var d1 = amounts.x;
  var d2 = amounts.y;
  var base = 1.0;
  var n = n0;
  let q = p * fine;
  let see = old_smooth(1.6, 0.35, fp * fine);
  switch skin {
    case 1u: {
      let row = floor(uv.y);
      let x = uv.x + select(0.0, 0.5, (i32(row) & 1) == 0);
      let cx = floor(x);
      let f = vec2f(x - cx - 0.5, uv.y - row);
      let edge = sqrt(f.x * f.x * 3.2 + (f.y - 0.15) * (f.y - 0.15));
      let side = old_basis(n);
      let tilt = vec2f(f.x * 0.30 + 0.10 * (reef_hash(vec3f(cx, row, 1.0), 9u) - 0.5), 0.12 * (reef_hash(vec3f(cx, row, 1.0), 5u) - 0.5)) * see * bump;
      n = normalize(n + side.a * tilt.x + side.b * tilt.y);
      d2 += 0.35 * see * old_smooth(0.72, 0.95, edge);
      mirror *= 1.0 - 0.5 * see * old_smooth(0.7, 0.95, edge);
      rough = min(rough + 0.10 * (1.0 - see), 1.0);
    }
    case 2u: {
      let g = old_fbm(q, 3);
      n = normalize(n + (reef_three(q * 2.3) * 0.8 + reef_three(q) * 0.7) * (bump * see));
      let k = old_fbm(p * (fine * 0.11), 4);
      d2 *= max(1.0 + 0.9 * k + 0.6 * g * see, 0.05);
      d1 *= max(1.0 - 0.5 * k, 0.1);
      base *= 1.0 + 0.25 * g * see;
    }
    case 3u: {
      let f = abs(fract(uv.x * fine) - 0.5) * 2.0;
      d1 *= 1.0 + 0.25 * old_smooth(0.6, 1.0, f) + 0.25 * old_noise(vec3f(uv.x * 5.0, uv.y * 9.0, 1.0));
      n = normalize(n + old_basis(n).a * (bump * (f - 0.5)));
    }
    case 4u: {
      let c = reef_cells(q);
      let e = c.to - n * dot(c.to, n);
      let pit = old_smooth(0.42, 0.18, c.nearest);
      let rim = old_smooth(0.18, 0.36, c.nearest) * old_smooth(0.62, 0.46, c.nearest);
      n = normalize(n + e * (bump * see * (rim * 1.4 - pit * 1.2) / max(length(e), 1e-4)));
      d1 *= 1.0 + see * (0.75 * pit - 0.45 * rim) + 0.15 * (c.id - 0.5) * see;
      base *= 1.0 - 0.30 * pit * see;
      d1 *= 1.0 + 0.22 * old_fbm(p * 13.0, 3);
    }
    case 5u: {
      let g = old_noise(q) * see;
      let k = reef_hash(floor(q * 1.7), 3u);
      base *= 1.0 + 0.16 * g + 0.30 * (k - 0.5) * see;
      d2 *= 1.0 + 0.9 * old_fbm(p * 3.1, 4) + select(0.0, 5.0 * see, k > 0.93);
      n = normalize(n + reef_three(q) * (bump * see));
    }
    case 6u: {
      let g = old_fbm(q, 4);
      d1 = min(d1 * (1.0 + 0.5 * g * see), 1.0);
      base *= 1.0 + 0.20 * g * see * min(d1 + d2, 1.0);
      n = normalize(n + reef_three(q) * (bump * see * min(d1 + d2, 1.0)));
    }
    default: {
      if (bump > 0.0 || fine > 0.0) {
        let g = old_fbm(q, 4);
        n = normalize(n + reef_three(q) * (bump * see) + reef_three(q * 2.7) * (bump * 0.6 * old_smooth(1.6, 0.35, fp * fine * 2.7)));
        d1 *= 1.0 + 0.30 * g * see + 0.20 * old_fbm(p * (fine * 0.09), 3);
        base *= 1.0 + 0.10 * g * see;
      }
    }
  }
  if (dot(n, n0) < 0.05) { n = normalize(n + n0 * (0.05 - dot(n, n0))); }
  d1 = max(d1, 0.0);
  d2 = max(d2, 0.0);
  let bone = old_v(o + 1u) * base;
  let takes = d1 * old_v(o + 4u) + d2 * old_v(o + 7u);
  var refl = min(bone, vec3f(0.92)) * exp(-takes);
  if (skin == 6u) {
    let a = min(d1, 1.0);
    let b = min(d2, 1.0 - a);
    refl = bone * ((1.0 - a - b) + a * exp(-old_v(o + 4u)) + b * exp(-old_v(o + 7u)));
  }
  refl *= (1.0 - thin * 0.75) * (1.0 - min(mirror, 0.95));
  let through = select(vec3f(0.0), thin * exp(-0.75 * takes), thin > 0.0);
  let cream = mirror * (0.35 + 0.65 * exp(-(0.5 * d1 * old_v(o + 4u) + d2 * old_v(o + 7u)))) * exp(-0.6 * d2 * old_v(o + 7u));
  corner_sky = min(corner_sky, open);
  let made = old_matter(OldMat(4u, 0u, 0u, refl, through, rough, old_f(o + 13u), 0.0, 0.0, 0.0, 0.0, 0.0, vec3f(0.0)), Dressed(refl, through, n, rough), old_v(o + 17u) * amounts.z);
  if (mirror > 0.0) { maker_mirror = old_bands(cream); }
  tissue.front = 0.004;
  tissue.plain = n0;
  return made;
}

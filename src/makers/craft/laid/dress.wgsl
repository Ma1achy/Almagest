// Colours and small relief of what the old makers of alien worlds make: `dress` of living-ground/draw/src/main.rs and `rock`, `melt` of more.rs (cloud/wild-worlds a1f5b459d), line by line.
// Its three colours are the maker's own, at 610, 550 and 465 nm. OLD_COLOURS, the rows of those colours among the substances, comes from dress.ts. No kind 1: baked bark belongs to the trees.
// p: metres, at rest; n: a unit vector; fp: metres a pixel covers there.
struct OldMat { kind: u32, vein: u32, tex: u32, refl: vec3f, tran: vec3f, rough: f32, f0: f32, nv: f32, bump: f32, moss: f32, spot: f32, lichen: f32, emit: vec3f }
struct Dressed { refl: vec3f, tran: vec3f, n: vec3f, rough: f32 }

fn old_hash(x: i32, y: i32, z: i32) -> f32 {
  var h = (bitcast<u32>(x) * 0x8da6b343u) ^ (bitcast<u32>(y) * 0xd8163841u) ^ (bitcast<u32>(z) * 0xcb1ab31fu);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) & 0xffffffu) / 8388608.0 - 1.0;
}
fn old_noise(p: vec3f) -> f32 {
  let c = floor(p);
  let t = p - c;
  let w = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  let i = vec3i(c);
  let a = mix(mix(old_hash(i.x, i.y, i.z), old_hash(i.x + 1, i.y, i.z), w.x), mix(old_hash(i.x, i.y + 1, i.z), old_hash(i.x + 1, i.y + 1, i.z), w.x), w.y);
  let b = mix(mix(old_hash(i.x, i.y, i.z + 1), old_hash(i.x + 1, i.y, i.z + 1), w.x), mix(old_hash(i.x, i.y + 1, i.z + 1), old_hash(i.x + 1, i.y + 1, i.z + 1), w.x), w.y);
  return mix(a, b, w.z);
}
fn old_fbm(p0: vec3f, n: i32) -> f32 {
  var p = p0;
  var a = 0.5;
  var s = 0.0;
  for (var i = 0; i < n; i++) { s += a * old_noise(p); a *= 0.5; p = vec3f(p.x * 1.6 + p.y * 1.2 + 3.7, p.y * 1.6 - p.x * 1.2 + 1.3, p.z * 2.0 + 5.1); }
  return s;
}
fn old_h1(i: i32, s: i32) -> f32 {
  var h = (bitcast<u32>(i) * 0x8da6b343u) ^ (bitcast<u32>(s) * 0xd8163841u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) & 0xffffffu) / 16777216.0;
}
fn old_sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
// Also for a step that falls: a over b.
fn old_smooth(a: f32, b: f32, x: f32) -> f32 { let t = old_sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
struct OldBasis { a: vec3f, b: vec3f }
fn old_basis(n: vec3f) -> OldBasis {
  let s = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (s + n.z);
  let b = n.x * n.y * a;
  return OldBasis(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y));
}
// The finest veins: distance to the nearest wall of their cells, 0 at the wall.
fn old_cells(x: f32, y: f32) -> f32 {
  let i = floor(x);
  let j = floor(y);
  var a = 9.0;
  var b = 9.0;
  for (var q = -1; q < 2; q++) { for (var p = -1; p < 2; p++) {
    let u = i + f32(p);
    let v = j + f32(q);
    let dx = u + 0.5 + 0.45 * old_noise(vec3f(u * 7.31 + 0.5, v * 5.17 + 0.5, 1.5)) - x;
    let dy = v + 0.5 + 0.45 * old_noise(vec3f(u * 7.31 + 0.5, v * 5.17 + 0.5, 8.5)) - y;
    let d = dx * dx + dy * dy;
    if (d < a) { b = a; a = d; } else if (d < b) { b = d; }
  } }
  return sqrt(b) - sqrt(a);
}
// The nearest cell in the plane: distance to its edge, its number, and the way to its middle.
fn old_block(x: f32, y: f32, s: i32) -> vec4f {
  let i = i32(floor(x));
  let j = i32(floor(y));
  var a = 9.0;
  var b = 9.0;
  var o = vec3f(0.0);
  for (var q = -1; q < 2; q++) { for (var p = -1; p < 2; p++) {
    let u = i + p;
    let v = j + q;
    let id = (u * 7919) ^ (v * 104729);
    let dx = f32(u) + 0.1 + 0.8 * old_h1(id, s) - x;
    let dy = f32(v) + 0.1 + 0.8 * old_h1(id, s + 1) - y;
    let d = dx * dx + dy * dy;
    if (d < a) { b = a; a = d; o = vec3f(old_h1(id, s + 2), dx, dy); } else if (d < b) { b = d; }
  } }
  return vec4f(sqrt(b) - sqrt(a), o);
}
struct OldFace { h: f32, tone: f32, other: f32, dark: f32 }
// Rock at a point in space: beds of uneven thickness, joints that stop at the beds, thin laminae, and a break whose height falls as length^0.8.
fn old_face(p: vec3f, l: f32, fp: f32) -> OldFace {
  let z = p.z + 0.07 * p.x - 0.04 * p.y + 0.55 * l * old_noise(p * (0.16 / l)) + 0.10 * l * old_noise(p * (0.9 / l));
  let b = z / l + 0.75 * old_noise(vec3f(0.3, 0.7, z / (2.6 * l)));
  let i = floor(b);
  let f = b - i;
  let bed = i32(i);
  let hard = old_h1(bed, 5);
  let e = min(f, 1.0 - f) * l;
  var o = OldFace(0.0, 0.86 + 0.28 * old_h1(bed, 3), old_smooth(0.45, 0.8, hard), 0.0);
  let w = 0.9 + 0.9 * old_h1(bed, 7);
  if (fp > l * 0.8) { let k = old_sat((fp / l - 0.8) * 0.7); o.tone = o.tone * (1.0 - k) + k; o.other = o.other * (1.0 - k) + 0.42 * k; }
  let q = vec2f(p.x / (l * w) + 0.12 * old_noise(p * (0.8 / l)), p.y / (l * w) + 0.12 * old_noise(p * (0.8 / l) + vec3f(3.0, 9.0, 1.0)));
  let c = old_block(q.x + old_h1(bed, 9) * 50.0, q.y + 0.3 * z / l, bed & 1023);
  let gi = c.y;
  let g = c.x * l * w;
  let open = 0.012 * l + fp;
  o.dark = min(0.75 * old_smooth(open * 1.6, 0.0, g) * (0.35 + 0.65 * old_h1(i32(gi * 4096.0), 11)) + 0.8 * old_smooth(open * 2.0, 0.0, e) * old_h1(bed, 13), 1.0) * old_sat(1.2 - fp / (0.05 * l));
  o.tone *= 0.92 + 0.16 * gi;
  o.h += l * 0.10 * (gi - 0.5) * old_smooth(0.0, 0.06 * l, g) + 0.10 * l * (c.z * (old_h1(i32(gi * 9999.0), 1) - 0.5) + c.w * (old_h1(i32(gi * 9999.0), 2) - 0.5)) - 0.05 * l * o.dark + 0.05 * l * hard * old_smooth(0.0, 0.08 * l, e);
  let lam = old_noise(vec3f(p.x / (1.7 * l), p.y / (1.7 * l), z / (0.045 * l)));
  let s = old_sat(1.5 - fp / (0.03 * l));
  o.h += 0.010 * l * lam * s * (1.0 - 0.7 * hard);
  o.tone *= 1.0 + 0.10 * lam * s;
  var a = 0.11 * pow(l, 0.8);
  var k = 1.3 / l;
  for (var n = 0; n < 9 && 1.0 / k > 1.4 * fp; n++) {
    let v = old_noise(p * k + vec3f(f32(n) * 7.1, 3.0, 1.0));
    o.h += a * v;
    if (n < 5) { o.tone *= 1.0 + 0.07 * v; }
    a *= 0.55;
    k *= 2.17;
  }
  return o;
}
fn old_rock(m: OldMat, c1: vec3f, c2: vec3f, p: vec3f, n0: vec3f, fp: f32) -> Dressed {
  let l = m.nv;
  let f = old_face(p, l, fp);
  let e = max(0.004, fp * 0.8);
  var g = vec3f(old_face(p + vec3f(e, 0.0, 0.0), l, fp).h - f.h, old_face(p + vec3f(0.0, e, 0.0), l, fp).h - f.h, old_face(p + vec3f(0.0, 0.0, e), l, fp).h - f.h) * (m.bump / e);
  g -= n0 * dot(g, n0);
  var n = normalize(n0 - g * min(1.0, 1.3 / max(length(g), 1e-6)));
  var c = mix(c1, c2, f.other) * f.tone * (1.0 - 0.72 * f.dark);
  c *= 1.0 + 0.16 * (old_noise(p * (0.21 / l)) + 0.5 * old_noise(p * (0.77 / l)));
  let r = old_smooth(0.15, 0.75, old_noise(p * (0.5 / l) + vec3f(4.0, 1.0, 8.0)) + 0.35 * old_noise(p * (2.3 / l)));
  c = mix(c, c * vec3f(1.28, 1.0, 0.72), 0.55 * r);
  let steep = old_smooth(0.55, 0.15, abs(n0.z));
  let s = old_noise(vec3f(p.x * 0.45, p.y * 0.45, p.z * 0.035)) + 0.6 * old_noise(vec3f(p.x * 1.5, p.y * 1.5, p.z * 0.09)) + 0.5 * old_noise(p * 0.35);
  c *= 1.0 - m.spot * 0.62 * steep * old_smooth(0.1, 0.75, s);
  var rough = 0.88 - 0.25 * m.spot * steep * old_smooth(0.3, 0.9, s);
  let lk = old_noise(p * 1.9) + 0.6 * old_noise(p * 5.7) + 0.4 * old_noise(p * 17.0);
  let w = old_smooth(0.35, 0.6, lk + m.lichen - 0.45) * m.lichen * old_sat(1.2 - fp * 2.5);
  c = mix(c, select(vec3f(0.29, 0.31, 0.26), vec3f(0.34, 0.29, 0.13), old_noise(p * 1.1) > 0.25) * (1.0 + 0.25 * old_noise(p * 40.0)), 0.7 * w);
  let k = 1.15 * n0.z + 0.30 * n.z + 0.34 * old_noise(p * (0.45 / l)) + 0.22 * old_noise(p * (1.7 / l)) + 0.18 * old_noise(p * 6.0) * old_sat(1.3 - fp * 6.0);
  let v = old_smooth(0.72, 1.10, k + m.moss) * old_sat(m.moss * 2.0);
  if (v > 0.0) {
    let t = 0.5 + 0.5 * old_noise(p * 3.3) + 0.3 * old_noise(p * 23.0);
    c = mix(c, mix(vec3f(0.030, 0.052, 0.012), vec3f(0.095, 0.115, 0.032), old_sat(t)), v);
    rough = 1.0;
    if (fp < 0.05) { let q = p * 55.0; n = normalize(n + vec3f(old_noise(q), old_noise(q + vec3f(9.0, 3.0, 1.0)), old_noise(q + vec3f(2.0, 8.0, 5.0))) * (0.5 * v)); }
  }
  return Dressed(c, vec3f(0.0), n, rough * m.rough);
}
// Ground that melted and froze to glass: flow bands, plates split by cooling, curved breaks at their rims, dust in the low parts.
fn old_melt(m: OldMat, c: vec3f, p: vec3f, n0: vec3f, fp: f32) -> Dressed {
  let l = m.nv;
  let dusty = m.moss;
  let w = vec2f(old_noise(p * (0.6 / l)), old_noise(p * (0.6 / l) + vec3f(7.0, 1.0, 3.0))) * 0.22;
  let a = old_block(p.x / l + w.x, p.y / l + w.y, 71);
  let b = old_block(p.x / (0.27 * l) + w.y, p.y / (0.27 * l), 72);
  let id = a.y;
  let g = select(a.x, min(a.x, b.x * 0.27 / 0.9), id > 0.45) * l;
  let band = old_noise(vec3f(p.x * 0.9 / l + 2.2 * old_noise(p * (0.5 / l)), p.y * 3.8 / l, 1.0)) + 0.5 * old_noise(vec3f(p.x * 2.1 / l, p.y * 11.0 / l, 4.0));
  let lie = old_noise(p * (0.33 / l)) + 0.5 * old_noise(p * (1.1 / l)) + 0.35 * old_noise(p * (4.1 / l)) + 0.22 * old_noise(p * (17.0 / l));
  let crack = old_smooth(0.03 + fp, 0.0, g);
  let d = old_sat(old_smooth(0.28, 0.62, lie + 1.1 * dusty - 0.45 + 0.8 * old_smooth(0.16 * l, 0.0, g) * dusty) + 0.9 * crack * dusty);
  let tilt = vec3f(a.z * (id - 0.5) + 0.5 * (b.y - 0.5), a.w * (0.5 - id) + 0.3 * (b.y - 0.5), 0.0) * 0.10;
  let chip = old_smooth(0.09 * l, 0.0, g) * (0.5 + 0.5 * old_noise(p * (9.0 / l)));
  let wave = vec3f(old_noise(p * (2.7 / l)), old_noise(p * (2.7 / l) + vec3f(4.0, 9.0, 1.0)), 0.0) * 0.045 + vec3f(old_noise(p * (21.0 / l)), old_noise(p * (21.0 / l) + vec3f(4.0, 9.0, 1.0)), 0.0) * (0.02 + 0.25 * chip);
  let grain = vec3f(old_noise(p * 140.0), old_noise(p * 140.0 + vec3f(3.0, 1.0, 8.0)), 0.0) * (0.35 * old_sat(1.4 - fp * 90.0));
  let glass = c * (1.0 + 0.45 * band) * (1.0 - 0.7 * crack) + vec3f(0.03) * chip;
  return Dressed(mix(glass, m.tran * (1.0 + 0.16 * old_noise(p * 3.0) + 0.14 * old_noise(p * 60.0)), d), vec3f(0.0), normalize(n0 + (tilt + wave) * (1.0 - d) + grain * d), (0.10 + 0.14 * id + 0.35 * chip) * (1.0 - d) + 0.95 * d);
}
// Ground asked at any size (wild-worlds/draw/wild.rs `earth`): relief and shade of every size from hills down to a pixel, none finer. deep: strength of relief.
struct OldEarth { tone: f32, two: f32, n: vec3f }
fn old_earth(p: vec3f, n0: vec3f, deep: f32, fp: f32) -> OldEarth {
  var l = 2600.0;
  while (l * 0.5 > 400.0 * max(fp, 0.02) && l > 60.0) { l *= 0.5; }
  var g = vec3f(0.0);
  var tone = 0.0;
  var two = 0.0;
  for (var i = 0; i < 13 && l > 2.0 * fp && l > 0.012; i++) {
    let q = p / l + vec3f(f32(i) * 3.7, f32(i) * 1.3, 5.0);
    let w = old_sat(l / (2.0 * fp) - 1.0);
    let h = old_noise(q);
    g += vec3f(old_noise(q + vec3f(0.18, 0.0, 0.0)) - h, old_noise(q + vec3f(0.0, 0.18, 0.0)) - h, old_noise(q + vec3f(0.0, 0.0, 0.18)) - h) * (w * deep * 0.20 / 0.18);
    tone += w * h * 0.13;
    if (i < 6) { two += w * old_noise(q * 0.7 + vec3f(9.0, 2.0, 4.0)) * 0.5; }
    l *= 0.47;
  }
  g -= n0 * dot(g, n0);
  return OldEarth(max(1.0 + tone, 0.35), old_sat(0.5 + two), normalize(n0 - g * min(1.0, 1.2 / max(length(g), 1e-6))));
}

// col: the corner's factor on both colours; open: its openness.
fn old_dress(m: OldMat, col: vec3f, open: f32, uv: vec2f, p: vec3f, n0: vec3f, fp: f32) -> Dressed {
  var n = n0;
  var refl = m.refl * col;
  var tran = m.tran * col;
  var rough = m.rough;
  let u = uv.x;
  let v = uv.y;
  let ab = old_basis(n);
  switch m.kind {
    case 0u: {
      if (m.vein == 4u) {
        let q = u * (7.0 + 5.0 * v) + 0.5 * old_noise(vec3f(u * 4.0, v * 6.0, 1.0));
        let l = old_smooth(0.62, 0.98, abs(q - floor(q) - 0.5) * 2.0) * old_smooth(1.0, 0.3, v);
        refl *= 1.0 - 0.13 * l;
        tran *= (1.0 - 0.30 * l) * (1.0 + 0.12 * old_noise(vec3f(u * 6.0, v * 9.0, 4.0)));
        let k = 0.11 * m.nv;
        n = normalize(n + ab.a * (k * old_noise(vec3f(u * 11.0, v * 5.0, 3.0))) + ab.b * (k * old_noise(vec3f(u * 11.0, v * 5.0, 9.0))));
      } else if (m.vein > 0u) {
        let mid = pow(1.0 - min(abs(u) / 0.05, 1.0), 2.0);
        var side = 0.0;
        if (m.vein == 1u) { let q = (v - 0.32 * abs(u)) * m.nv; side = old_smooth(0.86, 1.0, abs(q - floor(q) - 0.5) * 2.0) * old_smooth(1.0, 0.6, abs(u)); }
        else if (m.vein == 2u) { let q = u * m.nv; side = old_smooth(0.6, 1.0, abs(q - floor(q) - 0.5) * 2.0) * 0.6; }
        else { let a = atan2(abs(u), v + 0.02) * m.nv; side = old_smooth(0.9, 1.0, abs(a - floor(a) - 0.5) * 2.0); }
        let w = old_sat(mid + 0.45 * side);
        var net = 0.0;
        if (m.vein != 2u) { net = old_smooth(0.16, 0.02, old_cells(u * 9.0, v * 24.0)) * (1.0 - w); }
        tran *= 1.0 - 0.05 * net;
        refl *= 1.0 + 0.03 * net;
        refl = mix(refl, min(refl * 1.45 + vec3f(0.02), max(vec3f(0.30, 0.34, 0.22), refl)), 0.6 * w);
        tran *= 1.0 - 0.5 * w;
        let b = old_noise(vec3f(u * 9.0, v * 30.0, 0.5));
        refl *= 1.0 + 0.10 * b;
        tran *= 1.0 + 0.10 * b;
        if (m.spot > 0.0) {
          let e = min(u * u, 1.0) * 0.30 + 0.22 * v * v;
          let sick = 0.5 + 0.5 * old_noise(p * 2.7);
          let k = 0.62 * old_noise(p * 41.0) + 0.38 * old_noise(p * 97.0) + e;
          let t = old_smooth(1.0 - m.spot * (0.5 + sick), 1.16 - m.spot * (0.5 + sick), k);
          let y = m.spot * old_sat(old_noise(p * 9.0) + 0.2);
          refl *= vec3f(1.0 + 0.7 * y, 1.0 + 0.22 * y, 1.0);
          tran *= vec3f(1.0 + 0.5 * y, 1.0 + 0.1 * y, 1.0);
          refl = mix(refl, vec3f(0.15, 0.088, 0.035), 0.8 * t);
          tran = mix(tran, vec3f(0.05, 0.02, 0.004), 0.8 * t);
        }
        n = normalize(n + ab.a * (0.10 * old_noise(vec3f(u * 5.0, v * 16.0, 3.0))) + ab.b * (0.10 * old_noise(vec3f(u * 5.0, v * 16.0, 9.0))));
      }
    }
    case 2u: {
      if (open < 0.97) {
        let w = 1.0 - open;
        let q = vec3f(p.x / 8.5, p.y / 8.5, p.z / 14.0);
        let h = old_noise(q) + 0.45 * old_noise(q * 2.7);
        let x = q + vec3f(0.12, 0.0, 0.0);
        let y = q + vec3f(0.0, 0.12, 0.0);
        let t = vec3f(old_noise(x) + 0.45 * old_noise(x * 2.7) - h, old_noise(y) + 0.45 * old_noise(y * 2.7) - h, 0.0) * (0.55 / 0.12);
        refl *= 1.0 - w * 0.42 + w * 0.42 * max(h * 1.1, -1.0);
        n = normalize(n - t * w);
      } else {
        refl *= 1.0 + 0.30 * old_fbm(p * 1.1, 3) + 0.45 * old_fbm(p * 17.0, 5);
        if (m.bump > 0.0) {
          let e = 0.004;
          let h = old_fbm(p * 14.0, 6) + 0.5 * old_fbm(p * 1.7, 3);
          let x = p + vec3f(e, 0.0, 0.0);
          let y = p + vec3f(0.0, e, 0.0);
          let z = p + vec3f(0.0, 0.0, e);
          n = normalize(n - vec3f(old_fbm(x * 14.0, 6) + 0.5 * old_fbm(x * 1.7, 3) - h, old_fbm(y * 14.0, 6) + 0.5 * old_fbm(y * 1.7, 3) - h, old_fbm(z * 14.0, 6) + 0.5 * old_fbm(z * 1.7, 3) - h) * (m.bump / e * old_sat(1.6 - fp * 40.0)));
        }
        if (m.moss > 0.0) { let w = old_smooth(0.35, 0.5, old_fbm(p * 9.0, 5) + 0.5 * n.z - 0.5 + m.moss); refl = mix(refl, select(vec3f(0.07, 0.10, 0.025), vec3f(0.24, 0.26, 0.19), old_noise(p * 5.0) > 0.1), w * 0.85); }
      }
    }
    case 5u: { return old_rock(m, refl, tran, p, n, max(fp, 0.0015)); }
    // Stone whose colours came from its maker with its corners, and its small relief (rock-world/draw, `made_of`). tex: 0 ground, 1 block, 2 crystal, 3 what grows on walls.
    case 70u: {
      var by = array<vec2f, 3>(vec2f(60.0, 0.14), vec2f(190.0, 0.15), vec2f(520.0, 0.12));
      if (m.tex == 1u) {
        by = array<vec2f, 3>(vec2f(45.0, 0.13), vec2f(130.0, 0.12), vec2f(420.0, 0.09));
        // Crystals in the stone, where a grain covers a pixel.
        if (fp * 260.0 < 1.2) { let w = old_noise(p * 260.0); if (w > 0.55) { refl = mix(refl, vec3f(0.32, 0.31, 0.27), 0.5); rough *= 0.6; } else if (w < -0.62) { refl = mix(refl, vec3f(0.05, 0.055, 0.03), 0.6); } }
      } else if (m.tex == 2u) { by = array<vec2f, 3>(vec2f(90.0, 0.03), vec2f(1.0, 0.0), vec2f(1.0, 0.0)); }
      else if (m.tex == 3u) { by = array<vec2f, 3>(vec2f(38.0, 0.12), vec2f(140.0, 0.10), vec2f(1.0, 0.0)); }
      var g = vec3f(0.0);
      for (var i = 0; i < 3; i++) {
        let f = by[i];
        if (f.y <= 0.0 || fp * f.x >= 0.7) { continue; }
        let q = p * f.x;
        let h = old_noise(q);
        g += vec3f(old_noise(q + vec3f(0.25, 0.0, 0.0)) - h, old_noise(q + vec3f(0.0, 0.25, 0.0)) - h, old_noise(q + vec3f(0.0, 0.0, 0.25)) - h) * (4.0 * f.y);
      }
      n = normalize(n - (g - n * dot(g, n)));
    }
    case 7u: { return old_melt(m, refl, p, n, max(fp, 0.0015)); }
    case 9u: { let e = old_earth(p, n, m.bump, max(fp, 0.002)); refl = mix(refl, refl * m.tran, e.two) * e.tone; tran = vec3f(0.0); n = e.n; }
    case 6u: {
      // Clear crystal, as a surface: what it lets pass is its thickness' worth, the rest its cloudy share. A drawn surface does not bend what lies behind it.
      let q = p * 23.0;
      n = normalize(n + vec3f(old_noise(q), old_noise(q + vec3f(9.0, 3.0, 1.0)), old_noise(q + vec3f(2.0, 8.0, 5.0))) * (0.05 * m.bump) + vec3f(old_noise(p * 90.0), old_noise(p * 90.0 + vec3f(5.0, 5.0, 1.0)), 0.0) * (0.02 * m.bump));
      tran = exp(-m.tran * 0.12) * (1.0 - m.spot) * 0.6;
      refl *= 0.25 + 0.75 * m.spot;
    }
    case 8u: {
      // Soft tissue: caps and stems. uv: round and along; nv: its size, m.
      let w = max(m.nv, 0.002);
      let q = p / w;
      let f = fp / w;
      let fu = select(u * 46.0, u * 34.0, m.vein == 1u);
      let fv = select(v * 3.2, v * 5.0, m.vein == 1u);
      let wob = 1.4 * old_noise(q * 1.3);
      let f1 = old_noise(vec3f(fu + wob, fv, 1.0)) * old_sat(1.6 - 28.0 * f) + 0.6 * old_noise(vec3f(fu * 2.7 + 2.0 * wob, fv * 2.1, 5.0)) * old_sat(1.6 - 76.0 * f) + 0.4 * old_noise(vec3f(fu * 6.1, fv * 5.3, 9.0)) * old_sat(1.6 - 180.0 * f);
      let big = old_noise(q * 1.7 + vec3f(3.0, 1.0, 7.0)) + 0.55 * old_noise(q * 4.3);
      let warts = old_smooth(0.30, 0.52, old_noise(q * 9.0) + 0.45 * old_noise(q * 21.0) * old_sat(1.6 - 42.0 * f)) * m.spot * old_sat(1.6 - 18.0 * f);
      let grain = old_noise(q * 60.0) * old_sat(1.6 - 120.0 * f);
      let scale = old_smooth(0.1, 0.6, old_noise(vec3f(fu * 0.55 + wob, fv * 3.4 - 0.6 * sin(fu), 3.0)) + 0.25 * big) * m.spot * old_sat(1.6 - 16.0 * f) * select(0.55, 0.8, m.vein == 1u);
      let old = old_smooth(0.35, 0.95, big + 0.35 * f1);
      let rim = select(0.0, old_smooth(0.80, 1.0, v), m.vein == 0u);
      let k = 1.0 + 0.17 * f1 + 0.20 * big + 0.08 * grain;
      refl *= k;
      refl = mix(refl, refl * vec3f(0.62, 0.50, 0.40), 0.75 * scale + 0.35 * rim);
      refl = mix(refl, min(refl * 1.5 + vec3f(0.10, 0.095, 0.075), vec3f(0.6)), 0.55 * warts);
      refl = mix(refl, refl * vec3f(0.55, 0.43, 0.30), 0.55 * old);
      tran *= k * (1.0 - 0.55 * scale) * (1.0 - 0.5 * old) * (1.0 + 0.9 * rim);
      var a = 0.0;
      var b = 0.0;
      let f3 = array<vec2f, 3>(vec2f(3.1, 0.16), vec2f(11.0, 0.15), vec2f(37.0, 0.16));
      let o1 = array<vec3f, 3>(vec3f(1.0, 2.0, 3.0), vec3f(4.0, 0.0, 3.0), vec3f(9.0, 2.0, 1.0));
      let o2 = array<vec3f, 3>(vec3f(7.0, 2.0, 3.0), vec3f(1.0, 8.0, 3.0), vec3f(5.0, 5.0, 1.0));
      for (var i = 0u; i < 3u; i++) { let g = f3[i].y * old_sat(1.6 - 2.0 * f3[i].x * f); a += g * old_noise(q * f3[i].x + o1[i]); b += g * old_noise(q * f3[i].x + o2[i]); }
      n = normalize(n + (ab.a * a + ab.b * b) * m.bump + ab.a * (0.18 * f1 * m.bump));
      rough = clamp(m.rough + 0.22 * big + 0.35 * scale + 0.2 * warts + 0.10 * f1, 0.16, 1.0);
    }
    default: {
      if (m.spot > 0.0) {
        let g = old_fbm(p * 55.0, 4);
        let e = vec3f(old_noise(p * 210.0), old_noise(p * 210.0 + vec3f(9.0, 3.0, 1.0)), old_noise(p * 210.0 + vec3f(2.0, 8.0, 5.0)));
        refl *= 1.0 + m.spot * (0.9 * g + 0.25 * e.x);
        n = normalize(n + e * (0.16 * m.spot));
        rough = clamp(rough + 0.15 * g, 0.15, 1.0);
      }
    }
  }
  return Dressed(refl, tran, n, rough);
}

// Light of old_full, the old tracer's sun on a card that faces it, 19.6 of its units: the Sun's in the bands at the Earth, over what its air takes.
const OLD_SUN = 19.6;
const OLD_SUN_OMEGA = 6.794e-5;
// Living tissue does not shine evenly (more.rs `alive`). nv: cosine to the eye.
fn old_alive(p: vec3f, nv: f32, fp: f32) -> f32 {
  var a = 0.5 + 0.55 * old_noise(p * 9.0) + 0.4 * old_noise(p * 37.0) * max(1.0 - fp * 30.0, 0.0);
  if (fp < 0.002) { a += 0.45 * old_noise(p * 310.0) * (1.0 - fp * 500.0); }
  return clamp(a, 0.06, 1.3) * (0.4 + 0.6 * nv);
}
// Three colours into the bands.
fn old_bands(c: vec3f) -> vec3f { return c.r * substance_row(OLD_COLOURS.x).sent + c.g * substance_row(OLD_COLOURS.y).sent + c.b * substance_row(OLD_COLOURS.z).sent; }
var<private> old_most: f32 = 0.66;
fn old_matter(m: OldMat, d: Dressed, glow: vec3f) -> Matter {
  var refl = max(d.refl, vec3f(0.0));
  var tran = max(d.tran, vec3f(0.0));
  // As the tracer kept them: none over 0.66 (0.9 in snow), both together under 0.95.
  let top = max(max(max(refl.r, refl.g), refl.b), max(max(tran.r, tran.g), tran.b));
  let both = max(max(refl.r + tran.r, refl.g + tran.g), refl.b + tran.b);
  let k = select(select(1.0, 0.95 / both, both > 0.95), old_most / top, top > old_most);
  refl *= k;
  tran *= k;
  maker_through = old_bands(tran);
  maker_glow = select(vec3f(0.0), old_bands(glow) * planck(8.6609) * (OLD_SUN_OMEGA * 0.959 / OLD_SUN), any(glow > vec3f(0.0)));
  let all = refl.r + refl.g + refl.b;
  let most = max(all, 1.0);
  // Spread of slope is the square of the old roughness.
  return Matter(OLD_COLOURS, vec4f(refl, max(1.0 - all, 0.0)) / most, d.n, max(d.rough * d.rough, 0.02), 0.0, most, 1.0, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0));
}

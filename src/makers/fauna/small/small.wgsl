// Skins of insects, spiders, crabs, snails and of what they sit on: `dress` of small-animals/src/look.rs and wing.rs (cloud/small-animals 534c5b86a), line by line, in its three colours. Lengths here are millimetres.
// A row (give.rs `raw`): 1 pattern, with 32 where it glows, 64 where light turns inside it, 128 where some goes straight through; 2 pigment, 5 let through, 8 rough, 9 front, 10 roughness of its layers,
// 11 layers: nm, width, peak, or one clear layer: -nm, index, how much; 14 the pattern's own six.
struct Tiny { n: vec3f, kd: vec3f, kt: vec3f, r1: f32, f0: f32, film: vec3f, r2: f32, two: f32 }   // two: 1 where a clear front lies over layers

fn tiny_hash(x: f32, y: f32, z: f32) -> f32 {
  var h = (bitcast<u32>(i32(x)) * 0x8da6b343u) ^ (bitcast<u32>(i32(y)) * 0xd8163841u) ^ (bitcast<u32>(i32(z * 16.0)) * 0xcb1ab31fu);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) & 0xffffffu) / 16777216.0;
}
fn tiny_waves(q: vec3f) -> vec3f { return vec3f(old_noise(q), old_noise(q + vec3f(9.0, 3.0, 1.0)), old_noise(q + vec3f(2.0, 8.0, 5.0))); }
// Nearest and second nearest cell point: their ways, the cell, and the way to its point.
struct TinyCell { a: f32, b: f32, id: vec2f, to: vec2f }
fn tiny_cells(p: vec2f, loose: f32) -> TinyCell {
  let c = floor(p);
  var o = TinyCell(9.0, 9.0, vec2f(0.0), vec2f(0.0));
  for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) {
    let q = c + vec2f(f32(x), f32(y));
    let d = q + 0.5 + loose * (vec2f(tiny_hash(q.x, q.y, 1.0), tiny_hash(q.x, q.y, 2.0)) - 0.5) - p;
    let l = dot(d, d);
    if (l < o.a) { o.b = o.a; o.a = l; o.id = q; o.to = -d; } else if (l < o.b) { o.b = l; }
  } }
  o.a = sqrt(o.a);
  o.b = sqrt(o.b);
  return o;
}
fn tiny_hex(p: vec2f) -> vec2f {
  let h = 0.8660254;
  let a = p - vec2f(round(p.x), round(p.y / (2.0 * h)) * 2.0 * h);
  let b = p - vec2f(round(p.x - 0.5) + 0.5, round((p.y - h) / (2.0 * h)) * 2.0 * h + h);
  return select(b, a, dot(a, a) < dot(b, b));
}
// What layers send back at an angle to the normal of cosine c, at 610, 550 and 465 nm: one clear layer, or a twisted stack.
const TINY_DUSK = 1.0;
const TINY_NM = vec3f(610.0, 550.0, 465.0);
const TINY_WIDE = vec3f(34.0, 38.0, 24.0);
fn tiny_film(f: vec3f, c0: f32) -> vec3f {
  let c = abs(c0);
  if (f.x < 0.0) {
    let n = f.y;
    let ct = sqrt(1.0 - (1.0 - c * c) / (n * n));
    let q = (n - 1.0) / (n + 1.0);
    let r = q * q + (1.0 - q * q) * pow(1.0 - c, 5.0);
    let ph = 12.566371 * n * -f.x * ct / TINY_NM;
    let e = ph * TINY_WIDE / TINY_NM;
    let s = 0.5 - 0.5 * cos(ph) * exp(-0.5 * e * e);
    return f.z * 4.0 * r * s / ((1.0 - r) * (1.0 - r) + 4.0 * r * s);
  }
  if (f.x <= 0.0) { return vec3f(0.0); }
  let l0 = f.x * sqrt(1.0 - (1.0 - c * c) / 2.43);
  let q = f.y * f.y + TINY_WIDE * TINY_WIDE;
  let d = l0 - TINY_NM;
  return f.z * sqrt(f.y * f.y / q) * exp(-d * d / (2.0 * q));
}
fn tiny_pit(p: vec2f, pit: f32, bow: f32, own: f32) -> f32 {
  let c = tiny_cells(p / pit, 0.8);
  let big = 0.20 + 0.12 * tiny_hash(c.id.x, c.id.y, 5.0);
  if (tiny_hash(c.id.x, c.id.y, 6.0) >= 0.86) { return 0.0; }
  let cup = old_smooth(1.0, 0.25, c.a / big);
  let bump = old_smooth(0.95, 0.1, length(c.to + vec2f(0.10, 0.0)) / big);
  return max(cup - bow * 0.95 * bump * cup, 0.0) * own;
}
// The scales of a wing (wing.rs `table`), `o` its first word. side: 1 above, 0 below.
struct TinyScale { c: vec3f, nm: f32, gone: bool }
fn tiny_scale(o: u32, level: u32, row: i32, i: i32, side: u32) -> TinyScale {
  let rows = i32(pool[o + 20u + 2u * level]);
  let t = o + pool[o + 21u + 2u * level];
  var j = clamp(row, 0, rows - 1);
  var many = i32(pool[t + 3u * u32(j) + 1u]);
  // A row past the rim holds none: the last that has some.
  for (var k = 0; k < 4 && many == 0 && j > 0; k++) { j -= 1; many = i32(pool[t + 3u * u32(j) + 1u]); }
  if (many == 0) { return TinyScale(vec3f(0.2), 0.0, false); }
  let at = clamp(i - bitcast<i32>(pool[t + 3u * u32(j)]), 0, many - 1);
  let w = pool[o + pool[t + 3u * u32(j) + 2u] + 2u * u32(at) + 1u - side];
  let c = unpack4x8unorm(w);
  let nm = 4.0 * f32(w >> 24u);
  return TinyScale(c.rgb * c.rgb, select(nm, 0.0, nm > 1019.0), nm > 1019.0);
}
fn tiny_afar(o: u32, r: f32, an: f32, side: u32, fp: f32) -> TinyScale {
  let step = 8.0 * old_f(o + 8u);
  let j = r / step;
  let turns = max(round(6.2831853 * max(floor(j) * step, old_f(o + 8u)) / (8.0 * old_f(o + 9u))), 1.0);
  return tiny_scale(o, 1u, i32(j), i32(round(an / 6.2831853 * turns)), side);
}
fn tiny_wing(o: u32, l0: Tiny, uv: vec2f, n0: vec3f, pm: vec3f, out: vec3f, fp: f32) -> Tiny {
  var l = l0;
  let side = select(0u, 1u, dot(n0, out) > 0.0);
  let s = select(-1.0, 1.0, side == 1u);
  let rows = old_f(o + 8u);
  let wide = old_f(o + 9u);
  let long = old_f(o + 10u);
  let framed = old_f(o + 19u) > 0.5;
  let du = old_v(o);
  let dv = old_v(o + 4u);
  var p = uv;
  if (framed) { p = vec2f(dot(du, pm) + old_f(o + 3u), dot(dv, pm) + old_f(o + 7u)); }
  let d = p - vec2f(old_f(o + 12u), old_f(o + 13u));
  let r = max(length(d), 0.05);
  let an = atan2(d.x, d.y);
  let near = old_smooth(0.7 * wide, 0.12 * wide, fp);
  let jf = r / rows;
  var got = false;
  var i = 0.0;
  var j = 0.0;
  var along = 0.0;
  var t = 0.0;
  var h = 0.0;
  for (var q = 0; q < 4 && !got; q++) {
    j = floor(jf) - 2.0 + f32(q);
    if (j < 0.0) { continue; }
    let rr = j * rows;
    let n = round(6.2831853 * max(rr, rows) / wide);
    let i0 = an / 6.2831853 * n + 0.5 * tiny_hash(j, 3.0, s);
    for (var k = 0; k < 2; k++) {
      i = round(i0) + select(select(-1.0, 1.0, i0 > round(i0)), 0.0, k == 0);
      h = tiny_hash(i, j, s + 2.0);
      t = (i0 - i) * 1.45 + 0.16 * (h - 0.5);
      along = (r - rr - rows * 0.4 * (tiny_hash(i, j, 5.0) - 0.5)) / (long * (0.92 + 0.22 * h));
      if (along < 0.0) { continue; }
      let tip = 1.0 - 0.20 * (t * t) - 0.05 * (1.0 - cos(t * 9.4)) * 0.5;
      if (along < tip && abs(t) < old_smooth(-0.35, 0.35, along)) { got = true; along /= tip; break; }
    }
  }
  let afar = tiny_afar(o, r, an, side, fp);
  let under = tiny_afar(o, r, an, 1u - side, fp);
  var c = afar.c;
  var nm = afar.nm;
  var shade = 1.0;
  if (near > 0.02) {
    if (!got) { shade = mix(1.0, 0.8, near); }
    else {
      let one = tiny_scale(o, 0u, i32(j), i32(i), side);
      if (one.gone) {
        l.kd = mix(c, vec3f(0.075, 0.055, 0.035), near);
        l.kt = (under.c * 0.4 + 0.05) * vec3f(0.9, 0.75, 0.55);
        l.r1 = 0.3;
        l.f0 = 0.028;
        return l;
      }
      c = mix(c, one.c, near);
      nm = select(nm, one.nm, near > 0.5);
      shade = 1.0 + near * ((0.42 * (h - 0.5)) - 0.34 * old_smooth(0.45, 0.0, along) - 0.10 * old_smooth(0.55, 1.0, abs(t)) + 0.12 * old_smooth(0.8, 0.97, along));
      if (framed) {
        let way = d / r;
        let x = normalize(du);
        let y = normalize(dv);
        let ax = x * way.x + y * way.y;
        let ay = y * way.x - x * way.y;
        let up = 0.10 * (tiny_hash(i, j, 8.0) - 0.5) + 0.07 * (along - 0.4);
        l.n = normalize(l.n * s - ax * (up * near) + ay * ((0.20 * t + 0.16 * (tiny_hash(i, j, 9.0) - 0.5)) * near)) * s;
      }
    }
  }
  let seed = old_f(o + 15u);
  let rr = length(vec2f(p.x, p.y + 1.5));
  let ac = atan2(p.x, p.y + 1.5) * rr;
  let rub = 1.0 + 0.16 * old_noise(vec3f(ac * 4.5, rr * 0.35, 3.0)) + 0.14 * old_noise(vec3f(ac * 11.0, rr * 0.9, 8.0)) * old_smooth(0.12, 0.03, fp) + 0.16 * old_noise(vec3f(p * 0.7, seed + 3.0)) + 0.12 * old_noise(vec3f(p * 2.9, seed + 6.0));
  l.kd = c * (shade * rub * (1.0 - 0.12 * min(nm, 1.0)));
  l.kt = sqrt(max(c * under.c, vec3f(0.0))) * old_v(o + 16u);
  l.r1 = old_f(o + 14u) + 0.10 * (1.0 - near);
  l.f0 = 0.028;
  if (nm > 1.0) { l.film = vec3f(-nm * (1.0 + 0.05 * old_noise(vec3f(p * 9.0, 2.0))), 1.56, 2.3); l.r2 = 0.42; l.kd *= 0.6; }
  return l;
}
fn tiny_out(l: Tiny, n0: vec3f, out: vec3f, glow: vec3f) -> Matter {
  var kd = l.kd;
  var kt = l.kt;
  let top = max(max(kd.x + kt.x, kd.y + kt.y), kd.z + kt.z);
  if (top > 0.92) { kd *= 0.92 / top; kt *= 0.92 / top; }
  var n = l.n;
  let seen = dot(n0, out);
  if (dot(n, n0) < 0.05) { n = normalize(n + n0 * (0.05 - dot(n, n0))); }
  let nv = max(dot(select(-n, n, seen >= 0.0), out), 0.02);
  // Layers lie under the clear front and send back a coloured gleam of their own; both are one gleam here, as rough as their mean by strength.
  var layers = tiny_film(l.film, nv);
  var rough = l.r1;
  if (l.film.x != 0.0) {
    let k = (layers.x + layers.y + layers.z) / 3.0;
    kd *= 1.0 - min(max(layers.x, max(layers.y, layers.z)), 1.0);
    layers = min(layers * (1.0 - l.f0) + l.f0, vec3f(1.0));
    rough = mix(l.r1, l.r2, k / max(k + l.f0, 1e-4));
  }
  let m = old_matter(OldMat(4u, 0u, 0u, kd, kt, rough, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, glow), Dressed(kd, kt, n, max(rough, 0.03)), glow);
  if (l.film.x != 0.0) { maker_mirror = max(old_bands(layers), vec3f(1e-4)); } else { tissue.front = max(l.f0, 1e-5); }
  return m;
}
fn tiny_strand(o: u32, g: vec3f, uv: vec2f, n: vec3f, out: vec3f) -> Matter {
  // The way it runs, out of the square it was folded on.
  let e = vec3f(uv, 1.0 - abs(uv.x) - abs(uv.y));
  let f = max(-e.z, 0.0);
  let x = normalize(vec3f(e.x + select(f, -f, e.x >= 0.0), e.y + select(f, -f, e.y >= 0.0), e.z));
  let c = clamp(old_v(o + 2u) * g, vec3f(0.002), vec3f(0.98));
  let b = old_f(o + 9u);
  let q = 5.969 - 0.215 * b + 2.532 * b * b - 10.73 * b * b * b + 5.574 * b * b * b * b + 0.245 * b * b * b * b * b;
  let soak = log(c) / q;
  let across = cross(x, out);
  let m = old_matter(OldMat(4u, 0u, 0u, c, vec3f(0.0), 0.4, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, vec3f(0.0)), Dressed(c * 0.6, vec3f(0.0), n, 0.6), vec3f(0.0));
  tissue.strand = x;
  tissue.takes = soak * soak;
  tissue.spread = vec4f(old_f(o + 8u), b, 0.0, 0.0);
  tissue.film = vec4f(0.035, 0.0, clamp(dot(n, across) / max(length(across), 1e-4), -0.98, 0.98), 1.0);
  tissue.colours = mat3x3f(old_bands(vec3f(1.0, 0.0, 0.0)), old_bands(vec3f(0.0, 1.0, 0.0)), old_bands(vec3f(0.0, 0.0, 1.0)));
  return m;
}
// part: the corner's code (give.rs `code`); made: first word of the mesh's own; to_eye: unit, on the item's axes.
fn tiny_matter(o: u32, made: u32, part: u32, bright: f32, own: f32, uv: vec2f, pm: vec3f, n0: vec3f, to_eye: vec3f, fpm: f32) -> Matter {
  let flags = u32(old_f(o + 1u));
  let pattern = select(flags & 31u, 0u, made == ~0u);
  let g = 4.0 * bright * bright;
  let tint = g * vec3f(exp2((f32((part >> 3u) & 31u) - 16.0) / 8.0), 1.0, exp2((f32((part >> 8u) & 15u) - 8.0) / 4.0));
  if (pattern == 12u) { return tiny_strand(o, tint, uv, n0, to_eye); }
  let p = pm * 1000.0;
  let fp = fpm * 1000.0;
  let way = f32((part >> 12u) & 15u) / 16.0 * 6.2831853;
  let e1 = normalize(cross(n0, vec3f(0.36, 0.48, 0.8)));
  let du = e1 * cos(way) + cross(n0, e1) * sin(way);
  let dv = cross(n0, du);
  let a = old_v(o + 14u);
  let b = old_v(o + 17u);
  var l = Tiny(n0, old_v(o + 2u) * tint, old_v(o + 5u) * tint, old_f(o + 8u), old_f(o + 9u), vec3f(0.0), old_f(o + 10u), 0.0);
  if ((flags & 192u) == 0u) { l.film = old_v(o + 11u); }
  var glow = vec3f(0.0);
  // Its own light was told over the mean light of its sky; full sun on a card is OLD_SUN.
  if ((flags & 32u) != 0u) { glow = b * g * (0.35 + 0.65 * abs(dot(n0, to_eye))) * TINY_DUSK; }
  switch pattern {
    case 1u: {
      let pit = a.x;
      let near = old_smooth(0.5, 0.12, fp / max(pit, 1e-4));
      var hole = 0.0;
      if (pit > 0.0 && a.y > 0.0 && near > 0.0) {
        let k = step(0.25, own);
        let e = max(0.03 * pit, fp * 0.5);
        let deep = a.y * pit * 0.45;
        hole = tiny_pit(uv, pit, a.z, k);
        l.n = normalize(l.n + (du * (tiny_pit(uv + vec2f(e, 0.0), pit, a.z, k) - hole) + dv * (tiny_pit(uv + vec2f(0.0, e), pit, a.z, k) - hole)) * (deep * near / e));
      }
      l.r1 += 0.10 * (1.0 - near) * a.y;
      let chalk = 1.6 + 32.0 * (own - 0.5);
      if (chalk > 1.7 && l.film.x != 0.0) {
        let k = old_smooth(6.0, 16.0, chalk + 5.0 * old_noise(p * 22.0));
        l.film.z *= 1.0 - k;
        l.r1 = mix(l.r1, 0.85, k);
        l.f0 *= 1.0 - 0.6 * k;
        l.kd = mix(old_v(o + 2u), vec3f(0.74 * (0.9 + 0.2 * old_noise(p * 30.0))), k);
      }
      let grain = b.x;
      if (grain > 0.0) {
        let fine = old_smooth(0.02, 0.004, fp);
        var w = tiny_waves(p * 7.0) * (0.035 * grain);
        if (fine > 0.0) { w += tiny_waves(p * 95.0) * (0.05 * grain * fine); }
        l.n = normalize(l.n + w);
        l.r1 += 0.06 * grain * (1.0 - fine);
      }
      if (l.film.x > 0.0) {
        l.film.x += b.z * (0.7 * old_noise(p * 0.35) + 0.4 * old_noise(p * 1.3) + 0.35 * old_noise(p * 6.0)) + 26.0 * hole;
        l.film.z *= (0.86 + 0.14 * old_noise(p * 3.0)) * (1.0 - 0.5 * hole);
      }
      if (b.y > 0.0) {
        let up = 0.5 + 0.5 * n0.z;
        let d = b.y * (0.35 + 0.65 * up) * old_smooth(-0.15, 0.5, old_noise(p * 1.7) + 0.7 * old_noise(p * 23.0) + 0.5 * old_noise(p * 61.0) + 0.5 * hole);
        l.kd = mix(l.kd, vec3f(0.30, 0.25, 0.18), d * 0.5);
        l.r1 = mix(l.r1, 0.7, d * 0.55);
        if (l.film.x > 0.0) { l.film.z *= 1.0 - 0.5 * d; }
      }
    }
    case 2u: { l = tiny_wing(made + u32(a.x), l, uv, n0, pm, to_eye, fp); }
    case 3u: {
      let q = vec3f(uv, 0.0);
      let th = mix(a.x, a.y, own) * (1.0 + 0.16 * old_noise(q * 0.9) + 0.09 * old_noise(q * 3.1));
      l.n = normalize(l.n + tiny_waves(q * 2.2) * a.z + tiny_waves(q * 11.0) * (a.z * 0.35));
      l.film = vec3f(-th, 1.56, b.x);
      l.f0 = 0.0;
      let passes = select(vec3f(0.0), old_v(o + 11u), (flags & 128u) != 0u);
      l.kd *= 1.0 - passes;
    }
    case 4u: {
      let facet = a.x;
      let h = tiny_hex(uv / facet);
      let near = old_smooth(0.7, 0.2, fp / facet);
      let k = 0.62 * near * 0.9;
      l.n = normalize(l.n + (du * h.x + dv * h.y) * k);
      let gap = old_smooth(0.40, 0.52, length(h)) * near;
      l.r1 += 0.12 * (1.0 - near);
      let t = vec2f(dot(to_eye, du), dot(to_eye, dv));
      var hide = 0.0;
      if (a.y > 0.0) { hide = old_smooth(1.35 * a.y, 0.75 * a.y, length(t)); }
      if (a.z > 0.0) { for (var i = 0; i < 6; i++) { let q = f32(i) * 1.0471976; hide = max(hide, a.z * old_smooth(1.1 * a.y, 0.4 * a.y, length(t - a.y * 3.4 * vec2f(cos(q), sin(q))))); } }
      let one = uv / facet - h;
      l.kd *= (1.0 - 0.94 * hide) * (1.0 - 0.45 * gap) * (0.88 + 0.24 * mix(0.5, tiny_hash(round(one.x), round(one.y) * 3.0, 3.0), near)) * (0.55 + 0.45 * max(dot(to_eye, n0), 0.0));
      l.f0 *= 1.0 - 0.6 * gap;
    }
    case 5u: {
      let u = uv.x;
      let v = uv.y - 0.5;
      let q = v * a.x * (2.6 - 1.7 * min(u, 1.0)) + 0.55 * old_noise(vec3f(u * 5.0, v * 9.0, 1.0)) + 0.25 * old_noise(vec3f(u * 14.0, v * 22.0, 3.0));
      var f = old_smooth(0.80, 1.0, abs(fract(q) - 0.5) * 2.0) * old_smooth(1.05, 0.5, u) * old_smooth(0.25, 0.05, fp);
      let q2 = q * 2.0 + 0.6 * old_noise(vec3f(u * 22.0, v * 40.0, 5.0));
      f += 0.5 * old_smooth(0.85, 1.0, abs(fract(q2) - 0.5) * 2.0) * old_smooth(0.2, 0.05, fp);
      let w = old_noise(p * 1.9) + 0.7 * old_noise(vec3f(u * a.y * 1.6, v * a.z * 14.0, u));
      l.kd *= (1.0 - 0.10 * f) * (1.0 + 0.11 * w);
      l.kt *= (1.0 - 0.34 * f) * (1.0 + 0.10 * w);
      l.n = normalize(l.n + tiny_waves(p * 34.0) * (0.16 * old_smooth(0.06, 0.02, fp)) + dv * (0.05 * old_noise(vec3f(q * 1.3, u * 2.0, 8.0))));
    }
    case 6u: {
      let u = uv.x;
      let v = (uv.y - 0.5) * 2.0;
      let near = old_smooth(0.35, 0.05, fp);
      var vein = 0.0;
      var net = 0.0;
      if (a.x < 0.0) {
        vein = old_smooth(0.55, 1.0, abs(fract(v * -a.x) - 0.5) * 2.0) * 0.5 + old_smooth(0.10, 0.02, abs(v));
      } else {
        let q = (u - 0.30 * abs(v)) * a.x;
        let c = tiny_cells(vec2f(u * a.y, (uv.y - 0.5) * a.z) * 2.4, 0.9);
        vein = old_sat(old_smooth(0.045, 0.02, abs(v)) + old_smooth(0.90, 1.0, abs(fract(q) - 0.5) * 2.0) * old_smooth(1.0, 0.7, abs(v)));
        net = old_smooth(0.14, 0.02, c.b - c.a);
      }
      let w = old_noise(p * 0.35) + 0.5 * old_noise(p * 1.7);
      l.kd = mix(l.kd * (1.0 + 0.14 * w), l.kd * 1.7 + vec3f(0.02, 0.025, 0.01), 0.55 * vein);
      l.kt *= (1.0 - 0.45 * vein) * (1.0 - 0.22 * net * near) * (1.0 + 0.12 * w);
      l.n = normalize(l.n + tiny_waves(p * 3.1) * 0.10 + tiny_waves(p * 22.0) * (0.10 * near));
      let spot = old_smooth(0.56, 0.66, old_noise(p * 0.9 + 3.0) + 0.3 * old_noise(p * 4.0));
      l.kd = mix(l.kd, vec3f(0.10, 0.06, 0.03), 0.7 * spot);
      l.kt *= 1.0 - 0.7 * spot;
    }
    case 7u: {
      l.kd *= 1.0 + 0.35 * old_noise(p * 0.4) + 0.4 * old_noise(p * 3.0) * old_smooth(0.4, 0.1, fp) + 0.3 * old_noise(p * 13.0) * old_smooth(0.1, 0.025, fp);
      l.n = normalize(l.n + tiny_waves(p * 9.0) * (0.35 * old_smooth(0.14, 0.035, fp)));
    }
    case 8u: {
      let q = p / a.x;
      let c = tiny_cells(vec2f(q.x + 0.6 * q.z, q.y - 0.5 * q.z), 1.0);
      let h = tiny_hash(c.id.x, c.id.y, 4.0);
      let near = old_smooth(0.9, 0.25, fp / a.x);
      let grain = mix(vec3f(0.95), select(select(vec3f(0.92, 0.89, 0.84), vec3f(1.18, 1.14, 1.06), h < 0.45), vec3f(0.32, 0.31, 0.32), h < 0.10), near);
      l.kd *= grain * ((1.0 + 0.22 * old_noise(p * 0.09) + 0.16 * old_noise(p * 0.5)) * (1.0 - 0.25 * near * old_smooth(0.10, 0.0, c.b - c.a)));
      l.n = normalize(l.n + vec3f(tiny_hash(c.id.x, c.id.y, 5.0) - 0.5, tiny_hash(c.id.x, c.id.y, 6.0) - 0.5, 0.0) * (0.34 * near) + tiny_waves(q * 2.7) * (0.16 * near));
    }
    case 9u: {
      let f = sin(uv.y * 26.0 * 6.2831) * old_smooth(0.25, 0.04, fp);
      l.n = normalize(l.n + dv * (0.22 * f));
      l.kd *= 1.0 + 0.12 * f + 0.2 * old_noise(p * 1.1);
    }
    case 10u: {
      let q = uv.x * 5.5 + 0.8 * old_noise(vec3f(uv.x * 0.6, uv.y * 0.2, 1.0));
      let f = old_noise(vec3f(q, 0.3, 0.5)) * 0.7 + 0.5 * old_noise(vec3f(q * 2.7, uv.y * 0.15, 3.5));
      l.n = normalize(l.n - du * (0.55 * f * old_smooth(0.2, 0.03, fp)));
      l.kd *= 1.0 + 0.32 * f;
      l.r1 += 0.08 * abs(f);
      l.kd = mix(l.kd, vec3f(0.52, 0.47, 0.40), 0.35 * old_smooth(0.35, 0.7, old_noise(p * 0.8) + 0.4 * old_noise(p * 5.0)));
    }
    case 11u: {
      let c = tiny_cells(uv / a.x, 0.85);
      let near = old_smooth(0.6, 0.15, fp / a.x);
      l.n = normalize(l.n + (du * c.to.x + dv * c.to.y) * (a.y * near));
      l.kd *= (1.0 - 0.45 * old_smooth(0.22, 0.02, c.b - c.a) * near) * (0.86 + 0.28 * mix(0.5, tiny_hash(c.id.x, c.id.y, 3.0), near));
    }
    // A drop of water: what is behind it is seen past its shine.
    case 13u: { l.kd = vec3f(0.0); l.kt = vec3f(0.0); l.r1 = 0.05; l.f0 = 0.02; }
    default: {}
  }
  let m = tiny_out(l, n0, to_eye, glow);
  if ((flags & 64u) != 0u) {
    // Soft flesh: light wanders some tenths of a millimetre and forgets the small slopes.
    tissue.soft = clamp(old_v(o + 11u).zzz * vec3f(1.4, 0.8, 0.5), vec3f(0.0), vec3f(0.9));
    tissue.plain = n0;
  }
  return m;
}

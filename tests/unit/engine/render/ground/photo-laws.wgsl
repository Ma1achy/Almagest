// source: photo-real/gpu/parts.wgsl and photo-real/src/{noise,rock,tint,contact,air,draw,valley}.rs

struct PrFace {
  out_m: f32,
  fresh: f32,
  crack: f32,
  bed: u32,
  kind: u32,
  hard: f32,
  up: f32,
}

fn pr_hash(a: i32, b: i32, c: i32, s: u32) -> u32 {
  var h = (u32(a) * 0x8da6b343u) ^ (u32(b) * 0xd8163841u) ^ (u32(c) * 0xcb1ab31fu) ^ (s * 0x9e3779b9u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return h ^ (h >> 15u);
}

fn pr_bit(h: u32, k: u32) -> f32 {
  var x = h ^ (k * 0x9e3779b9u + 0x7f4a7c15u);
  x = (x ^ (x >> 16u)) * 0x45d9f3bu;
  x = (x ^ (x >> 16u)) * 0x45d9f3bu;
  return f32((x ^ (x >> 16u)) >> 8u) / 16777216.0;
}

fn pr_bell(h: u32, k: u32) -> f32 {
  return (pr_bit(h, k) + pr_bit(h, k + 101u) + pr_bit(h, k + 202u) + pr_bit(h, k + 303u) - 2.0) * 1.732;
}

fn pr_grad(h: u32, p: vec3f) -> f32 {
  let q = h & 15u;
  switch q {
    case 0u, 12u: { return p.x + p.y; }
    case 1u, 13u: { return p.y - p.x; }
    case 2u: { return p.x - p.y; }
    case 3u: { return -p.x - p.y; }
    case 4u: { return p.x + p.z; }
    case 5u: { return p.z - p.x; }
    case 6u: { return p.x - p.z; }
    case 7u: { return -p.x - p.z; }
    case 8u: { return p.y + p.z; }
    case 9u, 14u: { return p.z - p.y; }
    case 10u: { return p.y - p.z; }
    default: { return -p.y - p.z; }
  }
}

fn pr_gn(p: vec3f, s: u32) -> f32 {
  let f = floor(p);
  let i = vec3i(f);
  let x = p - f;
  let u = x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
  var c: array<f32, 8>;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    c[k] = pr_grad(pr_hash(i.x + o.x, i.y + o.y, i.z + o.z, s) >> 7u, x - vec3f(o));
  }
  let a = mix(vec4f(c[0], c[2], c[4], c[6]), vec4f(c[1], c[3], c[5], c[7]), u.x);
  let b = mix(a.xz, a.yw, u.y);
  return mix(b.x, b.y, u.z);
}

fn pr_sm(a: f32, b: f32, x: f32) -> f32 {
  let t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

fn pr_fbm(p0: vec3f, h: f32, fp: f32, s: u32) -> f32 {
  var p = p0;
  var a = 1.0;
  var l = 1.0;
  var o = 0.0;
  for (var k = 0u; k < 14u; k++) {
    if (l < 2.0 * fp) { break; }
    o += a * clamp(l / (2.0 * fp) - 1.0, 0.0, 1.0) * pr_gn(p, s + k);
    a *= h;
    l *= 0.5;
    p = vec3f(p.x * 1.62 + p.y * 1.17 + 3.71, p.y * 1.62 - p.x * 1.17 + 1.37, p.z * 2.0 + 5.13);
  }
  return o;
}

fn pr_grain(p: vec3f, big: f32, fp: f32, s: u32) -> f32 {
  return 0.62 * pr_fbm(p / big, 0.90, 0.6 * fp / big, s);
}

fn pr_ridge(p0: vec3f, h: f32, n: u32, s: u32) -> f32 {
  var p = p0;
  var a = 1.0;
  var o = 0.0;
  var t = 0.0;
  var w = 1.0;
  for (var k = 0u; k < 8u; k++) {
    if (k >= n) { break; }
    let g = pr_gn(p, s + k);
    let r0 = max(1.0 - sqrt(g * g + 0.006) * 1.6, 0.0);
    let r = r0 * r0;
    o += a * r * w;
    t += a;
    w = clamp(r * 1.6, 0.0, 1.0);
    a *= h;
    p = vec3f(p.x * 1.62 + p.y * 1.17 + 3.71, p.y * 1.62 - p.x * 1.17 + 1.37, p.z * 2.0 + 5.13);
  }
  return o / max(t, 1e-6);
}

fn pr_facet(p: vec3f, tilt: f32, s: u32) -> f32 {
  let i = vec3i(floor(p));
  var b = 9.0;
  var o = 0.0;
  for (var c = -1; c <= 1; c++) {
    for (var q = -1; q <= 1; q++) {
      for (var a = -1; a <= 1; a++) {
        let j = i + vec3i(a, q, c);
        let h = pr_hash(j.x, j.y, j.z, s);
        let d = p - vec3f(j) - 0.1 - 0.8 * vec3f(pr_bit(h, 1u), pr_bit(h, 2u), pr_bit(h, 3u));
        let l = dot(d, d);
        if (l < b) {
          b = l;
          o = (pr_bit(h, 4u) - 0.5) + tilt * dot(d, vec3f(pr_bit(h, 5u), pr_bit(h, 6u), pr_bit(h, 7u)) - 0.5) * 2.0;
        }
      }
    }
  }
  return o;
}

fn pr_crest2(x: f32, y: f32, s: u32) -> f32 {
  let i = i32(floor(x));
  let j = i32(floor(y));
  var b = 9.0;
  for (var q = -2; q <= 2; q++) {
    for (var a = -2; a <= 2; a++) {
      let h = pr_hash(i + a, j + q, 3, s);
      let dx = f32(i + a) + pr_bit(h, 1u) - x;
      let dy = f32(j + q) + pr_bit(h, 2u) - y;
      b = min(b, dx * dx + dy * dy + 0.45 * pr_bit(h, 3u));
    }
  }
  return clamp(b - 0.2, 0.0, 1.2);
}

fn pr_cell2_d1(x: f32, y: f32, jit: f32, s: u32) -> f32 {
  let i = i32(floor(x));
  let j = i32(floor(y));
  var b = 9.0;
  for (var dj = -1; dj <= 1; dj++) {
    for (var di = -1; di <= 1; di++) {
      let h = pr_hash(i + di, j + dj, 0, s);
      let px = f32(i + di) + 0.5 + jit * (pr_bit(h, 1u) - 0.5) - x;
      let py = f32(j + dj) + 0.5 + jit * (pr_bit(h, 2u) - 0.5) - y;
      b = min(b, px * px + py * py);
    }
  }
  return sqrt(b);
}

fn pr_row(x: f32, jit: f32, s: u32) -> vec3f {
  let i = floor(x);
  let a0 = i + jit * (pr_bit(pr_hash(i32(i), 13, 0, s), 1u) - 0.5);
  let b0 = i + 1.0 + jit * (pr_bit(pr_hash(i32(i) + 1, 13, 0, s), 1u) - 0.5);
  if (x < a0) {
    return vec3f(i - 1.0, x - (i - 1.0 + jit * (pr_bit(pr_hash(i32(i) - 1, 13, 0, s), 1u) - 0.5)), a0 - x);
  }
  if (x > b0) {
    return vec3f(i + 1.0, x - b0, i + 2.0 + jit * (pr_bit(pr_hash(i32(i) + 2, 13, 0, s), 1u) - 0.5) - x);
  }
  return vec3f(i, x - a0, b0 - x);
}

fn pr_gap(e: f32, w: f32, fp: f32) -> f32 {
  let q = max(w, 0.6 * fp);
  let t = e / q;
  return exp(-t * t) * w / q;
}

fn pr_carbonate(
  p: vec3f,
  lived: vec4f,
  more: vec2f,
  kind: u32,
  bed: u32,
  fp: f32,
  s: u32,
  col_hard: vec3f,
  col_mid: vec3f,
  col_soft: vec3f,
  col_fresh_a: vec3f,
  col_fresh_b: vec3f,
  col_stain: vec3f,
) -> vec3f {
  let lum = vec3f(0.2126, 0.7152, 0.0722);
  var c = select(select(col_soft, col_mid, kind == 1u), col_hard, kind == 0u) * (1.0 + 0.17 * pr_bell(bed, 21u));
  let warm = pr_bell(bed, 22u) * 0.05;
  c *= vec3f(1.0 + warm, 1.0, 1.0 - 1.6 * warm);
  c *= 1.0 + 0.30 * pr_fbm(p / 6.0, 0.62, fp / 6.0, s + 1u);
  c = mix(c, vec3f(dot(c, lum) * 0.97), 0.25 * (1.0 - lived.x));
  let o = clamp(0.5 + 0.9 * pr_fbm(p / 9.0, 0.6, fp / 9.0, s + 2u), 0.0, 1.0);
  c = mix(c, mix(col_fresh_a, col_fresh_b, o), 0.75 * lived.x);
  c = mix(c, vec3f(0.30, 0.165, 0.085), 0.55 * lived.w);
  c = mix(c, col_stain, 0.80 * lived.z);
  let k = pr_sm(0.05, 0.6, pr_fbm(p * 0.9, 0.7, fp * 0.9, s + 3u) + 0.45 * more.x - 0.2) * more.x;
  c = mix(c, vec3f(0.115, 0.115, 0.105), 0.6 * k);
  c = mix(c, vec3f(0.30, 0.275, 0.23), 0.6 * more.y);
  return c * (1.0 - 0.45 * lived.y);
}

fn pr_bank(d: f32, side: f32, tall: f32, lobe: f32) -> vec2f {
  let q = 0.6 + 0.4 * lobe;
  let t = max(d - 0.75, 0.0) / 0.42;
  let f = exp(-t * t);
  return vec2f(tall * (0.20 - 0.13 * side) * q * f, clamp(f * (0.7 - 0.4 * side) * q, 0.0, 1.0));
}

fn pr_thru(h0: f32, up: f32, t: f32, ray: vec3f, air_h: f32, mie: vec3f, mie_abs: f32, hm: f32) -> vec3f {
  let ha = max(h0, 0.0);
  let t_eff = select(t, min(t, ha / max(-up, 1e-5)), up < -1e-5);
  let hb = max(ha + up * t_eff, 0.0);
  let k0 = up / max(air_h, 1.0);
  let a0 = exp(-ha / max(air_h, 1.0));
  let b0 = exp(-hb / max(air_h, 1.0));
  let col0 = select((a0 - b0) / k0, a0 * t_eff, abs(k0 * t_eff) < 1e-3);
  let k1 = up / max(hm, 1.0);
  let a1 = exp(-ha / max(hm, 1.0));
  let b1 = exp(-hb / max(hm, 1.0));
  let col1 = select((a1 - b1) / k1, a1 * t_eff, abs(k1 * t_eff) < 1e-3);
  return exp(-(ray * max(col0, 0.0) + (mie + vec3f(mie_abs)) * max(col1, 0.0)));
}

fn pr_phase_ray(c: f32) -> f32 {
  return 0.0596831 * (1.0 + c * c);
}

fn pr_phase_mie(c: f32, g: f32) -> f32 {
  let g2 = g * g;
  return 0.1193662 * (1.0 - g2) / (2.0 + g2) * (1.0 + c * c) / pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5);
}

fn pr_sky_uv(d: vec3f) -> vec2f {
  return vec2f(
    fract(atan2(d.y, d.x) / 6.2831853 + 1.0),
    sqrt(asin(min(abs(d.z), 1.0)) / 1.5707964) * sign(d.z) * 0.5 + 0.5,
  );
}

fn pr_snow_col(p: vec3f, dirt: f32, base_snow: vec3f, s: u32) -> vec3f {
  let g = vec3f(0.33, 0.27, 0.20);
  let q = clamp(dirt * (0.55 + 0.9 * pr_fbm(p * (1.0 / 5.0), 0.7, 0.01, s)), 0.0, 1.0);
  return mix(base_snow, g, 0.45 * q);
}

fn pr_film_curve(x: vec3f) -> vec3f {
  let w = 5.5;
  let k = 0.82;
  let y = max(x - vec3f(0.0045), vec3f(0.0)) * (0.18 / 0.1755);
  let t = 0.18 * pow(max(y, vec3f(1e-7)) / 0.18, vec3f(1.70));
  return clamp(t * (vec3f(1.0) + t / (w * w)) / (vec3f(k) + t) * ((k + 0.18) / (1.0 + 0.18 / (w * w))), vec3f(0.0), vec3f(1.0));
}

fn pr_develop(x: vec3f) -> vec3f {
  let y = pr_film_curve(x);
  let l = dot(x, vec3f(0.2126, 0.7152, 0.0722));
  let kl = pr_film_curve(vec3f(l)).x / max(l, 1e-6);
  return 0.32 * y + 0.68 * clamp(x * kl, vec3f(0.0), vec3f(1.0));
}

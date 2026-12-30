// source: cloud/ringed-giants scene.py (eval_sheet, ring_light, planet_shadow, moon_shadow). The includer gives fn ring_texel(i: u32) -> vec4f.
const RING_RUNGS = 32.0;
const RING_LOW = 0.004;
fn sq(x: f32) -> f32 { return x * x; }
fn ring_rung(j: f32) -> f32 { return RING_LOW * pow(1.0 / RING_LOW, min(j / RING_RUNGS, 1.0)); }

struct RingRow { a: vec4f, b: vec4f }
fn ring_mean(first: u32, across: u32, a: f32, b: f32, w: f32) -> RingRow {
  let l = u32(clamp(floor(log2(max(b - a, 1.0))) - 1.0, 0.0, log2(f32(across))));
  let k = exp2(-f32(l));
  let lo = a * k;
  let hi = b * k;
  let row = first + 2u * (2u * across - ((2u * across) >> l));
  var o = RingRow();
  for (var i = u32(lo); f32(i) < hi && i < (across >> l); i++) {
    let part = min(hi, f32(i) + 1.0) - max(lo, f32(i));
    o.a += part * ring_texel(row + 2u * i);
    o.b += part * ring_texel(row + 2u * i + 1u);
  }
  o.a /= w * k;
  o.b /= w * k;
  return o;
}
fn ring_span(across: u32, r0: f32, wide: f32, r: f32, w: f32) -> vec4f {
  let n = f32(across);
  let fine = n / wide;
  let span = max(w * fine, 1.0);
  let mid = (r - r0) * fine;
  let a = clamp(mid - 0.5 * span, 0.0, n);
  let b = clamp(mid + 0.5 * span, 0.0, n);
  return vec4f(a, b, (b - a) / span, span);
}
fn ring_rungs(k: vec4u, gap: u32, across: u32, span: vec4f, mu: f32) -> RingRow {
  let u = clamp((log(mu / RING_LOW) / log(1.0 / RING_LOW) * RING_RUNGS - f32(k.y)) / f32(k.z), 0.0, f32(k.w - 1u));
  let j = min(u32(u), k.w - 2u);
  let low = ring_rung(f32(k.y + j * k.z));
  let f = clamp((mu - low) / (ring_rung(f32(k.y + (j + 1u) * k.z)) - low), 0.0, 1.0);
  let one = ring_mean(k.x + j * gap, across, span.x, span.y, span.w);
  let two = ring_mean(k.x + (j + 1u) * gap, across, span.x, span.y, span.w);
  return RingRow(mix(one.a, two.a, f), mix(one.b, two.b, f));
}
fn ring_stones(law: vec3f, c: f32) -> f32 {
  let a = acos(clamp(c, -1.0, 1.0));
  return law.x * pow(max(3.14159265 - a, 0.0), law.y) * (1.0 + law.z * exp(-a / 0.008) + 0.25 * exp(-a / 0.09));
}
fn ring_dust(c: f32) -> f32 {
  var o = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let g = array<vec2f, 4>(vec2f(0.985, 0.10), vec2f(0.93, 0.16), vec2f(0.70, 0.36), vec2f(0.15, 0.38))[i];
    let e = 1.0 + g.x * g.x + 2.0 * g.x * c;
    o += g.y * (1.0 - g.x * g.x) / (e * sqrt(e));
  }
  return o;
}

// Share of the star seen past the planet, flattened and with air at its edge that bends light (Baum and Code 1953): five slices of the star's disc. width: the star's angular radius.
// p and s: the point and the way to the star, in planet radii, with z along the pole. tall: equatorial over polar radius.
fn ring_eclipse(edge: u32, tall: f32, haze: f32, p: vec3f, s: vec3f, width: f32) -> f32 {
  let stretch = vec3f(1.0, 1.0, tall);
  let q = p * stretch;
  let e_ = s * stretch;
  let d = -dot(q, e_) / dot(e_, e_);
  if (d <= 0.0) { return 1.0; }
  let e = length(q + d * e_) - 1.0;
  let soft = width * d;
  if (e > 40.0 * haze + soft) { return 1.0; }
  if (e < -60.0 * haze - soft) { return 0.0; }
  var o = 0.0;
  for (var k = 0; k < 5; k++) {
    let u = -0.8 + 0.4 * f32(k);
    let f = ((e + u * soft) / haze + 60.0) / 100.0 * 2047.0;
    let part = sqrt(1.0 - u * u) / 4.1716;
    if (f <= 0.0) { continue; }
    if (f >= 2047.0) { o += part; continue; }
    let v = ring_texel(edge + u32(f));
    o += part * mix(v.x, v.y, fract(f));
  }
  o = min(o, 1.0);
  return select(1.0 - (1.0 - o) / (soft * soft), o, soft <= 1.0);
}
// Share left of the star past one moon: `to` leads from the point to the moon, `s` to the star.
fn ring_moon_share(to: vec3f, radius: f32, s: vec3f, width: f32) -> f32 {
  let d = dot(to, s);
  if (d <= radius) { return 1.0; }
  let off = length(to - d * s);
  let p = d * width;
  if (off > radius + p) { return 1.0; }
  let t = clamp((radius + p - off) / (2.0 * min(p, radius)), 0.0, 1.0);
  return 1.0 - min(1.0, sq(radius / p)) * t * t * (3.0 - 2.0 * t);
}

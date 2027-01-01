// #import ./store.wgsl
// source: e0d9805e3 kinds/nebula/shaders/hii-front.wgsl and hii-march.wgsl
const HII_ANGLE: f32 = 0.028;
// source: stir.ts STIR_SCALE and EDDY_MOST, and one over the speed of sound of ionised gas, 11.4 km/s
const HII_EDDY: f32 = 0.4;
const HII_EDDY_MOST: f32 = 0.25;
const HII_EDDY_SOUND: f32 = 0.0877;

struct HiiMap { off: u32, base: u32, width: u32, n: f32, stir: u32, eddies: f32, phase: vec3f, radius_pc: f32, widest: f32, turned: f32, thin: f32, crafted: u32 }
struct HiiKnot { r: f32, front: f32, k: f32, w: f32, used: f32, soft: f32, swept: f32, wall: f32, closed: f32, eddy: f32, lean: f32 }
struct HiiTexel { a: vec4f, b: vec4f }

fn hii_map(off: u32) -> HiiMap {
  let what = neb_row(off, NEBULA_WHAT);
  let size = neb_row(off, NEBULA_SIZE);
  let form = neb_row(off, NEBULA_SHAPE);
  let n = u32(form.x);
  let more = neb_row(off, NEBULA_MORE);
  let base = bitcast<u32>(what.x);
  return HiiMap(off, base, 3u * n / 2u + 4u, form.x, bitcast<u32>(what.z), what.w, more.xyz, size.w, size.y,
    neb_row(off, NEBULA_OWN).w, form.w, select(0u, base / 2u + u32(more.w), more.w > 0.0));
}
fn hii_at(m: HiiMap, l: u32) -> vec2f {
  if (l == 0u) { return vec2f(1.0); }
  var y = 0.0;
  for (var i = 1u; i < l; i++) { y += f32((u32(m.n) >> i) + 2u); }
  return vec2f(m.n + 3.0, y + 1.0);
}
fn hii_read(m: HiiMap, p: vec2f, layer: u32) -> vec4f {
  return neb_flat(m.base + layer * m.width * (u32(m.n) + 6u), m.width, p.x - 0.5, p.y - 0.5);
}
fn hii_level(m: HiiMap, uv: vec2f, l: u32) -> HiiTexel {
  let p = hii_at(m, l) + uv * f32(u32(m.n) >> l);
  return HiiTexel(hii_read(m, p, 0u), hii_read(m, p, 1u));
}
struct HiiSmooth { m: HiiTexel, lean: f32 }
fn hii_smooth(map: HiiMap, uv: vec2f, l: u32) -> HiiSmooth {
  let n = f32(u32(map.n) >> l);
  let org = hii_at(map, l) - 1.0;
  let x = uv * n - 0.5;
  let i = floor(x);
  let f = x - i;
  let f2 = f * f;
  let f3 = f2 * f;
  let w3 = f3 / 6.0;
  let w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  let g0 = w0 + w1;
  let g1 = 1.0 - g0;
  let lo = max(i - 1.0 + w1 / g0, vec2f(-1.0));
  let hi = min(i + 1.0 + w3 / g1, vec2f(n));
  var o = HiiTexel(vec4f(0.0), vec4f(0.0));
  var rise = vec2f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let pick = vec2f(f32(k & 1u), f32(k >> 1u));
    let g = mix(g0, g1, pick);
    let p = org + 1.5 + mix(lo, hi, pick);
    let a = hii_read(map, p, 0u);
    o.a += g.x * g.y * a;
    rise += (2.0 * pick - 1.0) * g.yx * a.x;
  }
  // source: OURS, only the front itself shows a crease where texels join, 42 fronts from inside a galaxy differ by .1 to .3 % with the second layer read plainly
  o.b = hii_read(map, org + 1.0 + uv * n, 1u);
  return HiiSmooth(o, length(rise / (hi - lo)) * n / 3.5449077);
}
// source: makers/cosmos/galaxy/physics/nebular/regions/stir.ts, a push followed along the flow of the eddies, so that it never folds; lengths in mean fronts
fn hii_flow(m: HiiMap, u: vec3f, strain: f32) -> vec3f { return (4.0 * strain) * neb_stir(m.stir, u, 1u).xyz; }
fn hii_ease(r: f32) -> f32 { return r / (r + 0.15); }
fn hii_place(m: HiiMap, p: vec3f) -> vec3f { return p / (3.0 * HII_EDDY) + m.phase; }
fn hii_stir(m: HiiMap, p: vec3f) -> vec4f {
  if (m.eddies <= 0.0) { return vec4f(0.0); }
  let strain = min(m.turned / sqrt(HII_EDDY * m.radius_pc), HII_EDDY_MOST);
  let d = hii_flow(m, hii_place(m, p), strain);
  return vec4f(d * (HII_EDDY * hii_ease(length(p))), d.x / strain);
}
// source: stir.ts eddyStrain and EDDY_NEAR, the eddies an eighth as wide tear the dense walls and leave thin sides smooth
fn hii_small(m: HiiMap, p: vec3f, px: f32, front: f32, swept: f32) -> f32 {
  if (m.eddies <= 0.0) { return 0.0; }
  let wide = HII_EDDY / 8.0;
  let r = length(p);
  let dense = max(3.0 * swept * sqrt(front) / max(m.thin, 1e-20), 1.0);
  let strain = min(min(m.eddies * HII_EDDY_SOUND * sqrt(dense * wide * m.radius_pc), m.turned / sqrt(wide * m.radius_pc)), HII_EDDY_MOST);
  let push = wide * hii_ease(r);
  let keep = (1.0 - smoothstep(4.0, 6.0, abs(r - front) / (HII_EDDY_MOST * wide))) * (1.0 - smoothstep(0.25, 0.5, px / max(strain * push, 1e-9)));
  if (keep <= 0.0) { return 0.0; }
  return keep * push * dot(hii_flow(m, 8.0 * hii_place(m, p) + vec3f(0.2, 0.6, 0.4), strain), p / max(r, 1e-6));
}
fn hii_texel(m: HiiMap) -> f32 { return 3.5449077 / m.n; }
fn hii_base(m: HiiMap) -> f32 { return round(max(log2(HII_ANGLE / hii_texel(m)), 0.0)); }
fn hii_patch(m: HiiMap) -> f32 { return hii_texel(m) * exp2(hii_base(m)); }

fn hii_knot(m: HiiMap, p0: vec3f, px: f32) -> HiiKnot {
  let stir = hii_stir(m, p0);
  let p = p0 + stir.xyz;
  let r = max(length(p), 1e-6);
  let uv = neb_oct(p / r);
  let lod = clamp(max(log2(max(px / r / hii_texel(m), 1e-6)), hii_base(m)), 0.0, log2(m.n / 8.0));
  let l = u32(lod);
  let near = hii_smooth(m, uv, l);
  var t = near.m;
  let f = lod - f32(l);
  if (f > 0.01) {
    let c = hii_level(m, uv, l + 1u);
    t.a = mix(t.a, c.a, f);
    t.b = mix(t.b, c.b, f);
  }
  let front = exp(t.a.x);
  let swept = exp(t.b.y);
  let r1 = max(r + hii_small(m, p, px, front, swept), 1e-6);
  let open = 0.2 * (1.0 - t.b.w) * front;
  let soft = max(sqrt(0.5 * (0.06 * t.a.y * front * front + px * px / 12.0) + open * open), 5e-3 * front);
  return HiiKnot(r1, front, t.a.z, t.a.w, t.b.x, soft, swept, max(t.b.z * front, soft), t.b.w, stir.w, near.lean);
}

fn hii_q(k: f32, a: f32) -> f32 {
  let q = max(a * k, -0.9);
  return select(q, 0.99, abs(q - 1.0) < 0.01);
}
fn hii_edge_int(d: f32, k0: f32, a: f32) -> f32 {
  let q = hii_q(k0, a);
  let k = q / a;
  let base = a / (2.0 * (1.0 + q));
  if (d <= 0.0) { return base * exp(max(d / a, -80.0)); }
  let x = k * d;
  let ramp = select((1.0 - exp(-clamp(x, -60.0, 80.0))) / select(k, 1e-9, k == 0.0), d * (1.0 - 0.5 * x), abs(x) < 1e-3);
  return base + ramp / (1.0 - q * q) - a * (1.0 - exp(-min(d / a, 80.0))) / (2.0 * (1.0 - q));
}
fn hii_edge(d: f32, k0: f32, a: f32) -> f32 {
  let q = hii_q(k0, a);
  if (d <= 0.0) { return exp(max(d / a, -80.0)) / (2.0 * (1.0 + q)); }
  return exp(-clamp(q / a * d, -60.0, 80.0)) / (1.0 - q * q) - exp(-min(d / a, 80.0)) / (2.0 * (1.0 - q));
}
fn hii_edge_mean(d0: f32, d1: f32, k: f32, a: f32) -> f32 {
  if (abs(d1 - d0) < 0.02 * a) { return hii_edge(0.5 * (d0 + d1), k, a); }
  return (hii_edge_int(d1, k, a) - hii_edge_int(d0, k, a)) / (d1 - d0);
}
fn hii_volume(k: f32, w: f32) -> f32 {
  if (abs(k) < 0.5) {
    let x = vec2f(1.0, w);
    let x3 = x * x * x;
    let p = x3 / 3.0 - k * (x3 / 3.0 - x3 * x / 4.0) + 0.5 * k * k * (x3 / 3.0 - x3 * x / 2.0 + x3 * x * x / 5.0)
      - k * k * k / 6.0 * (x3 / 3.0 - 0.75 * x3 * x + 0.6 * x3 * x * x - x3 * x3 / 6.0);
    return p.x - p.y;
  }
  let i = 1.0 / k;
  return i - 2.0 * i * i + 2.0 * i * i * i - exp(-k * (1.0 - w)) * (w * w * i - 2.0 * w * i * i + 2.0 * i * i * i);
}
fn hii_depth(k: f32, w: f32) -> f32 {
  return select((1.0 - exp(-k * (1.0 - w))) / select(k, 1.0, k == 0.0), 1.0 - w, abs(k) < 1e-3);
}
fn hii_left(k: f32, w: f32, x0: f32, v: f32) -> f32 {
  let x = clamp(x0, w, 1.0);
  if (x <= w) { return 1.0; }
  return 1.0 - clamp(exp(-k * (1.0 - x)) * x * x * x * hii_volume(k * x, w / x) / v, 0.0, 1.0);
}

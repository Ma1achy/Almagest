// #import ./store.wgsl
// source: e0d9805e3 kinds/nebula/shaders/hii-front.wgsl and hii-march.wgsl
const HII_RECOMB: f32 = 7.61e-7;
const HII_RIM_MEAN: f32 = 0.100889;
const HII_FADE: f32 = 0.35;
const HII_ANGLE: f32 = 0.028;
// source: measured against 4000 knots, 1.4 % rms of the peak without jitter; e0d9805e3 took 0.6 and 1.5 pixels and jittered
const HII_STRIDE: f32 = 0.4;
const HII_STEP_PX: f32 = 0.4;
const HII_KNOTS: u32 = 128u;
// source: cloud/pillars tools/nebular/craft/march.ts, no step longer than .15 of what is lit; here half, since the light carries the gas's own detail
const HII_DEEP: f32 = 0.03;
const HII_KNOT_WALL: f32 = 6.0;

struct HiiMap { off: u32, base: u32, width: u32, n: f32, stir: u32, eddies: f32, phase: vec3f, radius_pc: f32, widest: f32 }
struct HiiKnot { r: f32, front: f32, k: f32, w: f32, used: f32, soft: f32, swept: f32, wall: f32, closed: f32, eddy: f32, lean: f32 }
// source: cloud/pillars tools/nebular/craft/march.ts: a clump holds the front back by .8 of a patch for each e-fold it stands over the gas round it, and gas shines as its density to the .4, whose mean falls to .55 where 12 pc are resolved
const HII_LAG: f32 = 0.8;
const HII_CLUMP: f32 = 0.35;
const HII_SHINE: f32 = 0.4;
const HII_SHINE_LEAST: f32 = 0.55;
const HII_SHINE_PC: f32 = 12.0;
struct HiiGas { clump: f32, shine: f32, grain: f32, cloud: f32 }
fn hii_shine_mean(wide_pc: f32) -> f32 { return HII_SHINE_LEAST + (1.0 - HII_SHINE_LEAST) * wide_pc / (wide_pc + HII_SHINE_PC); }
// source: scene/regions/hii-clusters.ts birthGas, atoms a square centimetre in one mean front
fn hii_cloud(off: u32, p: vec3f) -> f32 {
  let form = neb_row(off, NEBULA_SHAPE);
  let clump = neb_row(off, NEBULA_CLOUD);
  let giant = neb_row(off, NEBULA_GIANT);
  if (giant.w <= 0.0) { return 0.0; }
  let a = p - clump.xyz;
  let b = p - giant.xyz;
  return form.y * exp(-0.5 * min(dot(a, a) / (clump.w * clump.w), 160.0)) + form.z * max(exp(-4.5 * dot(b, b) / (giant.w * giant.w)) - 0.011109, 0.0) / 0.988891;
}
fn hii_gas(m: HiiMap, off: u32, p: vec3f, wide: f32, around: f32) -> HiiGas {
  let unit = neb_row(off, NEBULA_SIZE).x;
  let patch_wide = max(hii_patch(m) * length(p), wide);
  let gas = neb_gas(neb_row(off, NEBULA_PLACE).xyz + p * unit, wide * unit, patch_wide * unit);
  let over = gas.x / gas.y;
  return HiiGas(clamp(HII_CLUMP * (1.0 - wide / patch_wide) + log(over), -2.0, 2.0),
    pow(gas.x / around, HII_SHINE) * hii_shine_mean(m.radius_pc) / hii_shine_mean(wide * m.radius_pc), clamp(over, 0.2, 4.0), gas.x * hii_cloud(off, p));
}
struct HiiTexel { a: vec4f, b: vec4f }

fn hii_map(off: u32) -> HiiMap {
  let what = neb_row(off, NEBULA_WHAT);
  let size = neb_row(off, NEBULA_SIZE);
  let form = neb_row(off, NEBULA_SHAPE);
  let n = u32(form.x);
  return HiiMap(off, bitcast<u32>(what.x), 3u * n / 2u + 4u, form.x, bitcast<u32>(what.z), what.w, neb_row(off, NEBULA_MORE).xyz, size.w, size.y);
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
    o.b += g.x * g.y * hii_read(map, p, 1u);
  }
  return HiiSmooth(o, length(rise / (hi - lo)) * n / 3.5449077);
}
// source: makers/cosmos/galaxy/physics/nebular/regions/stir.ts (Larson), lengths in mean fronts
fn hii_stir(m: HiiMap, p: vec3f, px: f32) -> vec4f {
  if (m.eddies <= 0.0) { return vec4f(0.0); }
  let eddy = 0.4;
  let eddy_pc = eddy * m.radius_pc;
  let u = p / (3.0 * eddy) + m.phase;
  let fine = 1.0 - smoothstep(0.02, 0.08, px / (3.0 * eddy));
  var s = neb_stir(m.stir, u, 0u).xyz;
  let larson = 0.0877 * sqrt(eddy_pc);
  let push = min(larson, 0.08) * eddy;
  if (fine > 0.0) { s += min(0.044194 * larson, 0.01) * eddy / push * fine * neb_stir(m.stir, 8.0 * u + vec3f(0.2, 0.6, 0.4), 0u).xyz; }
  let r = length(p);
  return vec4f(s * (push * r / (r + 0.15)), s.x);
}
fn hii_texel(m: HiiMap) -> f32 { return 3.5449077 / m.n; }
fn hii_base(m: HiiMap) -> f32 { return round(max(log2(HII_ANGLE / hii_texel(m)), 0.0)); }
fn hii_patch(m: HiiMap) -> f32 { return hii_texel(m) * exp2(hii_base(m)); }

fn hii_knot(m: HiiMap, p0: vec3f, px: f32) -> HiiKnot {
  let stir = hii_stir(m, p0, px);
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
  let open = 0.2 * (1.0 - t.b.w) * front;
  let soft = max(sqrt(0.5 * (0.06 * t.a.y * front * front + px * px / 12.0) + open * open), 5e-3 * front);
  return HiiKnot(r, front, t.a.z, t.a.w, t.b.x, soft, exp(t.b.y), max(t.b.z * front, soft), t.b.w, stir.w, near.lean);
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
fn hii_layers(s: f32, rho: f32, edge: vec4f) -> vec4f {
  let r = pow(1.0 - edge.x, 0.3333333) / max(rho, 0.05);
  let u = s / edge.x * r * r;
  let hi = u * u / (1.0 + u * u);
  return vec4f(hi / edge.y, 1.0, (1.0 - hi) / ((1.0 + s / 0.15) * edge.z), 1.0 / ((1.0 + s / 0.028) * HII_RIM_MEAN));
}

fn hii_far(m: HiiMap, r: f32, x: f32, knot: HiiKnot, held: bool, px: f32) -> f32 {
  let reach = 1.3 * m.widest;
  if (r > reach) { return max(r - reach, 0.05 * reach); }
  let fold = 1.5 * hii_patch(m) * knot.front;
  let gap = select(0.0, max(abs(knot.front - knot.r) - fold, 0.0), held);
  let c = min(abs(x) / max(r, 1e-20), 1.0);
  let free = HII_STRIDE * gap / (c + max(knot.lean, 1.0) * sqrt(1.0 - c * c));
  let base = max(HII_STEP_PX * px, select(0.5, 0.25, gap <= 0.0) * hii_patch(m) * r);
  let hollow = select(1e30, max(0.5 * abs(knot.r - knot.w * knot.front), 0.12 * knot.w * knot.front), held && knot.w > 0.02);
  return min(max(base, min(free, hollow)), max(HII_DEEP * reach, base));
}

fn neb_front(off: u32, oc: vec3f, d: vec3f, pixel: f32) -> NebPieces {
  let m = hii_map(off);
  let size = neb_row(off, NEBULA_SIZE);
  let ts = -dot(oc, d);
  let near = oc + ts * d;
  let nn = dot(near, near);
  let reach = 1.3 * m.widest;
  if (nn >= reach * reach) { return neb_begin(0.0, 0.0, 1u); }
  let h = sqrt(reach * reach - nn);
  let from_t = max(ts - h, 0.0);
  let to_t = ts + h;
  if (to_t <= from_t) { return neb_begin(0.0, 0.0, 1u); }
  var lit = neb_begin(from_t * size.x, to_t * size.x, NEB_PIECES);
  let piece = (to_t - from_t) / f32(NEB_PIECES);
  let edge = neb_row(off, NEBULA_OWN);
  let star = neb_group(off, NEB_WIND);
  let dust = neb_row(off, NEBULA_GRAINS).xyz;
  let scatters = neb_row(off, NEBULA_SCATTERS);
  let all = neb_colour(off, vec4f(1.0));
  let around = neb_gas(neb_row(off, NEBULA_PLACE).xyz, size.x, size.x).x;
  var shade: array<vec3f, NEB_PIECES>;
  var t = from_t;
  var A: HiiKnot;
  var gasA: HiiGas;
  for (var step = 0u; step <= HII_KNOTS && t < to_t; step++) {
    let px = max(t, 0.0) * pixel;
    let p0 = oc + t * d;
    var go = 0.0;
    if (step > 0u) { go = hii_far(m, A.r, dot(p0, d), A, true, px); }
    go = max(go, (to_t - t) / f32(HII_KNOTS + 1u - step) * clamp((f32(step) - HII_KNOT_WALL) / (f32(HII_KNOTS) - HII_KNOT_WALL), 0.0, 1.0));
    let u = min(to_t, t + go * select(1.0, 0.1 + 0.9 * neb_draw, step == 1u));
    let p1 = oc + u * d;
    let B = hii_knot(m, p1, px);
    let ds = u - t;
    let gasB = hii_gas(m, off, p1, max(px, select(0.5 * ds, 0.35 * HII_DEEP * reach, step == 0u)), around);
    if (step == 0u) { A = B; gasA = gasB; continue; }
    let middle = 0.5 * (p0 + p1);
    let rs = max(length(middle), 1e-6);
    let bound = 1.0 - smoothstep(0.85 * reach, reach, rs);
    let window = bound * (1.0 - (1.0 - 0.5 * (A.closed + B.closed)) * smoothstep(HII_FADE, 1.0, 1.3 * rs / reach));
    let R = sqrt(A.front * B.front);
    let K = 0.5 * (A.k + B.k);
    let w = 0.5 * (A.w + B.w);
    let a = 0.5 * (A.soft + B.soft);
    let k = K / R;
    let D = R * (1.0 - w);
    let lag = HII_LAG * hii_patch(m) * R;
    let d0 = A.front - A.r - lag * gasA.clump;
    let d1 = B.front - B.r - lag * gasB.clump;
    let dd = d1 - d0;
    let dm = 0.5 * (d0 + d1);
    let V = max(hii_volume(K, w), 1e-5);
    let cut = exp(-clamp(k * D, -60.0, 60.0));
    let used = 0.5 * (A.used + B.used);
    let J = used / (12.566371 * (R * R * R * V + 2.0 * a * a * R * hii_depth(K, w)));
    let fold = 0.3 * w * R;
    let glow0 = hii_edge_mean(d0, d1, k, a) - cut * hii_edge_mean(d0 - D - fold * A.eddy, d1 - D - fold * B.eddy, k, a);
    let glow = window * max(glow0, 0.0) * J * 0.5 * (gasA.shine + gasB.shine);
    let at = min(u32((0.5 * (t + u) - from_t) / piece), NEB_PIECES - 1u);
    let share = ds / piece;
    var shines = vec3f(0.0);
    var sigma = vec3f(0.0);
    if (glow > 0.0) {
      let s = 1.0 - used * (1.0 - 0.5 * (hii_left(K, w, 1.0 - d0 / R, V) + hii_left(K, w, 1.0 - d1 / R, V)));
      shines = neb_colour(off, hii_layers(s, rs / R, edge)) * glow;
    }
    let W = max(0.5 * (A.wall + B.wall), a);
    let e = W / R;
    let nw = 0.5 * (A.closed + B.closed) * 0.5 * (A.swept + B.swept) / (W * (1.0 + 2.0 * e + 2.0 * e * e));
    let x0 = exp(min(d0, 0.0) / W);
    let x1 = exp(min(d1, 0.0) / W);
    var wall = select(0.0, exp(dm / W), dm < 0.0);
    if (abs(dd) >= 0.02 * W) { wall = (W * (x1 - x0)) / dd; }
    wall *= bound * nw * 0.5 * (gasA.grain + gasB.grain);
    // source: cloud/pillars tools/nebular/craft/march.ts: what the front has not reached keeps its clouds, and the glowing gas its own dust
    let inside = window * select(1.0 - 0.5 * exp(-min(dm / a, 80.0)), 0.5 * exp(max(dm / a, -80.0)), dm < 0.0);
    let cloud = bound * 0.5 * (gasA.cloud + gasB.cloud) * (1.0 - inside);
    let ionised = neb_row(off, NEBULA_SHAPE).w * sqrt(glow);
    wall += cloud + ionised;
    if (wall > 0.0) {
      let through = nw * W * (1.0 - exp(min(dm, 0.0) / W)) + max(-dm, 0.0) * cloud;
      let mu = dot(middle / rs, -d);
      sigma = dust * wall;
      let flux = (star / (rs * rs) + all / (rs * rs + 0.5 * R * R)) * exp(-min(dust * through, vec3f(60.0)));
      shines += sigma * scatters.xyz * flux * phase_cs(clamp(mu, -1.0, 1.0), scatters.w);
    }
    // source: the march gives a piece the mean of what comes through it; here each step stands in the shade of those before it
    let thick = sigma * ds;
    lit.emission[at] += shines * exp(-min(shade[at], vec3f(60.0))) * galStepMean(thick) * share;
    shade[at] += thick;
    t = u;
    A = B;
    gasA = gasB;
  }
  for (var i = 0u; i < NEB_PIECES; i++) {
    lit.emission[i] /= galStepMean(shade[i]);
    lit.extinction[i] = shade[i] / (piece * size.x);
  }
  return lit;
}

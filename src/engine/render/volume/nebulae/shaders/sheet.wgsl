// #import ./store.wgsl
// source: e0d9805e3 kinds/remnant/march.wgsl
const RM_KNOTS: u32 = 24u;
const RM_CLOSE: u32 = 4u;
const RM_MIN_PX: f32 = 3.0;
// source: engine/render/volume/nebulae/shaders/sheet-build.wgsl (RB_STEEP)
const RM_LEAN: f32 = 1.05;
const RM_STRIDE: f32 = 0.92;
// Reads a ray [M, three shells wider than the view]: this 36, difference from the reference 2 to 9 %; -1e6: 31, 4 to 8 %; RM_KNOTS 90 with RM_STRIDE 0.4, the reference: 82.
const RM_PRESS: f32 = -14.0;
const RM_PIXEL: f32 = 0.16;
// source: Cygnus Loop strand half-width (0.0003-0.002 R)
const RM_STRAND: f32 = 0.0008;


struct RmKnot { f: f32, r: f32, wide: f32 }
struct RmMaps { off: u32, shape: u32, light: u32, shape_row: u32, light_row: u32, stir: u32, eddies: f32, slope: f32, n: f32, shape_n: f32, strands: f32, behind: f32 }
fn rm_maps(off: u32) -> RmMaps {
  let form = neb_row(off, NEBULA_SHAPE);
  let what = neb_row(off, NEBULA_WHAT);
  let n = u32(form.x);
  let shape_n = u32(form.z);
  let shape = bitcast<u32>(what.x);
  let shape_row = (3u * shape_n / 2u + 4u + 31u) / 32u * 32u;
  let light_row = (5u * n / 2u + 6u + 31u) / 32u * 32u;
  return RmMaps(off, shape, shape + shape_row * (shape_n + 6u), shape_row, light_row, bitcast<u32>(what.z), what.w, form.y, form.x, form.z, form.w, neb_row(off, NEBULA_MORE).w);
}
fn rm_cell(n0: f32, l: u32) -> vec2f {
  var o = vec2f(0.0);
  if (l > 0u) {
    o.x += n0 + 2.0;
    for (var i = 1u; i < l; i++) { o.y += f32((u32(n0) >> i) + 2u); }
  }
  return o + 1.0;
}
fn rm_shape(k: RmMaps, uv: vec2f, l: u32) -> f32 {
  let p = rm_cell(k.shape_n, l) + uv * f32(u32(k.shape_n) >> l) - 0.5;
  let s = neb_flat(k.shape, k.shape_row, p.x, p.y);
  return s.x + s.y;
}
fn rm_sheet(k: RmMaps, uv: vec2f, l: u32, beside: f32) -> vec4f {
  let p = rm_cell(k.n, l) + uv * f32(u32(k.n) >> l) - 0.5;
  return neb_flat(k.light, k.light_row, p.x + beside, p.y);
}
fn rm_knot(k: RmMaps, p: vec3f, px: f32) -> RmKnot {
  let r = max(length(p), 1e-6);
  let d = p / r;
  let uv = neb_oct(d);
  let texel = 3.5449077 / k.shape_n;
  let lod = clamp(log2(max(px / (r * texel), 1e-6)), 0.0, log2(k.shape_n / 8.0));
  let R = exp(rm_shape(k, uv, u32(lod + 0.5)));
  if (abs(r - R) > 0.04 * k.slope + 4.0 * px) { return RmKnot(r - R, r, 0.0); }
  let top = 10.0 * texel;
  let far = k.eddies * (1.0 - smoothstep(0.1, 0.35, px / (top * R)));
  let amp = 1.2 * k.slope * top * R;
  var w = 0.0;
  if (far > 0.0) { w = far * amp * rm_stir(k, d, top).x; }
  let lost = 0.35 * amp * (1.0 - far) * k.eddies;
  // source: measured sub-lod fold rms (1.25 * slope * texel)
  let gone = R * texel * (exp2(lod) - 1.0) * (1.25 * k.slope + 0.1);
  return RmKnot(r - R - w, r, gone * gone + lost * lost);
}
fn rm_stir(k: RmMaps, d: vec3f, top: f32) -> vec4f {
  let field = neb_row(k.off, NEBULA_OWN);
  let q = (d + field.xyz * (dot(d, field.xyz) * (field.w - 1.0))) / (3.0 * top) + neb_row(k.off, NEBULA_MORE).xyz;
  return neb_stir(k.stir, q, 0u);
}
fn rm_light(k: RmMaps, p: vec3f, px: f32, blur: f32) -> vec4f {
  let r = max(length(p), 1e-6);
  let uv = neb_oct(p / r);
  let lod = clamp(log2(max(px / r * k.n / 3.5449077, 1e-6)), 0.0, log2(k.n / 8.0));
  let l = u32(lod);
  let f = lod - f32(l);
  var m = rm_sheet(k, uv, l, 0.0);
  if (l == 0u && k.strands > 0.0) {
    let s = rm_sheet(k, uv, 0u, 1.5 * k.n + 4.0);
    let w = sqrt(RM_STRAND * RM_STRAND + 0.36 * blur * blur);
    let g = mix(0.39894228 / w * exp(-0.5 * min(s.xz * s.xz / (w * w), vec2f(80.0))), vec2f(k.strands), smoothstep(0.12, 0.45, blur * k.strands)) * s.yw;
    m *= vec4f(1.0 + g.x + 0.5 * g.y, 1.0 + 0.4 * g.x + g.y, vec2f(1.0 + 1.1 * g.x + 0.35 * g.y));
  }
  if (f > 0.01) { m = mix(m, rm_sheet(k, uv, l + 1u, 0.0), f); }
  return m;
}
fn rm_layer(a: f32, b: f32, d: f32) -> f32 {
  let e = b - a;
  if (abs(e) < 0.02 * d) { let m = 0.5 * (a + b) / d; return 0.39894228 / d * exp(-0.5 * min(m * m, 160.0)); }
  return (neb_cdf(b, d) - neb_cdf(a, d)) / e;
}
struct RmSum { sum: vec4f, hot: f32 }
// source: swept gas keeps its mass, so four times the density fills a twelfth of the radius behind a strong shock
const RM_HOT: f32 = 0.0833333;
const RM_HOT_VOLUME: f32 = 0.962422;
// source: e0d9805e3 kinds/remnant/march.wgsl smooth_light
const RM_WIND: f32 = 0.13;
// source: e0d9805e3 kinds/remnant/march.wgsl rm_reach2, a blurred light ends 5.5 of its widths away
const RM_BLUR2: f32 = 30.25;
fn rm_hot(a: f32, b: f32, len: f32) -> f32 {
  let held = abs(clamp(a, -RM_HOT, 0.0) - clamp(b, -RM_HOT, 0.0));
  if (abs(a - b) < 1e-5) { return select(0.0, len, a <= 0.0 && a >= -RM_HOT); }
  return len * held / abs(a - b);
}
// source: tools/studies/remnants/remnant.cpp main(), a cloud that fills its shell, brighter to the middle; its whole over a ball of radius one is 1.5991
const RM_FILL_WHOLE: f32 = 1.5991107;
const RM_FILL_STEPS: u32 = 24u;
fn rm_fill(k: RmMaps, p: vec3f) -> f32 {
  let r = max(length(p), 1e-6);
  let x = r / exp(rm_shape(k, neb_oct(p / r), 1u));
  if (x > 1.1) { return 0.0; }
  let phase = neb_row(k.off, NEBULA_MORE).xyz;
  var broad = 0.0;
  var near = 0.0;
  if (k.eddies > 0.0) {
    broad = neb_stir(k.stir, p / 2.0 + phase, 0u).x;
    near = neb_stir(k.stir, p / 1.2 + phase.yzx, 0u).y;
  }
  return (1.0 - smoothstep(0.75, 1.0, x + 0.05 * near)) * exp(-1.3 * x * x) * max(0.1, 1.0 + 0.35 * broad) / RM_FILL_WHOLE;
}
struct RmSide { k: RmMaps, lag: f32, px: f32, oc: vec3f, dl: vec3f }
fn rm_piece(o: ptr<function, RmSum>, e: RmSide, A: RmKnot, B: RmKnot, t0: f32, t1: f32, len: f32) {
  (*o).hot += rm_hot(A.f, B.f, len);
  let w = sqrt(RM_PIXEL * e.px * e.px + 0.5 * (A.wide + B.wide));
  if (min(A.f, B.f) > 2.9 * w || max(A.f, B.f) + e.lag < -2.9 * w) { return; }
  let area = min(len, 8.0 * (abs(A.f - B.f) + 3.0 * w)) / (A.r * B.r);
  let v = area * vec2f(rm_layer(A.f + e.lag, B.f + e.lag, w), rm_layer(A.f, B.f, w));
  if (v.x + v.y <= 1e-9) { return; }
  let at = select(0.0, -e.lag, v.x > v.y);
  let a = A.f - at;
  let b = B.f - at;
  let q = select(select(1.0, 0.0, abs(a) < abs(b)), clamp(a / (a - b), 0.0, 1.0), a * b < 0.0);
  let t = mix(t0, t1, q);
  let lean = max(abs(A.f - B.f) / max(len, 1e-9), 0.08);
  let m = v.xyxx * rm_light(e.k, e.oc + t * e.dl, e.px, e.px / pow(lean, 0.7));
  (*o).sum += m;
}
fn rm_side(k0: RmMaps, oc: vec3f, dl: vec3f, pixel: f32, ta: f32, tb: f32) -> RmSum {
  if (tb <= ta) { return RmSum(vec4f(0.0), 0.0); }
  let fold = 10.0 * 3.5449077 / k0.shape_n * k0.slope * 8.0;
  var t = ta;
  var e = RmSide(k0, k0.behind, max(t, 0.0) * pixel, oc, dl);
  var o = RmSum(vec4f(0.0), 0.0);
  var A: RmKnot;
  for (var k = 0u; k < RM_KNOTS && t < tb; k++) {
    e.px = max(t, 0.0) * pixel;
    var d = 0.0;
    var u = t;
    if (k > 0u) {
      d = sqrt(RM_PIXEL * e.px * e.px + A.wide);
      let gap = min(abs(A.f), abs(A.f + e.lag));
      let c = clamp(abs(dot(oc + t * dl, dl)) / A.r, 0.0, 1.0);
      let h = max(RM_STRIDE * max(0.45, 1.0 - 2.0 * e.px / A.r) * gap / (c + RM_LEAN * sqrt(1.0 - c * c)), min(1.8 * max(e.px, d), 0.08 * A.r));
      u = min(tb, t + max(h, (tb - t) / f32(RM_KNOTS - k) * clamp((f32(k) - RM_PRESS) / (f32(RM_KNOTS) - 1.0 - RM_PRESS), 0.0, 1.0)));
    }
    let B = rm_knot(k0, oc + u * dl, e.px);
    if (k == 0u) { A = B; continue; }
    let close = 3.0 * (max(e.px, d) + e.lag) + fold;
    var P = A;
    var Q = B;
    var tp = t;
    var tq = u;
    for (var i = 0u; i <= RM_CLOSE; i++) {
      let whole = i == RM_CLOSE || P.f * Q.f >= 0.0 || tq - tp <= close;
      var near = P;
      var far = Q;
      var t0 = tp;
      var t1 = tq;
      if (!whole) {
        let at = mix(tp, tq, P.f / (P.f - Q.f));
        let off = select(-1.0, 1.0, tq - at > at - tp) * min(0.4 * close, 0.3 * (tq - tp));
        t1 = clamp(at + off, mix(tp, tq, 0.05), mix(tp, tq, 0.95));
        far = rm_knot(k0, oc + t1 * dl, e.px);
        if (far.f * P.f > 0.0) { P = far; tp = t1; }
        else { near = far; far = Q; t0 = t1; t1 = tq; Q = near; tq = t0; }
      }
      rm_piece(&o, e, near, far, t0, t1, t1 - t0);
      if (whole) { break; }
    }
    t = u;
    A = B;
  }
  return o;
}

fn neb_sheet(off: u32, oc: vec3f, d: vec3f, pixel: f32) -> NebPieces {
  let k = rm_maps(off);
  let size = neb_row(off, NEBULA_SIZE);
  let ts = -dot(oc, d);
  let near = oc + ts * d;
  let nn = dot(near, near);
  let px = max(ts, 0.0) * pixel;
  let show = select(0.0, 1.0, k.n > 0.0) * smoothstep(RM_MIN_PX, 2.0 * RM_MIN_PX, 1.0 / max(px, 1e-9));
  let room = 0.12 * k.slope + 2.0 * px + 0.02;
  let hi = size.z + room;
  let hot = neb_group(off, NEB_HOT);
  let wind = neb_group(off, NEB_WIND);
  let blows = any(wind > vec3f(0.0));
  let h1 = sqrt(max(hi * hi - nn, 0.0));
  let wide = select(h1, max(h1, 2.0 * sqrt(1.0 / 3.0 + 0.25 * px * px)), blows);
  let from_t = max(ts - wide, 0.0);
  let to_t = ts + wide;
  if (to_t <= from_t) { return neb_begin(0.0, 0.0, 1u); }
  let count = select(1u, NEB_PIECES, show >= 1.0);
  var lit = neb_begin(from_t * size.x, to_t * size.x, count);
  let piece = (to_t - from_t) / f32(count);
  if (show < 1.0) {
    let flat_light = (1.0 - show) * neb_ball(nn) / (to_t - from_t);
    for (var i = 0u; i < count; i++) { lit.emission[i] += (neb_colour(off, vec4f(1.0)) + hot) * flat_light; }
  }
  let wide2 = RM_WIND + 0.25 * px * px;
  if (blows && nn < RM_BLUR2 * wide2) {
    let column = exp(-0.5 * nn / wide2) / (6.2831853 * wide2);
    for (var i = 0u; i < count; i++) {
      let a = from_t + f32(i) * piece;
      lit.emission[i] += (1.0 - show) * wind * (column * (neb_cdf(a + piece - ts, sqrt(wide2)) - neb_cdf(a - ts, sqrt(wide2))) / piece);
    }
  }
  if (show <= 0.0 || nn >= hi * hi) { return lit; }
  if (blows) {
    let first = max(ts - h1, 0.0);
    let dt = (ts + h1 - first) / f32(RM_FILL_STEPS);
    for (var i = 0u; i < RM_FILL_STEPS; i++) {
      let t = first + (f32(i) + neb_draw) * dt;
      lit.emission[min(u32(max(t - from_t, 0.0) / piece), count - 1u)] += wind * (show * rm_fill(k, oc + t * d) * dt / piece);
    }
  }
  let lo = max(size.y - room - select(0.0, RM_HOT, any(hot > vec3f(0.0))), 0.0);
  let h0 = sqrt(max(lo * lo - nn, 0.0));
  for (var half = 0u; half < 2u; half++) {
    let ta = max(select(ts + h0, ts - h1, half == 0u), 0.0);
    let tb = select(ts + h1, ts - h0, half == 0u);
    if (tb <= ta) { continue; }
    let light = rm_side(k, oc, d, pixel, ta, tb);
    let first = min(u32((ta - from_t) / piece + 0.001), count - 1u);
    let last = min(u32(max((tb - from_t) / piece - 0.001, 0.0)), count - 1u);
    for (var i = first; i <= last; i++) {
      lit.emission[i] += (neb_colour(off, light.sum.yxzw) * 0.079577472 + hot * (light.hot / RM_HOT_VOLUME)) * (show / (piece * f32(last - first + 1u)));
    }
  }
  return lit;
}

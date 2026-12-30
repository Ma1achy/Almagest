// source: e0d9805e3 kinds/nebula/shaders/pn-march.wgsl
const PN_UNIT: f32 = 64.0;
const PN_POWER: f32 = 1.3;
const PN_STEP: f32 = 0.04;
const PN_STEPS: f32 = 32.0;
const PN_INNER: f32 = 0.62;
const PN_COARSE_N: f32 = 32.0;
const PN_COARSE_M: f32 = 20.0;

fn pn_light(base: u32, n: f32, m: f32, p: vec3f) -> vec4f {
  let r = length(p);
  if (r >= 1.0) { return vec4f(0.0); }
  let z = clamp(pow(r, 1.0 / PN_POWER) * m, 0.5, m - 0.5) - 0.5;
  let uv = neb_oct(p / max(r, 1e-9)) * n + 0.5;
  let width = u32(n) + 2u;
  let k = u32(floor(z));
  let slice = width * width;
  let low = neb_flat(base + k * slice, width, uv.x, uv.y);
  let part = z - floor(z);
  if (part <= 0.0) { return low * PN_UNIT; }
  return mix(low, neb_flat(base + (k + 1u) * slice, width, uv.x, uv.y), part) * PN_UNIT;
}
fn pn_steps(chord: f32, px: f32, rms: f32) -> f32 {
  return clamp(ceil(chord / max(min(1.5 * px, 0.4 * rms), PN_STEP)), 8.0, PN_STEPS);
}
fn pn_inside(b: f32, h2: f32, ta: f32, tb: f32) -> f32 {
  let h = sqrt(max(h2, 0.0));
  return max(min(tb, b + h) - max(ta, b - h), 0.0);
}

fn neb_filled(off: u32, oc: vec3f, d: vec3f, focal_px: f32) -> NebPieces {
  let what = neb_row(off, NEB_WHAT);
  let size = neb_row(off, NEB_SIZE);
  let form = neb_row(off, NEB_FORM);
  let grid_m = size.x;
  let n = form.x;
  let ts = -dot(oc, d);
  let near = oc + ts * d;
  let dd = dot(near, near);
  let px = max(ts, 0.0) / focal_px;
  let rms = size.y;
  let show = smoothstep(NEB_SHAPE_PX, 2.0 * NEB_SHAPE_PX, size.z / max(px, 1e-30));
  let sigma2 = rms * rms / 3.0 + 0.25 * px * px;
  let h = sqrt(max(1.0 - dd, 0.0));
  let wide = select(h, max(h, 2.0 * sqrt(sigma2)), show < 1.0);
  let from_t = max(ts - wide, 0.0);
  let to_t = ts + wide;
  if (to_t <= from_t) { return neb_begin(0.0, 0.0, 1u); }
  let count = select(1u, NEB_PIECES, show >= 1.0);
  var out = neb_begin(from_t * grid_m, to_t * grid_m, count);
  let all = neb_colour(off, vec4f(1.0));
  let piece = (to_t - from_t) / f32(count);
  if (show < 1.0 && dd < NEB_BLUR2 * sigma2) {
    let flat_light = (1.0 - show) * exp(-0.5 * dd / sigma2) / (6.2831853 * sigma2) / (to_t - from_t);
    for (var k = 0u; k < count; k++) { out.emission[k] += all * flat_light; }
  }
  if (show <= 0.0 || dd >= 1.0) { return out; }
  if (n <= 0.0) {
    let volume = 4.18879 * (1.0 - PN_INNER * PN_INNER * PN_INNER);
    for (var k = 0u; k < count; k++) {
      let ta = from_t + f32(k) * piece;
      let len = pn_inside(ts, 1.0 - dd, ta, ta + piece) - pn_inside(ts, PN_INNER * PN_INNER - dd, ta, ta + piece);
      out.emission[k] += all * (show * len / (volume * piece));
    }
    return out;
  }
  let t0 = max(ts - h, 0.0);
  let t1 = ts + h;
  let base = bitcast<u32>(what.x);
  let stir = bitcast<u32>(size.w);
  let steps = pn_steps(t1 - t0, px, rms);
  let dt = (t1 - t0) / steps;
  let eddy = 6.0 / n;
  let show_eddy = form.w * (1.0 - smoothstep(0.05, 0.25, px / eddy));
  let coarse_share = select(0.0, smoothstep(4.0, 9.0, px * n), form.z > 0.0);
  let coarse = base + (u32(n) + 2u) * (u32(n) + 2u) * u32(form.y);
  let phase = neb_row(off, NEB_MORE).xyz;
  var push = vec3f(0.0);
  for (var i = 0.0; i < steps; i += 1.0) {
    let t = t0 + (i + 0.5) * dt;
    let p = oc + t * d;
    var e = vec4f(0.0);
    if (coarse_share < 1.0) { e = (1.0 - coarse_share) * pn_light(base, n, form.y, p + push); }
    if (coarse_share > 0.0) { e += coarse_share * pn_light(coarse, PN_COARSE_N, PN_COARSE_M, p); }
    if (show_eddy > 0.0 && e.x + e.y + e.z > 0.02) {
      let w = neb_stir(stir, p.zxy / (6.5 * eddy) + phase, 0u);
      push = (0.16 * eddy * show_eddy) * w.yzx;
      e *= mix(1.0, 0.45 + 1.96 * exp(-w.w * w.w / 0.18), show_eddy);
    }
    let k = min(u32((t - from_t) / piece), count - 1u);
    out.emission[k] += neb_colour(off, e) * (show * dt / piece);
  }
  return out;
}

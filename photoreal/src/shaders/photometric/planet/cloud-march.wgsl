// One ray in a block of 4 x 4 pixels a frame. Writes cloud light before the air in front of it, what passes, and where the cloud is
// as a share of the ray's way through the air (kilometres would not fit 16 bits).
// #import ./common.wgsl
// #import ./air-common.wgsl
// #import ./cloud-common.wgsl
@group(2) @binding(0) var o_cloud: texture_storage_2d<rgba16float, write>;
@group(2) @binding(1) var o_where: texture_storage_2d<rgba16float, write>;
@group(2) @binding(2) var t_ground: texture_2d<f32>;          // distance to solid ground, full size, 0 where none
@group(2) @binding(3) var<storage, read_write> tally: array<atomic<u32>, 8>;
override COUNT: bool = false;
fn count(i: u32, n: u32) { if (COUNT) { atomicAdd(&tally[i], n); } }
// fitted source of planet-atmospheres/clouds.py
const F = array<f32, 8>(0.738, 0.841, 0.996, 0.481, 0.674, 0.064, 0.970, 1.177);
const Q0 = 1.0 - 0.738; const Q2 = 1.0 - 0.841; const Q1 = 0.20410;
fn hg(mu: f32, g: f32) -> f32 { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5); }
fn eddington(t: f32, tt: f32, m: f32) -> f32 { let e = exp(-tt / m); let b = -m * (m * (1.0 - e) + 2.0 / 3.0 * (1.0 + e)) / (tt + 4.0 / 3.0); let a = m * m + 2.0 / 3.0 * (b + m); return max(a + b * t - m * m * exp(-t / m), 0.0); }
struct Lit { sw: vec3f, si: vec3f }
var<private> lit: Lit; var<private> gone: vec3f; var<private> tc: f32; var<private> acc: vec3f; var<private> far_w: vec2f;
/// Light of a stretch of depth dd, at star depth ts, onward tb, star cosine ms, share of ice wi, heaped share.
fn glow(dd: f32, ts: f32, tb: f32, ms: f32, wi: f32, heap: f32, z: f32, t: f32) {
  let q = vec3f(Q0, Q1, Q2); let st = exp(-q * dd); let w = gone * (1.0 - st) / q; gone *= st; let flat_ = max(ms, 0.05); let m0 = mix(flat_, max(flat_, 0.30 + 0.65 * exp(-ts * Q2)), heap);
  let s = mix(lit.sw, lit.si, wi); let q2i = Q2 * mix(1.0, 1.35, wi); let sharp = dot(w * vec3f(1.0, 1.0, Q2) * s, exp(-q * ts));
  let soft = w.z * Q2 * F[7] / (1.0 + 0.15 * heap * ts * Q2) * 3.0 / (4.0 * PI) * eddington(ts * m0 * q2i, (ts + tb) * m0 * q2i, m0);
  let f = exp(-tc) * (1.0 - exp(-dd)); let mp = max(ms, 0.0); let amb = 0.55 / (1.0 + 0.10 * ts * max(mp, 0.15)) + 0.12; let bounce = f * 0.05 * mp / (2.0 * PI) / (1.0 + 0.10 * tb * mp);
  acc += sun_at(z, ms) * (sharp + soft + bounce) + f * amb * mean_at(z, ms); tc += dd; far_w += vec2f(t, 1.0) * f;
}
/// Depth-weighted middle of a stretch of depth d.
fn middle(d: f32) -> f32 { let x = Q2 * d; return select(0.5 * d - x * d / 12.0, (1.0 / x - 1.0 / (exp(x) - 1.0)) * d, x > 0.02); }

@compute @workgroup_size(8, 8) fn march(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec2f(id.xy) >= P.size.zw)) { return; } let cellp = vec2f(id.xy) * P.jitter.w + vec2f(P.frame.yz) + 0.5 + P.jitter.xy; let o = P.eye.xyz; let d = ray_dir(cellp); let R = P.eye.w; let top = P.right.w;
  acc = vec3f(0.0); tc = 0.0; gone = vec3f(1.0); far_w = vec2f(0.0); let e = meet(o, d, top); let g = meet(o, d, 0.0); let cs = dot(d, P.star.xyz); count(0u, 1u);
  let none = e.x > e.y || e.y <= 0.0; var t = max(e.x, 0.0); var t1 = select(e.y, max(g.x, 0.0), g.x <= g.y && g.y > 0.0 && (g.x > 0.0)); let gd = textureLoad(t_ground, vec2i(cellp), 0).x; if (gd > 0.0) { t1 = min(t1, gd); }
  if (none || t >= t1) { textureStore(o_cloud, id.xy, vec4f(0.0, 0.0, 0.0, 1.0)); textureStore(o_where, id.xy, vec4f(1.0, 0.0, 0.0, 0.0)); return; }
  let ph = textureSampleLevel(t_phase, s_lin, vec2f(sqrt(acos(clamp(cs, -1.0, 1.0)) / PI), 0.75), 0.0).xy; let k4 = 1.0 / (4.0 * PI);
  lit.sw = vec3f(F[4] * ph.x, F[5] * hg(cs, F[6]), F[2] * hg(cs, F[3])) * k4; lit.si = vec3f(F[4] * ph.y, F[5] * hg(cs, F[6]), F[2] * hg(cs, F[3])) * k4;
  let px = P.up.w; let q = P.jitter.z; var hz = fract(hash01(id.xy, 77u) + f32(P.frame.x % 64u) * 0.61803399); var close = 0; var n = 0u; var nin = 0u; let edge = P.tune.w; let limit = u32(160.0 * q); var held = vec2f(0.0); var since = 1e9; var from_ = -1e9;
  // ---- near: walk through the field itself
  for (; n < limit && t < t1 && tc * Q2 < 5.5; n++) {
    let foot = max(t * px, 0.004); if (foot >= edge) { break; } let p = o + d * t; let z = height_of(p); if (z > top + 0.02 && dot(p, d) + d.z * R > 0.0) { break; } let up = up_at(p); let mv = dot(up, d); let am = max(abs(mv), 0.012);
    let leap = clear_at(p, z, mv); if (leap > 0.0) { t += leap; hz = fract(hz + 0.61803399); close = 0; continue; }
    var c = column_at(p, z);
    // thin mean cloud that near the eye would fill no space at all: nothing to look for
    if (foot < 0.3 && c.heap.y > 0.77 && c.k.x < 2.4) { c.k.x = 0.0; } let on = step(vec3f(1e-6), c.k); let b = c.b - vec3f(0.36, 0.36, 0.0); let tt = c.t + vec3f(0.9, 0.9, 0.0); let inside = on * step(b, vec3f(z)) * step(vec3f(z), tt); var dt: f32;
    let fine = (0.022 + 2.2 * foot) * (1.0 + 0.35 * min(tc, 8.0)) / q; let sidew = max(min(0.12 + 0.03 * t, max(4.0 * c.tx, 0.25)), fine);
    if (inside.x + inside.y + inside.z > 0.0) {
      let th = min(min(select(1e9, tt.x - b.x, inside.x > 0.0), select(1e9, tt.y - b.y, inside.y > 0.0)), select(1e9, tt.z - b.z, inside.z > 0.0)); let hard = inside.x + inside.y > 0.0; let fi = select(min(fine * 5.0, 3.0), fine, hard);
      let slow = min(max(0.6 * foot, 0.012) * (1.0 + 0.45 * min(tc, 12.0)) / q, fi); dt = min(min(th / 13.0 / am / q, select(max(fi, select(0.0, 0.07, hard)), slow, close > 0 && hard)), t1 - t);
      let tx = t + dt * hz; let x = o + d * tx; let zx = height_of(x); let c1 = c; let den = density(x, zx, c1, foot, select(4u, 8u, close > 0)); let k = den.water + den.ice; hz = fract(hz + 0.61803399); count(1u, 1u);
      if (k > 1e-5) {
        if (close <= 0 && k * dt > 0.05 && hard) { close = 8; continue; } close = 8; nin++; let ms = dot(up_at(x), P.star.xyz);
        // depth toward the star: the near part through the same solid cloud (a simpler one leaves every lump unshaded), the rest from the light volume; kept while neither place nor depth has moved much
        if (since > P.tune.z * 0.02 || tx - from_ > 0.25 + 1.5 * foot) { count(2u, 1u); since = 0.0; from_ = tx; let vox = 2.0 * P.pages[max(c1.page, 0)].k.y / P.light.x; var s = min(0.03 + 0.4 * foot, 0.6); var a = 0.0; var ts = 0.0; let reach = clamp(1.2 * vox, 2.0 * s, 2.5); let gr = sqrt(max(reach / s - 1.0, 1.0)) * 0.9;
          for (var i = 0u; i < 3u; i++) { let y = x + P.star.xyz * (a + s * fract(hz + f32(i) * 0.618)); let zy = height_of(y); if (zy > top) { break; } var cy = c1; if (a + s > c1.tx) { cy = column_at(y, zy); } let e = density(y, zy, cy, max(foot, 0.4 * s), 4u); ts += (e.water + e.ice) * s; a += s; s *= gr; }
          let y = x + P.star.xyz * a; ts += shade_at(y, clamp(height_of(y), 0.0, top)).x; if (ms < -0.13) { ts = 300.0; } held = vec2f(ts, shade_at(x, zx).y); }
        since += k * dt;
        glow(k * dt, held.x, held.y, ms, den.ice / k, den.heap * (1.0 - den.ice / k) * (1.0 - 0.5 * smoothstep(1.0, 6.0, foot)), zx, tx);
      } else { close--; }
      t += dt;
    } else {
      var gap = 1e9; for (var i = 0; i < 3; i++) { if (on[i] > 0.0) { gap = min(gap, select(b[i] - z, z - tt[i], z > tt[i])); } } t += min(max(gap * 0.92 / am, 0.03), sidew); hz = fract(hz + 0.61803399);
    }
  }
  count(3u, n); count(4u, nin);
  // ---- far: whole columns, each layer crossed in closed form; also what is left when the walk has used its steps
  if (t < t1 && tc * Q2 < 5.5 && (n >= limit || max(t * px, 0.004) >= edge)) {
    let left = t1 - t; let n2 = u32(P.tune.y); var m = 0u; let p0 = o + d * t; var za = height_of(p0);
    let far_tx = max(P.pages[max(P.frame.w, 1u) - 1u].k.x, t * px); let cosv = abs(dot(up_at(o + d * (t + 0.5 * left)), d)); let run = left * sqrt(max(1.0 - cosv * cosv, 0.0)); let segs = clamp(ceil(run / far_tx), 1.0, f32(n2)); let ds = left / segs; let off = select(0.5, hz, segs > 1.5);
    for (; m < u32(segs) && tc * Q2 < 5.5; m++) {
      let ta = t + ds * f32(m); let mid = o + d * (ta + ds * off); let zm = height_of(mid); let c = column_at(mid, zm); let zb = height_of(o + d * (ta + ds)); let lo = min(za, zb); let hi = max(za, zb); let dz = max(hi - lo, 1e-3); let down = zb < za; count(5u, 1u);
      let ov0 = max(c.b, vec3f(lo)); let ov1 = min(c.t, vec3f(hi)); let um = up_at(mid); let ms = dot(um, P.star.xyz);
      for (var j = 0; j < 3; j++) { let i = select(j, 2 - j, down); let dzz = ov1[i] - ov0[i]; if (c.k[i] <= 0.0 || dzz <= 0.0) { continue; } let full = c.k[i] * dzz / dz * ds; let parts = select(1u, 2u, full > 1.0); var done = 0.0;
        for (var r = 0u; r < parts; r++) { let dd = select(select(full - done, min(1.5, 0.5 * full), parts == 2u && r == 0u), full, parts == 1u); let at = (done + middle(dd)) / full; done += dd; let zz = select(ov0[i] + at * dzz, ov1[i] - at * dzz, down);
          let tz = ta + ds * clamp(select(zz - za, za - zz, down) / dz, 0.0, 1.0); let x = o + d * tz; let y = x + up_at(x) * (zz - height_of(x)); var ts: f32; var tb = 0.0; count(6u, 1u);
          if (ms <= -0.13) { ts = 300.0; } else { let v = shade_at(y, zz); let l = (c.t[i] - zz) / max(ms, 0.02); let w = smoothstep(3.0 * c.tx, 1.5 * c.tx, l) * smoothstep(0.02, 0.06, ms); ts = v.x; if (w > 0.0) { let e2 = y + P.star.xyz * (l + 0.02); ts = mix(ts, c.k[i] * l + shade_at(e2, height_of(e2)).x, w); }
            for (var j2 = 0; j2 < 3; j2++) { tb += max(c.k[j2], 0.0) * max(min(zz, c.t[j2]) - c.b[j2], 0.0); } tb /= max(ms, 0.08); }
          let ice = select(select(0.0, smoothstep(6.0, 10.0, zz), i == 1), 1.0, i == 2); let foot = tz * px;
          glow(dd, ts, tb, ms, ice, select(c.heap.x, c.heap.y, i == 0) * (1.0 - 0.5 * smoothstep(1.0, 6.0, foot)) * (1.0 - ice), zz, tz); } }
      za = zb;
    }
  }
  count(7u, reads); let where_ = select(t1, far_w.x / max(far_w.y, 1e-6), far_w.y > 1e-4); textureStore(o_cloud, id.xy, vec4f(acc, exp(-tc))); let wy = way(o, d); textureStore(o_where, id.xy, vec4f(clamp((where_ - wy.t0) / max(wy.t1 - wy.t0, 1e-3), 0.0, 1.0), 1.0 - exp(-tc), 0.0, 0.0));
}

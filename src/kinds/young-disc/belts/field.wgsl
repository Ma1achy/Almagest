// #import ../noise.wgsl
// #import ../layer.wgsl
// A disc under gas that still falls in (photoreal/tools/objects/discs-systems/field.py: noise, sheared, surface, infall, dens, step_size; transfer.py: march), line by line: starlight scattered once along each
// ray, light scattered many times and the warmth of the dust from tables (kinds/young-disc/belts/field.ts), and what all of it takes away. Lengths in au; densities in g/cm2 along an au.
struct Field {
  near: vec4f, right: vec4f, up: vec4f, fwd: vec4f,   // as in march.wgsl
  star: vec4f, warm: vec4f, unit: vec4f,              // light at 1 au and how far dust goes; h nu / k over 5772 K and the inner edge; light of 1 and a step's length
  wide: vec4f,       // small and large column, radius, its power
  tall: vec4f,       // height at 100 au, its power, large grains' share of it, radius of the large grains
  hole: vec4f,       // of a cavity: radius, what is left; sharpness of the large grains' edge; strength of the texture
  fall: vec4f,       // gas that falls in: how far, how dense, radius it lands at, shape of its two openings
  optics: array<vec4f, 6>,   // k_abs, k_sca, g of small, then of large grains, for each band
  gaps: array<vec4f, 12>,
  columns: vec4f, many: vec4f, heat: vec4f,   // of each table: radii after its first even part (or in all), directions from the pole, round, the angles' own stretch
  turn: vec4u,       // passes done, first row, gaps, 1: cold sand alone
  seed: vec4f,       // of the texture; root of its height over radius at .3 of it
}
@group(0) @binding(0) var<uniform> m: Field;
@group(0) @binding(1) var columns_t: texture_3d<f32>;
@group(0) @binding(2) var many0: texture_3d<f32>;
@group(0) @binding(3) var many1: texture_3d<f32>;
@group(0) @binding(4) var many2: texture_3d<f32>;
@group(0) @binding(5) var smooth_: sampler;
@group(0) @binding(8) var heat_t: texture_3d<f32>;
fn hash1(ha: i32, hb: i32, hc: i32, hs: i32) -> f32 {
  var hx = bitcast<u32>(ha) * 1664525u + 1013904223u; var hy = bitcast<u32>(hb) * 1664525u + 1013904223u; var hz = bitcast<u32>(hc + hs * 7919) * 1664525u + 1013904223u;
  hx += hy * hz; hy += hz * hx; hz += hx * hy; hx ^= hx >> 16u; hy ^= hy >> 16u; hz ^= hz >> 16u; hx += hy * hz; return f32(hx) / 4294967296.0;
}
fn value(vp: vec3f, wrap: i32, vs: i32) -> f32 {
  let v0 = floor(vp); let vf = vp - v0; let vi = vec3i(v0); let vm = vec3f(vf.xy * vf.xy * vf.xy * (vf.xy * (vf.xy * 6.0 - 15.0) + 10.0), vf.z * vf.z * (3.0 - 2.0 * vf.z));
  let j0 = ((vi.y % wrap) + wrap) % wrap; let j1 = (j0 + 1) % wrap; var vo = 0.0;
  for (var vq = 0; vq < 2; vq++) { let vw = select(1.0 - vm.z, vm.z, vq == 1); vo += vw * mix(mix(hash1(vi.x, j0, vi.z + vq, vs), hash1(vi.x, j1, vi.z + vq, vs), vm.y), mix(hash1(vi.x + 1, j0, vi.z + vq, vs), hash1(vi.x + 1, j1, vi.z + vq, vs), vm.y), vm.x); }
  return 2.0 * vo - 1.0;
}
fn sheared(sr: f32, sphi: f32, sz: f32, sh: f32) -> f32 {
  let slr = log(sr); var st = 0.0; var samp = 0.5; var sn = 6.0; var sm = 5;
  for (var so = 0; so < 4; so++) { st += samp * value(vec3f(slr * sn, (sphi / 6.2831853 + slr * 0.75) * f32(sm), sz / (2.5 * sh * sr) * f32(so + 1)), sm, i32(m.seed.x) + so); sn *= 2.1; sm *= 2; samp *= 0.62; }
  return st;
}
// Columns of small and large grains at a radius of the disc, g/cm2.
fn surface(ur: f32) -> vec2f {
  let rin = m.warm.w; if (ur < rin * 0.75 || ur > m.star.w) { return vec2f(0.0); }
  let ux = ur / m.wide.z; let edge = exp(-pow(min(0.9 * rin / ur, 1.3), 24.0)); var us = m.wide.x * pow(ux, -m.wide.w) * exp(-pow(ux, 2.0 - m.wide.w)) * edge;
  var ul = m.wide.y * pow(ux, -m.wide.w) * edge / (1.0 + exp(min(m.hole.z * log(ur / m.tall.w), 80.0)));
  if (m.hole.x > 0.0) { let uc = 1.0 / (1.0 + exp(clamp(-(ur / m.hole.x - 1.0) / 0.055, -80.0, 80.0))); let ue = (ur / m.hole.x - 1.12) / 0.09; us *= m.hole.y + (1.0 - m.hole.y) * uc; ul *= uc * (1.0 + 1.2 * exp(-0.5 * min(ue * ue, 160.0))) + 1e-3 * m.hole.y; }
  for (var ug = 0u; ug < m.turn.z; ug++) {
    let gap = m.gaps[ug]; let ud = (ur - gap.x) / gap.y;
    if (abs(ud) < 6.0) { let uq = exp(-0.5 * pow(abs(ud) / 0.55, 3.0)); let uo = (ud - 1.35) / 0.42; us *= 1.0 - (1.0 - gap.z) * uq; ul *= 1.0 - (1.0 - gap.w) * uq; ul *= 1.0 + 0.9 * (1.0 - gap.w) * exp(-0.5 * min(uo * uo, 160.0)); }
  }
  return vec2f(us, ul);
}
// Rotating infall (Ulrich 1976) with two openings z = k R^1.5 cut out.
fn infall(fr: f32, fmu: f32) -> f32 {
  let fx = fr / m.fall.z; let mu = min(abs(fmu), 1.0); var m0 = 1.0;
  for (var fi = 0; fi < 14; fi++) {
    let ff = m0 * m0 * m0 + (fx - 1.0) * m0 - fx * mu; let fg = 3.0 * m0 * m0 + fx - 1.0; if (abs(fg) < 1e-9) { break; }
    let fn_ = m0 - ff / fg; if (abs(fn_ - m0) < 1e-7) { m0 = fn_; break; } m0 = max(fn_, 0.0);
  }
  m0 = clamp(m0, 1e-5, 1.0); let den = 1.0 + (3.0 * m0 * m0 - 1.0) / fx; let fv = m.fall.y * pow(fx, -1.5) / sqrt(1.0 + min(mu / m0, 1.0)) / max(den, 0.08);
  let fR = fr * sqrt(max(1.0 - mu * mu, 0.0)); let fc = min(fr * mu / (m.fall.w * pow(fR, 1.5) + 1e-9), 1000.0); let fe = fr / m.fall.x; return fv * (1.0 / (1.0 + pow(fc, 10.0)) + 2e-3) * exp(-min(fe * fe, 80.0));
}
// Small and large grains at a point.
fn dens(dp: vec3f) -> vec2f {
  let dr = length(dp); if (dr < m.warm.w * 0.75 || dr > m.star.w) { return vec2f(0.0); }
  var env = 0.0; let rough = m.hole.w; if (m.fall.y > 0.0) { env = infall(dr, dp.z / dr); }
  if (env > 0.0 && rough > 0.0) {
    var dq = m.fall.x * 0.45; var de = 0.0; var da = 1.0;
    for (var dn = 0; dn < 3; dn++) { de += da * value(vec3f(dp.x / dq + 7.3 * f32(dn), dp.y / dq + 1.7, dp.z / dq + 3.1), 1048576, i32(m.seed.x) + 50 + dn); dq *= 0.47; da *= 0.6; }
    env *= exp(4.0 * rough * de - 0.6 * rough);
  }
  let dR = length(dp.xy); let dh = m.tall.x * pow(dR / 100.0, m.tall.y); if (abs(dp.z) > 7.0 * dh) { return vec2f(env, 0.0); }
  let both = surface(dR); let zz = dp.z / dh; var thin = exp(-0.5 * zz * zz);
  if (rough > 0.0 && both.x > 0.0) { thin *= max(1.0 + rough * (0.6 + 0.35 * abs(zz)) * sheared(dR, atan2(dp.y, dp.x), dp.z, dh / dR), 0.15); }
  let dl = dh * m.tall.z; let zl = dp.z / dl; return vec2f(both.x * thin / (2.5066283 * dh) + env, select(0.0, both.y * exp(-0.5 * min(zl * zl, 80.0)) / (2.5066283 * dl), abs(zl) < 7.0));
}
// A share of the way over which density can change.
fn step_size(tp: vec3f, fine: f32, sand: bool) -> f32 {
  let tR = length(tp.xy); let tr = length(tp); let th = m.tall.x * pow(max(tR, 0.3 * tr) / 100.0, m.tall.y); let off = abs(tp.z); var ts = th + 0.5 * max(off - 3.0 * th, 0.0);
  if (sand) { let tl = th * m.tall.z; ts = min(ts, tl + 0.35 * max(off - 3.0 * tl, 0.0)); }
  ts = min(ts, 0.25 * tr); if (tR < 3.0 * m.warm.w) { ts = min(ts, 0.15 * m.warm.w + 0.4 * abs(tR - m.warm.w)); }
  return fine * ts + 1e-5;
}
// Where a place lies among the points of a table: radii even to twice the inner edge and then in equal ratios; directions crowded at the disc's plane.
fn stretch(e: f32, own: f32) -> f32 { return asinh(1.5707963 / (own * m.seed.y)) * e; }
fn angle_at(ae: f32, an: f32, ak: f32) -> f32 { return 1.5707963 + ak * m.seed.y * sinh(stretch(-1.0 + 2.0 * ae / an, ak)); }
fn angle_of(at: f32, an: f32, ak: f32) -> f32 { return (asinh((at - 1.5707963) / (ak * m.seed.y)) / stretch(1.0, ak) + 1.0) * 0.5 * an; }
fn column_radius(ci: f32) -> f32 { let c2 = 2.0 * m.warm.w; return select(c2 * pow(m.star.w / c2, (ci - 59.0) / (m.columns.x - 1.0)), m.warm.w * 0.6 + (c2 - m.warm.w * 0.6) * ci / 59.0, ci <= 59.0); }
fn field_wall(wi: f32, wn: f32) -> f32 { let w1 = floor(wn / 5.0); let w2 = 2.0 * m.warm.w; return select(w2 * pow(m.star.w / w2, (wi - w1) / (wn - w1)), 0.75 * m.warm.w + (w2 - 0.75 * m.warm.w) * wi / w1, wi <= w1); }
fn middle(mi: f32, mn: f32) -> f32 { return sqrt(field_wall(mi, mn) * field_wall(mi + 1.0, mn)); }
// Cells' middles: radius and direction as places in a table of n and nt.
fn among(br: f32, bt: f32, bg: vec4f) -> vec2f {
  let b2 = 2.0 * m.warm.w; let b1 = floor(bg.x / 5.0); let be = select(b1 + (bg.x - b1) * log(br / b2) / log(m.star.w / b2), b1 * (br - 0.75 * m.warm.w) / (b2 - 0.75 * m.warm.w), br <= b2);
  var bi = clamp(floor(be), 0.0, bg.x - 1.0); if (br < middle(bi, bg.x)) { bi -= 1.0; } bi = clamp(bi, 0.0, bg.x - 2.0); let ba = clamp((br - middle(bi, bg.x)) / (middle(bi + 1.0, bg.x) - middle(bi, bg.x)), 0.0, 1.0);
  let edge0 = vec2f(0.0, 3.14159265); var bj = clamp(floor(angle_of(bt, bg.y, bg.w)), 0.0, bg.y - 1.0); if (bt < half_way(bj, bg)) { bj -= 1.0; } bj = clamp(bj, 0.0, bg.y - 2.0); let bb = clamp((bt - half_way(bj, bg)) / (half_way(bj + 1.0, bg) - half_way(bj, bg)), edge0.x, 1.0);
  return vec2f(bi + ba, bj + bb);
}
fn half_way(hj: f32, hg: vec4f) -> f32 { let h0 = select(angle_at(hj, hg.y, hg.w), 0.0, hj <= 0.0); let h1 = select(angle_at(hj + 1.0, hg.y, hg.w), 3.14159265, hj + 1.0 >= hg.y); return 0.5 * (h0 + h1); }
fn columns_among(kr: f32, kt: f32) -> vec2f {
  let k2 = 2.0 * m.warm.w; let k0 = 0.6 * m.warm.w; let ke = select(59.0 + (m.columns.x - 1.0) * log(kr / k2) / log(m.star.w / k2), 59.0 * (kr - k0) / (k2 - k0), kr <= k2); let ki = clamp(floor(ke), 0.0, 57.0 + m.columns.x); let ka = clamp((kr - column_radius(ki)) / (column_radius(ki + 1.0) - column_radius(ki)), 0.0, 1.0);
  let kj = clamp(floor(angle_of(kt, m.columns.y, m.columns.w)), 0.0, m.columns.y - 1.0); let kb = clamp((kt - angle_at(kj, m.columns.y, m.columns.w)) / (angle_at(kj + 1.0, m.columns.y, m.columns.w) - angle_at(kj, m.columns.y, m.columns.w)), 0.0, 1.0); return vec2f(ki + ka, kj + kb);
}
fn field_hg(gc: vec3f, gg: vec3f) -> vec3f { let ge = 1.0 + gg * gg - 2.0 * gg * gc; return (1.0 - gg * gg) / (12.566370614 * ge * sqrt(ge)); }
fn field_em1(ex: vec3f) -> vec3f { return select(exp(ex) - 1.0, ex * (1.0 + 0.5 * ex), ex < vec3f(1e-3)); }
fn field_glow(gt: f32) -> vec3f { let gx = m.warm.xyz * 5772.0 / gt; return field_em1(min(m.warm.xyz, vec3f(80.0))) / field_em1(min(gx, vec3f(80.0))) * select(vec3f(1.0), vec3f(0.0), gx >= vec3f(80.0)); }
// Mean light over its own glow at a depth inside an even slab that also scatters (Miyake & Nakagawa 1993).
fn slab_j(jt: vec3f, ja: vec3f, jw: vec3f) -> vec3f { let je = sqrt(max(1.0 - jw, vec3f(1e-9))); let js = 1.7320508 * je; return 1.0 - (exp(-js * jt) + exp(-js * max(ja - jt, vec3f(0.0)))) / (exp(-js * ja) * (1.0 - je) + 1.0 + je); }
fn above(cx: f32) -> f32 { let ct = 1.0 / (1.0 + 0.3275911 * cx); return ((((1.061405429 * ct - 1.453152027) * ct + 1.421413741) * ct - 0.284496736) * ct + 0.254829592) * ct * exp(-cx * cx); }
struct Told { light: vec3f, clear: vec3f }
fn along(q0: vec3f, d: vec3f, s0: f32, s1: f32) -> Told {
  let ka = vec3f(m.optics[0].x, m.optics[1].x, m.optics[2].x); let ks = vec3f(m.optics[0].y, m.optics[1].y, m.optics[2].y); let kg = vec3f(m.optics[0].z, m.optics[1].z, m.optics[2].z);
  let la = vec3f(m.optics[3].x, m.optics[4].x, m.optics[5].x); let ls = vec3f(m.optics[3].y, m.optics[4].y, m.optics[5].y); let lg = vec3f(m.optics[3].z, m.optics[4].z, m.optics[5].z);
  var sum = vec3f(0.0); var tau = vec3f(0.0); var at = s0; let fine = m.unit.w; let sand = m.turn.w > 0u;
  for (var i = 0; i < 6000; i++) {
    if (at >= s1) { break; }
    let from_ = q0 + at * d; var ds = min(step_size(from_, fine, sand), s1 - at); ds = min(ds, 1.5 * step_size(from_ + ds * d, fine, sand) + 1e-6);
    let p = from_ + 0.5 * ds * d; let mid = at + 0.5 * ds; at += ds; let sl = dens(p); if (sl.x + sl.y <= 0.0) { continue; }
    let r2 = dot(p, p); let r = sqrt(r2); let ca = mid / r; let R = length(p.xy) + 1e-12; let th = acos(clamp(p.z / r, -1.0, 1.0)); let round = fract(atan2(p.y, p.x) / 6.2831853);
    let kt = (sl.x * (ka + ks) + sl.y * (la + ls)) * ds; let ss = sl.x * ks; let sb = sl.y * ls; var src = vec3f(0.0);
    if (!sand) {
      let c = exp(textureSampleLevel(columns_t, smooth_, vec3f(round + 0.5 / m.columns.z, (columns_among(r, th).yx + 0.5) / vec2f(m.columns.y + 1.0, m.columns.x + 59.0)), 0.0).xy);
      src += m.star.xyz / r2 * exp(-min(c.x * (ka + ks) + c.y * (la + ls), vec3f(80.0))) * (ss * field_hg(vec3f(-ca), kg) + sb * field_hg(vec3f(-ca), lg));
      // The stored light is one lobe about its own flux; scattered with g it is, exactly, a lobe g times as sharp.
      let where_ = vec3f(round + 0.5 / m.many.z, (among(r, th, m.many).yx + 0.5) / m.many.yx); let to = vec3f(-ca, -((p.x * d.x + p.y * d.y) * p.z / R - R * d.z) / r, (p.y * d.x - p.x * d.y) / R);
      let f0 = textureSampleLevel(many0, smooth_, where_, 0.0); let f1 = textureSampleLevel(many1, smooth_, where_, 0.0); let f2 = textureSampleLevel(many2, smooth_, where_, 0.0);
      let j = exp(vec3f(f0.x, f1.x, f2.x)); let sharp = vec3f(length(f0.yzw), length(f1.yzw), length(f2.yzw)); let lean = vec3f(dot(f0.yzw, to), dot(f1.yzw, to), dot(f2.yzw, to)) / max(sharp, vec3f(1e-12)); let q = min(sharp, vec3f(0.98));
      src += select(vec3f(0.0), m.star.xyz * j * 12.566370614 * (ss * field_hg(lean, kg * q) + sb * field_hg(lean, lg * q)), j > vec3f(1e-25));
    }
    let T = textureSampleLevel(heat_t, smooth_, vec3f(0.5, (among(r, th, m.heat).yx + 0.5) / m.heat.yx), 0.0).x; let B = field_glow(max(T, 3.0)); let take = sl.x * ka + sl.y * la;
    if (sand && sl.y > 0.0) {
      // Scattered glow among large grains: a slab along the local upright.
      let col = surface(R); var w = sb * (1.0 - lg) + ss * (1.0 - kg); w = w / (w + take); let tv = col.y * (la + ls * (1.0 - lg)) + col.x * ka; let hl = m.tall.x * pow(R / 100.0, m.tall.y) * m.tall.z;
      src += B * (take + select(vec3f(0.0), (ss + sb) * slab_j(0.5 * tv * above(abs(p.z) / (1.41421356 * hl)), tv, w), ls > 0.5 * la));
    } else { src += B * take; }
    let share = select(vec3f(1.0), (1.0 - exp(-kt)) / max(kt, vec3f(1e-30)), kt > vec3f(1e-3)); sum += exp(-tau) * src * ds * share; tau += kt;
    if (min(tau.x, min(tau.y, tau.z)) >= 14.0) { break; }
  }
  return Told(sum, exp(-min(tau, vec3f(80.0))));
}
@compute @workgroup_size(8, 4)
fn field(@builtin(global_invocation_id) id: vec3u) {
  let texel = vec2u(id.x, id.y + m.turn.y);
  if (f32(texel.x) >= m.up.w || f32(texel.y) >= m.fwd.w) { return; }
  cast_dice(texel, m.turn.x);
  let u = (f32(texel.x) + chance() - 0.5 * m.up.w) * m.right.w; let v = -(f32(texel.y) + chance() - 0.5 * m.fwd.w) * m.right.w; let to = m.fwd.xyz + u * m.right.xyz + v * m.up.xyz; let len = length(to); let d = to / len;
  let base = m.near.xyz + m.near.w * (u * m.right.xyz + v * m.up.xyz); let near = dot(base, d); let q0 = base - near * d; let eye = near - m.near.w * len; let p2 = dot(q0, q0); let rmax = m.star.w; let L = sqrt(max(rmax * rmax - p2, 0.0));
  if (p2 >= rmax * rmax || L <= eye) { keep(texel, m.turn.x, vec3f(0.0), vec3f(1.0), 0.0); return; }
  let o = along(q0, d, max(eye, -L), L); keep(texel, m.turn.x, o.light / m.unit.xyz, o.clear, 0.0);
}

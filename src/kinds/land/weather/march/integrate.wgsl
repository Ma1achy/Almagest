// #import ../../../../engine/render/shaders/phase.wgsl
// #import ../../../../engine/render/volume/march/closure.wgsl
// source: cloud/planet-clouds-4 render.rs (ray_), unified closure & mixed air+cloud RTE substep.
struct Bands { a: vec4f, b: vec4f, c: vec2f }
fn all_(x: f32) -> Bands { return Bands(vec4f(x), vec4f(x), vec2f(x)); }
fn add_(x: Bands, y: Bands) -> Bands { return Bands(x.a + y.a, x.b + y.b, x.c + y.c); }
fn mul_(x: Bands, y: Bands) -> Bands { return Bands(x.a * y.a, x.b * y.b, x.c * y.c); }
fn by_(x: Bands, k: f32) -> Bands { return Bands(x.a * k, x.b * k, x.c * k); }
fn over_(x: Bands, y: Bands) -> Bands { return Bands(x.a / max(y.a, vec4f(1e-15)), x.b / max(y.b, vec4f(1e-15)), x.c / max(y.c, vec2f(1e-15))); }
fn mix_(x: Bands, y: Bands, k: f32) -> Bands { return Bands(mix(x.a, y.a, k), mix(x.b, y.b, k), mix(x.c, y.c, k)); }
fn exp_(x: Bands) -> Bands { return Bands(exp(x.a), exp(x.b), exp(x.c)); }
fn floor_(x: Bands) -> Bands { return Bands(max(x.a, vec4f(0.0)), max(x.b, vec4f(0.0)), max(x.c, vec2f(0.0))); }

struct Vol { e: vec4f, n: vec4f, c: vec4f, k: vec4f, at: vec4u }
struct March { star: vec4f, q: f32, vols: u32, pad0: u32, pad1: u32, vol: array<Vol, 2> }
@group(0) @binding(4) var<uniform> way: March;
@group(0) @binding(5) var<storage, read> air: array<f32>;             // source: export_air.py (Air::load)
@group(0) @binding(6) var<storage, read> toward: array<u32>;
fn depth_of(i: u32) -> f32 { return unpack2x16float(toward[i >> 1u])[i & 1u]; }
const PI = 3.14159265;
const NB = 10u;

fn n_shell() -> u32 { return u32(air[1]); }
fn n_sun() -> u32 { return u32(air[2]); }
fn n_mean() -> u32 { return u32(air[3]); }
fn n_kind() -> u32 { return u32(air[4]); }
fn n_angle() -> u32 { return u32(air[5]); }
fn at_sun() -> u32 { return 7u + n_shell(); }
fn at_mean() -> u32 { return at_sun() + n_sun(); }
fn at_angle() -> u32 { return at_mean() + n_mean(); }
fn at_band() -> u32 { return at_angle() + n_angle() + 4u * NB; }
fn stride() -> u32 { let s = n_shell() - 1u; return 2u + 3u * s + n_kind() * s + n_shell() * n_sun() + n_shell() * n_mean() * 3u + n_mean() + n_kind() * n_angle(); }
fn of_ext() -> u32 { return at_band() + 2u; }
fn of_sca() -> u32 { return of_ext() + 3u * (n_shell() - 1u); }
fn of_tau() -> u32 { return of_sca() + n_kind() * (n_shell() - 1u); }
fn of_m() -> u32 { return of_tau() + n_shell() * n_sun(); }
fn of_ph() -> u32 { return of_m() + n_shell() * n_mean() * 3u + n_mean(); }
fn at_drop() -> u32 { return at_band() + NB * stride(); }
fn at_ice() -> u32 { return at_drop() + n_angle(); }
fn at_white() -> u32 { return at_ice() + n_angle(); }
fn at_hue() -> u32 { return at_white() + 2u * NB; }
struct Loc { i: u32, f: f32 }
fn loc(at: u32, n: u32, x: f32) -> Loc {
  var lo = 0u; var hi = n; while (lo < hi) { let m = (lo + hi) / 2u; if (air[at + m] < x) { lo = m + 1u; } else { hi = m; } }
  let i = clamp(lo, 1u, n - 1u) - 1u; return Loc(i, clamp((x - air[at + i]) / (air[at + i + 1u] - air[at + i]), 0.0, 1.0));
}
fn shell_z(i: u32) -> f32 { return (air[7u + i] - air[7]) * 1e-3; }
fn shell(z: f32) -> Loc { let n = n_shell(); var i = 0u; while (i < n - 2u && shell_z(i + 1u) <= z) { i++; } return Loc(i, clamp((z - shell_z(i)) / (shell_z(i + 1u) - shell_z(i)), 0.0, 1.0)); }
fn pick(at: u32) -> Bands { let s = stride(); return Bands(vec4f(air[at], air[at + s], air[at + 2u * s], air[at + 3u * s]), vec4f(air[at + 4u * s], air[at + 5u * s], air[at + 6u * s], air[at + 7u * s]), vec2f(air[at + 8u * s], air[at + 9u * s])); }
fn row(at: u32) -> Bands { return Bands(vec4f(air[at], air[at + 1u], air[at + 2u], air[at + 3u]), vec4f(air[at + 4u], air[at + 5u], air[at + 6u], air[at + 7u]), vec2f(air[at + 8u], air[at + 9u])); }
fn sun_at(z: f32, mu: f32) -> Bands {
  let lit = sm(-0.0052, 0.0052, mu + sqrt(max(z * (z + 2.0 * sky.r), 0.0)) / (sky.r + z)); if (lit <= 0.0) { return all_(0.0); }
  let k = shell(z); let n = n_sun(); let j = loc(at_sun(), n, mu); let o = of_tau() + k.i * n + j.i;
  return by_(exp_(by_(mix_(mix_(pick(o), pick(o + 1u), j.f), mix_(pick(o + n), pick(o + n + 1u), j.f), k.f), -1.0)), lit);
}
struct Diffuse { j: Bands, up: Bands, to: Bands }
fn diffuse_one(o: u32, n: u32, j: f32, k: f32) -> Bands { return mix_(mix_(pick(o), pick(o + 3u), j), mix_(pick(o + n), pick(o + n + 3u), j), k); }
fn diffuse(z: f32, mu: f32) -> Diffuse { let k = shell(z); let j = loc(at_mean(), n_mean(), mu); let n = 3u * n_mean(); let o = of_m() + k.i * n + 3u * j.i; return Diffuse(diffuse_one(o, n, j.f, k.f), diffuse_one(o + 1u, n, j.f, k.f), diffuse_one(o + 2u, n, j.f, k.f)); }

fn crosses(p: vec3f, d: vec3f, h: f32, last: bool) -> f32 {
  let b = dot(vec3f(p.xy, p.z + sky.r), d); let z = height_of(p); let c = (z - h) * (z + h + 2.0 * sky.r); let q = b * b - c; if (q <= 0.0) { return -1.0; } let s = sqrt(q);
  if (last) { if (b < 0.0) { return -b + s; } return -c / (b + s); }
  if (b < 0.0) { return c / (-b + s); } return -b - s;
}
fn level_z(v: u32, k: u32) -> f32 { let x = f32(k) / f32(way.vol[v].at.z - 1u); return way.vol[v].k.z * (0.55 * x + 0.45 * x * x); }
fn level_of(v: u32, z: f32) -> u32 { let n = way.vol[v].at.z; var k = 0u; while (k < n - 2u && level_z(v, k + 1u) <= z) { k++; } return k; }
fn vol_plane(v: u32, k: u32, u: vec2f) -> f32 { let n = way.vol[v].at.y; let i = vec2u(u); let f = u - vec2f(i); let a = way.vol[v].at.x + (k * n + i.y) * n + i.x;
  return mix(mix(depth_of(a), depth_of(a + 1u), f.x), mix(depth_of(a + n), depth_of(a + n + 1u), f.x), f.y);
}
fn vol_read(v: u32, p: vec3f) -> f32 {
  let z = height_of(p); if (z >= way.vol[v].k.z) { return 0.0; }
  let q = vec3f(dot(way.vol[v].e.xyz, p) + way.vol[v].e.w, dot(way.vol[v].n.xyz, p) + way.vol[v].n.w, dot(way.vol[v].c.xyz, p) + way.vol[v].c.w); if (q.z <= 0.0) { return -1.0; }
  let l = length(q.xy); let h = way.vol[v].k.y; let k = select(atan2(l, q.z) / max(l, 1e-9), 1.0 / (sky.r + z), l < 1e-5) * sky.r / way.vol[v].k.x; let u = q.xy * k + h - 0.5;
  if (any(u < vec2f(0.0)) || any(u >= vec2f(2.0 * h - 1.001))) { return -1.0; }
  let i = level_of(v, z); let f = clamp((z - level_z(v, i)) / (level_z(v, i + 1u) - level_z(v, i)), 0.0, 1.0); return mix(vol_plane(v, i, u), vol_plane(v, i + 1u, u), f);
}
fn vol_step(v: u32, z: f32) -> f32 { let i = level_of(v, z); return level_z(v, i + 1u) - level_z(v, i); }
fn vol_whole(v: u32, p: vec3f) -> f32 { if (dot(up_at(p), way.star.xyz) <= 0.02) { return -1.0; } let t = crosses(p, -way.star.xyz, 0.02, false); if (t < 0.0) { return -1.0; } return vol_read(v, p - way.star.xyz * t); }
fn depth_along(p: vec3f, to: vec3f, foot: f32, n: u32, first: f32, jit: f32) -> f32 {
  if (height_of(p) > sky.top) { return 0.0; } var l = max(crosses(p, to, sky.top, true), 0.0); let ground = crosses(p, to, 0.0, false); if (ground > 0.0) { l = min(l, ground); } l = min(l, 420.0 * sky.top / 19.0); if (l < 1e-4) { return 0.0; }
  var g = 1.05; for (var i = 0; i < 14; i++) { let s = first * (pow(g, f32(n)) - 1.0) / (g - 1.0); g = max(g * pow(l / s, 1.0 / f32(n)), 1.0001); }
  var t = 0.0; var d = first; var s = 0.0;
  for (var i = 0u; i < n; i++) { let x = p + to * (t + d * fract(jit + f32(i) * 0.618)); let a = cloud_at(x, max(foot, d * 0.5)); var k = a.drops + a.ice; if (a.c[11] > 0.5) { k += rain_at(x, foot, a); } s += k * d; t += ray_step(t, d, 0.0); d *= g; if (t >= l || s > 90.0) { break; } }
  return s;
}
fn star_depth(p: vec3f, foot: f32, n: u32, first: f32, jit: f32, ns: u32) -> f32 {
  let z = height_of(p); let m = max(dot(up_at(p), way.star.xyz), 0.03); var W4 = array<f32, 4>(0.08, 0.17, 0.30, 0.45); var W2 = array<f32, 2>(0.32, 0.68);
  for (var v = 0u; v < way.vols; v++) {
    let cell = way.vol[v].k.x; let reach = min(max(1.3 * cell, vol_step(v, z) / m), 6.0 * cell); let rest = vol_read(v, p + way.star.xyz * reach); if (rest < 0.0) { continue; } if (rest > 40.0) { return rest; }
    var s = 0.0; var t = 0.0;
    for (var i = 0u; i < ns; i++) { let d = reach * select(W2[i & 1u], W4[i], ns == 4u); let a = cloud_at(p + way.star.xyz * (t + d * fract(jit + f32(i) * 0.618)), max(foot, d * 0.5)); s += (a.drops + a.ice) * d; t += ray_step(t, d, 0.0); }
    return s + rest;
  }
  return depth_along(p, way.star.xyz, foot, n, first, jit);
}
fn star_soft(p: vec3f, foot: f32, n: u32, first: f32, jit: f32) -> f32 { for (var v = 0u; v < way.vols; v++) { let t = vol_read(v, p); if (t >= 0.0) { return t; } } return depth_along(p, way.star.xyz, foot, n, first, jit); }

fn mean_t_bands(x: Bands) -> Bands {
  return Bands(
    cloudMeanTrans4(x.a),
    cloudMeanTrans4(x.b),
    vec2f(cloudMeanTrans(x.c.x), cloudMeanTrans(x.c.y)),
  );
}
fn ground_bounce_bands(depth: f32, totalDepth: f32, cosine: f32, al: Bands, viewCos: f32) -> Bands {
  return Bands(
    cloudGroundBounce4(depth, totalDepth, cosine, al.a, viewCos),
    cloudGroundBounce4(depth, totalDepth, cosine, al.b, viewCos),
    vec2f(cloudGroundBounce(depth, totalDepth, cosine, al.c.x, viewCos), cloudGroundBounce(depth, totalDepth, cosine, al.c.y, viewCos)),
  );
}
fn sky_diffuse_bands(depth: f32, totalDepth: f32, al: Bands, viewCos: f32) -> Bands {
  return Bands(
    cloudSkyDiffuse4(depth, totalDepth, al.a, viewCos),
    cloudSkyDiffuse4(depth, totalDepth, al.b, viewCos),
    vec2f(cloudSkyDiffuse(depth, totalDepth, al.c.x, viewCos), cloudSkyDiffuse(depth, totalDepth, al.c.y, viewCos)),
  );
}
fn sky_down_bands(skyJ: Bands, skyUp: Bands) -> Bands {
  return Bands(
    cloudSkyDownFromJH4(skyJ.a, -skyUp.a),
    cloudSkyDownFromJH4(skyJ.b, -skyUp.b),
    max(skyJ.c - 2.0 * skyUp.c, vec2f(0.0)),
  );
}
fn sky_up_air_bands(skyJ: Bands, skyUp: Bands, gndSun: Bands, cosine: f32, al: Bands) -> Bands {
  let bounceC = clamp(al.c, vec2f(0.0), vec2f(0.999)) * gndSun.c * (max(cosine, 0.0) / PI);
  let iDownC = max(skyJ.c - 2.0 * skyUp.c, vec2f(0.0));
  let iUpC = max(skyJ.c + 2.0 * skyUp.c, vec2f(0.0));
  return Bands(
    cloudSkyUpAir4(skyJ.a, -skyUp.a, gndSun.a, cosine, al.a),
    cloudSkyUpAir4(skyJ.b, -skyUp.b, gndSun.b, cosine, al.b),
    max(iUpC - clamp(al.c, vec2f(0.0), vec2f(0.999)) * iDownC - bounceC, vec2f(0.0)),
  );
}
fn face_of(p: vec3f, slope: vec2f) -> vec3f { for (var s = 0u; s < sky.sheets; s++) { if (on_sheet(s, p).x >= 0.0) { return normalize(up_at(p) - sky.sheet[s].e.xyz * slope.x - sky.sheet[s].n.xyz * slope.y); } } return up_at(p); }
fn air_step(hs: f32, z: f32, am: f32) -> f32 { return min((0.9 * hs + 0.16 * max(z, 0.0)) / am, 9.0 * hs + 0.6 * max(z, 0.0)); }
struct Layer { b: f32, h: f32, k: f32 }
var<private> LAY: array<u32, 4> = array<u32, 4>(0u, 3u, 12u, 6u);

struct Seen { light: Bands, left: Bands, cloud: f32, ground: f32, steps: u32, place: f32 }
fn ray(o: vec3f, d: vec3f, px: f32, jit: f32) -> Seen { return ray_to(o, d, px, jit, 1e30); }
fn ray_to(o: vec3f, d: vec3f, px: f32, jit: f32, far: f32) -> Seen {
  var out: Seen; out.light = all_(0.0); out.left = all_(1.0); let atop = shell_z(n_shell() - 1u); let end = crosses(o, d, atop, true); if (end <= 0.0) { return out; }
  let down = crosses(o, d, 0.0, false); let hit = down > 0.0 || far < end; let t1 = select(end, min(far, select(1e30, down, down > 0.0)), hit); let s = way.star.xyz; let q = way.q; let cs = dot(d, s); let ang = loc(at_angle(), n_angle(), acos(clamp(cs, -1.0, 1.0))); let qp = 1.0 / (4.0 * PI); let nw = n_shell() - 1u;
  let drop_ph = CLOUD_FIT_W0 * qp * mix(air[at_drop() + ang.i], air[at_drop() + ang.i + 1u], ang.f); let ice_ph = CLOUD_FIT_W0 * qp * mix(air[at_ice() + ang.i], air[at_ice() + ang.i + 1u], ang.f); let s1 = CLOUD_FIT_W1 * phase_hg(cs, CLOUD_FIT_G1); let s2 = CLOUD_FIT_W2 * phase_hg(cs, CLOUD_FIT_G2);
  let hue = arrayLength(&air) >= at_hue() + 2u * NB * n_angle(); var tint: array<Bands, 2>;
  if (hue) { for (var m = 0u; m < 2u; m++) { var v: array<f32, 10>; for (var l = 0u; l < NB; l++) { let a = at_hue() + (m * NB + l) * n_angle() + ang.i; v[l] = CLOUD_FIT_W0 * qp * mix(air[a], air[a + 1u], ang.f); } tint[m] = Bands(vec4f(v[0], v[1], v[2], v[3]), vec4f(v[4], v[5], v[6], v[7]), vec2f(v[8], v[9])); } }
  let q0 = CLOUD_FIT_Q0; let q2 = CLOUD_FIT_Q2; let qv = vec3f(q0, sqrt(q0 * q2), q2); let swap = 1.2 / (0.45 + 1.1 * jit);
  let hs = atop / 100.0; let white0 = row(at_white()); let white1 = row(at_white() + NB); let ground_al = pick(at_band() + 1u); let tall = max(sky.top / 19.0, 1.0);
  var t = max(crosses(o, d, atop, false), 0.0); var tc = 0.0; var next = -1.0; var sa = all_(0.0); var sun = all_(0.0); var sun_gnd = all_(0.0); var ms_air = 0.0; var dj: Diffuse; var wr = 0.0; var kx = 0u; var hz = jit; var last_z = -99.0; var gone = vec3f(1.0); var close = 0; var n = 0u; var seen_at = vec2f(0.0);
  while (t < t1 - 1e-6 && n < 4000u) {
    n++;
    let p = o + d * t; let z = height_of(p); let mv = dot(up_at(p), d); let foot = max(t * px, 0.004); let am = max(abs(mv), 0.012);
    var dt = air_step(hs, z, am) * (0.55 + 0.6 * hz); var e = vec2f(0.0); var cl = false; var tx = 0.0; var c: array<f32, 24>;
    if (z < sky.top && tc * q2 < 4.2) {
      let near = foot < swap; let mg = select(0.0, 0.9, near); let got = sky_read(p); c = got.c; tx = got.tx; var gap = 1e9; var inn = 1e9; var hard = false; var deck = false;
      for (var i = 0u; i < 5u; i++) {
        var y = Layer(0.0, max(c[3], 0.5) + 0.25, select(0.0, 0.1, c[11] > 0.5)); if (i < 4u) { let l = LAY[i]; y = Layer(c[l], c[l + 1u], c[l + 2u]); } if (y.k <= 0.0) { continue; }
        let b = y.b - mg * select(0.4, 1.2, i == 2u && y.k > 6.0); let h = y.h + mg;
        if (z >= b && z <= h) { inn = min(inn, h - b); hard = hard || i < 2u; deck = deck || i == 2u; } else { gap = min(gap, select(b - z, z - h, z > h)); }
      }
      var fine = (0.022 + 2.2 * foot) * (1.0 + 0.35 * min(tc, 8.0)) / q; let side = max(min(0.10 + 0.012 * t, 0.6 * max(tx, 0.1)), fine);
      if (inn < 1e8) {
        if (!hard) { fine = select(min(fine * 2.2, 1.2), min(min(fine * 2.5, 0.12 / max(am, 0.06)), 0.8), deck); }
        let v = inn / 13.0 / am / q; let slow = min(max(0.6 * foot, 0.012) * (1.0 + 0.45 * min(tc, 12.0)) / q, fine); if (near) { dt = min(dt, min(v, select(fine, slow, close > 0))); } else { dt = min(dt, min(v, tx * 1.2)); }
        var x = p + d * (dt * hz); var f = cloud_at(x, foot);
        if (near) { let k = f.drops + f.ice; let most = (0.6 + 0.6 * tc) / q; if (k * dt > most) { dt = max(most / k, 0.0012); x = p + d * (dt * hz); f = cloud_at(x, foot); } }
        var ra = 0.0; if (f.c[11] > 0.5) { ra = rain_at(x, foot, f); } wr = ra / max(f.drops + f.ice + ra, 1e-9); e = vec2f(f.drops + ra, f.ice); cl = e.x + e.y > 1e-5;
        if (near && hard && cl && close <= 0 && (e.x + e.y) * dt > 0.05) { close = 8; hz = fract(hz + 0.618034); continue; }
        if (cl) { close = 8; } else { close--; }
      } else { let v = max(gap * 0.92 / am, 0.03); dt = min(dt, max(min(v, select(tx * 1.5, side, near)), clear_way(p, z, am))); }
    } else if (z >= sky.top && mv < 0.0) { dt = min(dt, max((z - sky.top) / am, 0.05) + 0.01); }
    dt = min(dt, t1 - t); hz = fract(hz + 0.618034);
    if (t >= next || abs(z - last_z) > (0.25 * hs + 0.06 * abs(z)) * (0.5 + hz)) {
      let m = p + d * (0.5 * dt); let zm = max(height_of(m), 0.001); let um = up_at(m); let ms = dot(um, s); let dz = dot(um, d); let dh = (cs - ms * dz) / sqrt(max(1.0 - ms * ms, 1e-9)); sun = sun_at(zm, ms); sun_gnd = sun_at(0.02, ms); ms_air = ms; dj = diffuse(zm, ms); kx = shell(zm).i;
      var sum = all_(0.0); for (var k = 0u; k < n_kind(); k++) { let ph = of_ph() + k * n_angle() + ang.i; sum = add_(sum, mul_(pick(of_sca() + k * nw + kx), mix_(pick(ph), pick(ph + 1u), ang.f))); }
      let ext = pick(of_ext() + kx); let flux = mul_(pick(of_ext() + 2u * nw + kx), add_(by_(dj.up, dz), by_(dj.to, dh)));
      sa = add_(by_(mul_(over_(sum, ext), sun), qp), mul_(over_(pick(of_ext() + nw + kx), ext), floor_(add_(dj.j, by_(flux, -1.0))))); next = t + air_step(hs, z, am) * (0.35 + 0.9 * hz); last_z = z;
    }
    let left_before = out.left;
    let tcl = exp(-tc);
    let w_air = by_(pick(of_ext() + kx), 1e3 * dt);
    let k_step = select(0.0, e.x + e.y, cl);
    let dd_step = k_step * dt;
    // source: Rybicki & Lightman §1.4, homogeneous mixed air+cloud substep formal solution.
    out.light = add_(out.light, by_(mul_(mul_(left_before, mul_(w_air, mean_t_bands(add_(w_air, all_(dd_step))))), sa), tcl));
    if (cl) {
      let x = p + d * (dt * hz); let zx = height_of(x); let ux = up_at(x); let k = k_step; let dd = dd_step; let ms = dot(ux, s); let wi = e.y / k; let first = min(0.03 + 0.4 * foot, 0.6) * tall; let nl = select(7u, 8u, foot < 1.2) + select(0u, 6u, ms < 0.16); let far = foot > swap;
      var own = vec2f(0.0); if (far) { for (var i = 0u; i < 4u; i++) { let b = LAY[i]; if (c[b + 2u] > 0.0 && zx > c[b] && zx < c[b + 1u]) { own = vec2f(own.x + c[b + 2u] * (c[b + 1u] - zx), max(own.y, c[b + 1u] - zx)); } } }
      let g = select(vec2f(c[18], c[19]), vec2f(c[16], c[17]), zx < c[1] + 0.05 && c[2] > 0.0); var level = max(ms, 0.05);
      if (any(g != vec2f(0.0))) { let soft_ = sm(0.0, 0.5, foot) * mix(0.80, 0.50, wi) * (1.0 - sm(1.6, 4.5, tx)); level = max(dot(face_of(x, g * soft_), s), 0.06 + 0.25 * max(ms, 0.0)); }
      let icy_t = c[8] * (c[7] - c[6]); let icy = ((foot > 0.09 && icy_t > 4.0) || (cs < 0.80 && icy_t < 6.0)) && zx > c[6] && zx < c[7]; let sheet = !far && foot > 0.09 && c[2] > 0.0 && zx > c[0] && zx < c[1] && c[10] < 0.6;
      if (icy) { own = vec2f(c[8] * (c[7] - zx), c[7] - zx); } else if (sheet) { own = vec2f(c[2] * (c[1] - zx), c[1] - zx); }
      let long = (0.8 + 0.1 * foot) * tall; let slant = own.y / max(ms, 0.02); var ts = 300.0; var tb = 0.0;
      if (ms > -0.13) {
        if (icy && ms > 0.03) { ts = own.x / level + star_soft(x + ux * (own.y + 0.05), foot, nl, long, hz); }
        else if (((far && slant < 3.0 * tx) || (sheet && slant < 12.0 * tx)) && ms > 0.03) { ts = own.x / ms + star_soft(x + s * (own.y / ms + 0.02), foot, nl, long, hz); }
        else { ts = star_depth(x, foot, nl, first, hz, select(4u, 2u, tc > 1.2)); }
        if (sheet || foot > 1.67 * swap) { for (var i = 0u; i < 4u; i++) { let b = LAY[i]; tb += c[b + 2u] * max(min(zx, c[b + 1u]) - c[b], 0.0); } tb /= max(ms, 0.08); }
        else { var w = -1.0; for (var v = 0u; v < way.vols && w < 0.0; v++) { w = vol_whole(v, x); } if (w >= 0.0) { tb = max(w - ts, 0.0); } else { tb = depth_along(x, -s, foot * 2.0, 4u, first * 1.6, hz); } }
      }
      let heap = select(c[10], c[9], zx > c[1]) * (1.0 - 0.5 * sm(1.0, 6.0, foot)) * (1.0 - wi); let m0 = mix(level, max(level, 0.30 + 0.65 * exp(-ts * q2)), heap); let past_ = exp(-qv * dd);
      let w0 = by_(mean_t_bands(add_(w_air, all_(q0 * dd))), gone.x * dd);
      let w1 = by_(mean_t_bands(add_(w_air, all_(qv.y * dd))), gone.y * dd);
      let w2 = by_(mean_t_bands(add_(w_air, all_(q2 * dd))), gone.z * dd);
      gone *= past_;
      let q2i = q2 * mix(1.0, 1.35, wi); let first_ = by_(w0, exp(-q0 * ts));
      var sharp = add_(by_(w1, s1 * exp(-qv.y * ts)), by_(w2, q2 * s2 * exp(-q2 * ts)));
      if (hue) { sharp = add_(sharp, mul_(add_(add_(by_(tint[0], max(1.0 - wi - wr, 0.0)), by_(tint[1], wr)), all_(ice_ph * wi)), first_)); } else { sharp = add_(sharp, by_(first_, mix(drop_ph, ice_ph, wi))); }
      let td = ts * m0 * q2i; let tt = (ts + tb) * m0 * q2i;
      let soft = by_(w2, q2 * CLOUD_FIT_DIFF / (1.0 + 0.15 * heap * ts * q2) * 3.0 / (4.0 * PI) * cloudEddington(td, tt, m0));
      let f_step = by_(mean_t_bands(add_(w_air, all_(dd))), tcl * dd); let msp = max(ms, 0.0);
      let al = mix_(white0, white1, wi); let bd = ts * m0 * q2;
      let loss = Bands(cloudSimilarityLoss4(al.a, bd), cloudSimilarityLoss4(al.b, bd), cloudSimilarityLoss4(al.c.xyxy, bd).xy);
      let bounce = mul_(mul_(f_step, ground_bounce_bands(td, tt, msp, ground_al, mv)), loss);
      let m_sky = max(msp, 0.15);
      let d_sky = ts * m_sky * q2i;
      let t_sky = (ts + tb) * m_sky * q2i;
      let sky_down = sky_down_bands(dj.j, dj.up);
      let sky_up_air = sky_up_air_bands(dj.j, dj.up, sun_gnd, ms_air, ground_al);
      let diff_sky = add_(mul_(sky_down, sky_diffuse_bands(d_sky, t_sky, ground_al, mv)), by_(sky_up_air, cloudSubAirDiffuse(d_sky, t_sky, mv)));
      let direct_part = add_(mul_(sun, add_(mul_(mul_(sharp, al), al), mul_(loss, soft))), mul_(sun_gnd, bounce));
      out.light = add_(out.light, mul_(left_before, add_(direct_part, mul_(mul_(diff_sky, loss), f_step))));
      tc += dd; seen_at += vec2f(t + dt * hz, 1.0) * (tcl * (1.0 - exp(-dd)));
    }
    out.left = mul_(left_before, exp_(by_(w_air, -1.0)));
    t += ray_step(t, dt, 0.0);
  }
  out.cloud = tc; out.ground = select(0.0, t1, hit); out.steps = n; out.place = seen_at.x / max(seen_at.y, 1e-9); return out;
}

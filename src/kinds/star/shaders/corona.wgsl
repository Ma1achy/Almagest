// A magnetic star in the light of its hot gas, as cloud/stars-look-3 has the Sun at 17.1 nm (corona.h `quiet_corona`, look.cpp `euv`): large areas of different brightness, wisps, dark channels where the field changes sign, filaments, holes and
// bright points; over it the loops, drawn as threads (threads.wgsl). In the red hydrogen line the threads are its jets and fibrils. Needs star-noise.wgsl. src/kinds/star/corona.ts gives the rows.
@group(0) @binding(21) var hole_seen: texture_2d<u32>;
struct Corona { mm: f32, seed: u32, t: f32, sort: f32, super_: f32, heat: f32, poles: u32, unit: f32 }      // radius, Mm; hours; 0: nothing, 1: hot gas, 2: cool threads in the line, 3: the electrons' white light; a supergranule; strength of its corona over the Sun's; light of a column of 1
var<private> co: Corona;
const CO_POLES = 17u;
const CO_LINES = 2701u;                                                    // where the field line of a place lands and its length, 16 heights of 40 latitudes of 80 longitudes; then the field on the source surface, 32 of 64
const CO_BELT = 54020u;
fn co_row(i: u32) -> vec4f { return table_texel((view.remnants >> 24u) & 255u, i); }
fn co_here(b: Ball) -> bool { return co_row(0u).w == f32(b.id); }
fn co_sort() -> f32 { return co_row(3u).w; }
fn co_own(v: vec3f) -> vec3f { return vec3f(dot(v, co_row(0u).xyz), dot(v, co_row(1u).xyz), dot(v, co_row(2u).xyz)); }
fn co_load() { let a = co_row(3u); let b = co_row(4u); co.mm = a.x; co.seed = u32(a.y); co.t = a.z; co.sort = a.w; co.super_ = b.x; co.heat = b.y; co.poles = u32(b.z); co.unit = b.w; }
fn co_threads(id: vec2u) -> vec3f { return bitcast<vec4f>(textureLoad(hole_seen, id, 0)).rgb; }
fn co_field(n: vec3f) -> f32 { var up = 0.0; for (var i = 0u; i < co.poles; i++) { let s = co_row(CO_POLES + i); let d = n - s.xyz; let l = dot(d, d); up += s.w * dot(d, n) / (l * sqrt(l)); } return up; }
fn co_large(n: vec3f) -> f32 { var q = vec3f(n.xy, n.z * 1.35); q += sn_noise3(q * 1.6, co.seed + 301u) * 0.16; return sn_noise(q * 2.1, co.seed + 302u) + 0.45 * sn_noise(q * 4.3, co.seed + 303u) + 0.12 * sn_noise(q * 11.0, co.seed + 304u) + 0.9 * n.z * abs(n.z); }
fn co_wisp(q: vec3f, t: vec3f, k: f32, s: u32, pull: f32) -> f32 { var sum = 0.0; var ww = 0.0; for (var i = -3; i <= 3; i++) { let w = 1.0 - 0.06 * f32(i * i); sum += w * sn_noise((q + t * (f32(i) * pull / k)) * k, s); ww += w * w; } return sum / sqrt(ww) * 0.8; }
// light; filament; hole
fn co_quiet(n: vec3f, px: f32, bz: f32) -> vec3f {
  let s = co.seed; let e = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.z) < 0.9), n)); let f = cross(n, e); let h = 0.012; let a = co_large(n); let ax = (co_large(normalize(n + e * h)) - a) / h; let ay = (co_large(normalize(n + f * h)) - a) / h; let near = abs(a) / (sqrt(ax * ax + ay * ay) + 0.8);
  let ragged = 1.0 + 0.45 * sn_noise(n * 9.0, s + 311u) + 0.3 * sn_noise(n * 26.0, s + 312u); let chan = exp(-min(sn_sq(near / (0.030 * max(ragged, 0.35))), 80.0)) * sn_smooth(-0.5, 0.7, sn_noise(n * 3.1, s + 313u)); let along = sn_noise(n * 5.2, s + 314u) + 0.35 * sn_noise(n * 31.0, s + 315u);
  let wf = max(0.0062 * (1.0 + 0.5 * sn_noise(n * 40.0, s + 316u) + 0.35 * sn_noise(n * 90.0, s + 317u)), 0.5 * px); let fil = exp(-min(sn_sq((near + 0.0025 * sn_noise(n * 60.0, s + 318u)) / wf), 80.0)) * sn_smooth(0.05, 0.6, along) * sn_smooth(1.4, 0.7, abs(bz) / 90.0);
  // Wisps: noise pulled out across the channels, torn by a swirl; strong in some places, nearly absent in others.
  let t = normalize(e * ax + f * ay); let q = n + sn_noise3(n * 7.0, s + 321u) * 0.035; let big = 0.62 * sn_noise(n * 2.3 + vec3f(5.0, 0.0, 0.0), s + 322u) + 0.42 * sn_noise(n * 5.1, s + 323u); let m1 = co_wisp(q, t, 15.0, s + 324u, 0.42); var m2 = 0.0; var m3 = 0.0; if (px < 0.012) { m2 = co_wisp(q, t, 42.0, s + 325u, 0.40); } if (px < 0.005) { m3 = co_wisp(q, t, 105.0, s + 326u, 0.38); }
  let rough = sn_smooth(-0.8, 1.2, sn_noise(n * 4.1, s + 327u)); var l = exp(0.60 * big + (0.15 + 0.30 * rough) * m1 + (0.08 + 0.26 * rough) * m2 + (0.04 + 0.20 * rough) * m3 - 0.22);
  // Bright points: small closed loops, clustered on the network.
  let u = n * (co.mm / 60.0); let c0 = vec3i(floor(u)); var bp = 0.0;
  for (var m = 0; m < 27; m++) {
    let at = c0 + vec3i(m / 9, (m / 3) % 3, m % 3) - 1; let tt = co.t / 8.0 + sn_01(sn_hash(at.x, at.y, at.z, s + 331u)); let hh = sn_hash(at.x, at.y, at.z, s + 332u + u32(i32(floor(tt))) * 31u); if (sn_01(hh) > 0.20) { continue; } let h2 = (hh * 0x9e3779b1u) ^ (hh >> 13u);
    var d = u - vec3f(at) - vec3f(sn_01(h2), sn_01(h2 * 0x2c1b3c6du), sn_01(h2 * 0x297a2d39u)); d -= n * dot(d, n); let way = normalize(cross(n, vec3f(sn_01(h2 * 0x8da6b343u), sn_01(h2 * 0xd8163841u), sn_01(h2 * 0xcb1ab31fu)) - 0.5)); let sz = 0.045 + 0.085 * sn_sq(sn_01(h2 * 0x5bd1e995u)); let r2 = (sn_sq(dot(d, way)) + sn_sq(dot(d, cross(n, way)) * 1.9)) / (sz * sz);
    if (r2 < 9.0) { bp += exp(-r2 * max(0.35, 1.0 + 0.5 * sn_noise(u * 14.0, s + 333u))) * sin(3.14159265 * fract(tt)) * (1.2 + 5.0 * sn_sq(sn_01(h2 * 0x1b873593u))); }
  }
  let pole = sn_smooth(0.86, 0.94, abs(n.z) + 0.035 * sn_noise(n * 6.0, s + 341u) + 0.012 * sn_noise(n * 24.0, s + 342u)); let gap = sn_smooth(0.42, 0.98, 0.62 * sn_noise(n * 1.55 + vec3f(0.0, 3.0, 0.0), s + 343u) + 0.17 * sn_noise(n * 7.0, s + 344u) + 0.08 * sn_noise(n * 24.0, s + 345u)) * sn_smooth(50.0, 20.0, abs(bz)); let hole = max(pole, gap);
  l *= 1.0 - 0.50 * chan; l = mix(l, 0.12 + 0.24 * l, hole) + bp * 0.75; return vec3f(l, fil, hole);
}
// Light of the hot gas along a ray; w: 1 on the disc. m: as in sun_in_line. Rows 5 to 9: light of the five families of lines in the bands.
fn co_look(b: Ball, d: vec3f, m: vec3f, sin_t: f32, cos_t: f32, pixel: f32, id: vec2u) -> vec4f {
  co_load(); let away = b.dist / b.radius; let way = co_own(d);
  let off = co_own(cross(b.dir, m) * cos_t - b.dir * (sin_t * sin_t)) * away + way * max(0.0, -away * cos_t);
  let p = length(off); let on = p < 1.0 && cos_t > 0.0;
  let half = sqrt(max(1.0 - p * p, 0.0)); let n = normalize(off - way * half); let px = pixel * max(away * cos_t - half, 0.0);
  // The even quiet corona: thins by e in .052 radii, as a real frame of the Sun falls off past its edge; in rays by where its line stands.
  let thin = 0.052;
  let column = select(sqrt(6.2831853 * p * thin) * exp(-max(p - 1.0, 0.0) / thin), thin / max(half, sqrt(0.6366 * thin)), on);
  if (column == 0.0) { return vec4f(co_threads(id) * co.unit, 0.0); }
  let rays = exp(0.55 * sn_noise(n * 8.0, co.seed + 351u) + 0.40 * sn_noise(n * 23.0, co.seed + 352u) + 0.3 * sn_noise(n * 61.0, co.seed + 353u) - 0.25);
  var gas = array<f32, 5>(0.0, 0.0080, 0.0040, 0.0020, 0.0); for (var i = 0u; i < 5u; i++) { gas[i] *= column * rays * mix(1.0, 0.5, sn_smooth(0.8, 0.95, abs(n.z))); }
  if (on) {
    let bz = co_field(n); let q = co_quiet(n, px, bz); let mu = max(half, 0.12); let lim = 1.0 / (mu + 0.15); let g = 0.55 * q.x; let absorb = 1.0 - 0.72 * q.y * (1.0 - q.z); let keep = mix(1.0, absorb, 0.6); for (var i = 0u; i < 5u; i++) { gas[i] *= keep; }
    let plage = sn_smooth(25.0, 300.0, abs(bz)) * sn_smooth(2400.0, 1200.0, abs(bz)); let moss = sn_smooth(-0.5, 1.1, sn_noise(n * (co.mm / 1.6), co.seed + 79u));
    gas[0] += (0.020 * g + 0.07 * plage) * (0.5 + 0.3 * lim); gas[1] += (0.0062 * g * absorb + 0.010 * plage * moss) * (0.55 + 0.16 * lim); gas[2] += (0.0024 * g + 0.006 * plage * moss) * lim * 0.6; gas[3] += (0.0013 * g + 0.003 * plage * moss) * lim * 0.6;
  }
  var light = vec3f(0.0); for (var i = 0u; i < 5u; i++) { light += co_row(5u + i).rgb * gas[i]; }
  return vec4f((light + co_threads(id)) * co.unit, f32(on));
}

// ---- the electrons' white light (others.h corona_ray): starlight sent on by free electrons, and gas thrown out as a front. white-corona.ts
const CO_RSS = 2.5;
fn co_line(k: i32, j: i32, n: i32) -> vec4f { return co_row(CO_LINES + u32((k * 40 + clamp(j, 0, 39)) * 80 + ((n % 80) + 80) % 80)); }
// Foot of the field line through a place, and its length; 9: it stays open.
fn co_follow(d: vec3f, r: f32) -> vec4f {
  let h = sqrt(clamp((r - 1.002) / (CO_RSS * 0.985 - 1.002), 0.0, 1.0)) * 15.0; let v = (asin(clamp(d.z, -1.0, 1.0)) / 3.14159265 + 0.5) * 40.0 - 0.5; let u = atan2(d.y, d.x) * 12.7323954; let k = min(i32(h), 14); let j = i32(floor(v)); let n = i32(floor(u)); let f = vec3f(h - f32(k), v - floor(v), u - floor(u));
  var o = mix(mix(co_line(k + 1, j, n), co_line(k + 1, j, n + 1), f.z), mix(co_line(k + 1, j + 1, n), co_line(k + 1, j + 1, n + 1), f.z), f.y);
  if (f.x < 1.0) {
    let a = mix(mix(co_line(k, j, n), co_line(k, j, n + 1), f.z), mix(co_line(k, j + 1, n), co_line(k, j + 1, n + 1), f.z), f.y);
    o = mix(a, o, f.x);
  }
  return vec4f(o.xyz / max(length(o.xyz), 1e-4), o.w);
}
fn co_edge_at(j: i32, n: i32) -> f32 { return co_row(CO_BELT + u32(clamp(j, 0, 31) * 64 + ((n % 64) + 64) % 64)).x; }
fn co_edge(d: vec3f) -> f32 { let v = (asin(clamp(d.z, -1.0, 1.0)) / 3.14159265 + 0.5) * 32.0 - 0.5; let u = atan2(d.y, d.x) * 10.1859164; let j = i32(floor(v)); let n = i32(floor(u)); return mix(mix(co_edge_at(j, n), co_edge_at(j, n + 1), u - floor(u)), mix(co_edge_at(j + 1, n), co_edge_at(j + 1, n + 1), u - floor(u)), v - floor(v)); }
// Streamers are folds of one warped sheet seen on edge: a few broad ones, narrow rays inside some of them, and long gaps.
fn co_streamer(n: vec3f) -> f32 {
  let s = co.seed; let q = n + sn_noise3(n * 2.4, s + 605u) * 0.10; let gate = sn_smooth(-0.1, 1.3, sn_noise(q * 3.1, s + 608u)); let gate2 = sn_smooth(0.2, 1.5, sn_noise(q * 5.3, s + 609u));
  return exp(1.15 * sn_noise(q * 2.6, s + 606u) + 0.75 * sn_noise(q * 7.5, s + 607u) * (0.35 + 0.65 * gate) + 0.75 * gate * sn_noise(q * 21.0, s + 610u) + 0.8 * gate2 * sn_noise(q * 48.0, s + 611u) - 1.0);
}
fn co_strands(f: vec3f) -> f32 { let s = co.seed; let gt = sn_smooth(-0.2, 1.4, sn_noise(f * 4.7, s + 601u)); return 0.75 * sn_noise(f * 7.5, s + 603u) + gt * (0.75 * sn_noise(f * 21.0, s + 602u) + 0.45 * sn_noise(f * 60.0, s + 604u)) + 0.25 * sn_noise(f * 34.0, s + 612u); }
// The front is the level 1 of one bubble, a teardrop on its way, dented by the uneven wind ahead; the shock another. u: place on it.
struct CoFront { f: f32, sh: f32, u: vec3f }
fn co_front(e: u32, p: vec3f) -> CoFront {
  let r0 = co_row(e); let r1 = co_row(e + 1u); let r2 = co_row(e + 2u); let s = u32(r2.w); let k = r0.xyz; let a = r1.xyz; let R = 0.5 * (r0.w - 0.9); let x = (dot(p, k) - 0.9) / R - 1.0; let slim = 0.30 + 0.70 * sn_smooth(-1.05, 0.25, x);
  let q = vec3f(x, dot(p, a) / (r1.w * slim), dot(p, cross(k, a)) / (r2.x * slim)); let l = length(q); let u = q / max(l, 1e-4); if (l > 1.6) { return CoFront(l / 1.1, l / r2.z, u); }
  let big = 0.085 * sn_noise(u * 1.25, s + 1u); let d = big + 0.040 * sn_noise(u * 2.9, s + 2u) + 0.013 * sn_noise(u * 7.0 + sn_noise3(u * 3.0, s + 4u) * 0.3, s + 3u); return CoFront(l / (1.0 + d), l / (r2.z * (1.0 + 0.45 * big)), u);
}
fn co_erf(x: f32) -> f32 { let t = 1.0 / (1.0 + 0.3275911 * abs(x)); return sign(x) * (1.0 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * exp(-min(x * x, 80.0))); }
// Mean over a step of a layer far thinner than it.
fn co_slab(f0: f32, f1: f32, c: f32, w: f32) -> f32 { let a = (f0 - c) / w; let b = (f1 - c) / w; if (abs(b - a) < 0.02) { return exp(-min(sn_sq(0.5 * (a + b)), 80.0)); } if ((a > 4.0 && b > 4.0) || (a < -4.0 && b < -4.0)) { return 0.0; } return 0.8862269 * (co_erf(b) - co_erf(a)) / (b - a); }
fn co_front_mean(e: u32, A: CoFront, B: CoFront, r: f32) -> f32 {
  let s = u32(co_row(e + 2u).w); let u = normalize(A.u + B.u + vec3f(1e-6)); let fm = 0.5 * (A.f + B.f); let sm = 0.5 * (A.sh + B.sh); if (sm > 1.03 || fm < 0.60 || r < 1.05) { return 0.0; }
  let ahead = sn_smooth(-1.0, 0.55, u.x + 0.25 * sn_noise(u * 1.1, s + 5u)); let w = u + sn_noise3(u * 2.2, s + 6u) * 0.10; let lum = exp(0.75 * sn_noise(w * 1.7, s + 7u) + 0.55 * sn_noise(w * 4.3, s + 8u) + 0.30 * sn_noise(w * 11.0, s + 9u) - 0.5);
  let g1 = -0.050 - 0.040 * sn_noise(w * 2.3, s + 10u); let g2 = -0.13 - 0.06 * sn_noise(w * 1.9, s + 11u);
  var o = lum * co_slab(A.f, B.f, 1.0, 0.016) + 0.60 * exp(0.9 * sn_noise(w * 3.1, s + 12u) - 0.4) * co_slab(A.f, B.f, 1.0 + g1, 0.012) + 0.30 * exp(0.9 * sn_noise(w * 2.6, s + 13u) - 0.4) * co_slab(A.f, B.f, 1.0 + g2, 0.022) + 0.16 * lum * co_slab(A.f, B.f, 0.95, 0.075);
  o += 0.10 * sn_smooth(1.012, 0.985, sm) * sn_smooth(0.97, 1.02, fm) * (1.0 + 1.4 * sn_smooth(0.86, 1.0, sm)); return o * ahead * co_row(e + 2u).y / (r * r);
}
// xyz: light, over that of the star's disc for each band; w: how much of what lies behind is hidden by the covering disc of a telescope, or -1: nothing to do with this pixel.
fn co_white(b: Ball, d: vec3f, m: vec3f, sin_t: f32, cos_t: f32, id: vec2u) -> vec4f {
  co_load(); let mask = co_row(10u); let away = b.dist / b.radius; let way = co_own(d); let off = co_own(cross(b.dir, m) * cos_t - b.dir * (sin_t * sin_t)) * away; let p = length(off); let on = p < 1.0 && cos_t > 0.0;
  if (on && mask.y <= 0.0) { return vec4f(0.0, 0.0, 0.0, -1.0); }
  var shown = 1.0;
  if (mask.y > 0.0 && cos_t > 0.0) {
    shown = sn_smooth(mask.x, mask.y, p);
    if (shown <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  }
  // source: t = h cot(angle), |dt| = h d(angle) / sin²(angle). Infinity is angle zero.
  let steps = 110u;
  let start = -away * cos_t;
  let h = max(max(p, start), 1.0);
  let end = select(0.0, atan2(h, -sqrt(max(1.0 - p * p, 0.0))), on);
  let step = max(atan2(h, start) - end, 0.0) / f32(steps);
  let fronts = u32(mask.z); var sum = 0.0; var old = array<CoFront, 2>(); var last = 0.0;
  for (var i = 0u; i < steps; i++) {
    let angle = end + (f32(steps - i) - 0.5) * step;
    let sine = sin(angle);
    let t = h * cos(angle) / sine;
    let ds = h * step / (sine * sine);
    let p0 = off + way * t; var at = p0; let r = max(length(p0), 1.001);
    // source: Thomson scattering, others.h corona_ray. 6.652e-25 cm², 1e8 cm/Mm. 1 - cos(a) = sin²(a)/(1 + cos(a)).
    let cs = dot(p0, way) / r;
    let area = 1.0 / (r * r);
    let bm = sqrt(1.0 - area);
    let cone = area / (1.0 + bm);
    let sent = 6.652e-17 * 0.5 * cone * (cone + bm * 0.75 * (1.0 + cs * cs)) * ds * co.mm;
    var left = 1.0; var thrown = 0.0;
    for (var j = 0u; j < fronts; j++) {
      let A = co_front(11u + 3u * j, p0); if (i > 0u) { thrown += co_front_mean(11u + 3u * j, old[j], A, r) * (t - last) / ds; } old[j] = A; left *= mix(0.13, 1.0, sn_smooth(0.93, 1.03, A.f));
      // Streamers beside it are pushed aside.
      if (A.f > 0.9 && A.f < 2.2) { let k = co_row(11u + 3u * j).xyz; at -= (p0 - k * dot(p0, k)) * (0.24 * exp(-max(A.f - 1.0, 0.0) / 0.28) * sn_smooth(1.2, 2.5, r)); }
    }
    last = t; let rn = max(length(at), 1.001); let n = at / rn; let line = co_follow(n, min(rn, CO_RSS * 0.985));
    let belt = exp(-min(sn_sq(co_edge(n) / (0.10 + 0.26 * sn_smooth(2.6, 1.2, rn))), 80.0)); let fine = co_strands(line.xyz); var w = 0.20 * exp(0.8 * fine - 0.1) + (0.45 + 1.3 * sn_smooth(0.4, 1.6, line.w)) * sn_smooth(4.4, 1.5, line.w) * exp(0.8 * fine);
    // source: sn_noise sums at most 0.5 per axis (gradient components ≤ 1, quintic interpolation), times 5.2.
    // co_streamer is at most exp(3.45 * 7.8 - 1); 2.3 times that at 1e-20 is below 2^-25, half an f32 ulp even at the top of a binade.
    if (rn > 1.2 && belt > 1e-20 * w) { w += 2.3 * belt * co_streamer(n) * sn_smooth(1.2, 2.5, rn); }
    // source: Baumbach–Allen electron density, cm⁻³, as used in others.h corona_ray.
    sum += ((2.99e8 * pow(r, -16.0) + 1.55e8 * pow(r, -6.0) + 0.036e8 * pow(r, -1.5)) * w * left + thrown) * sent;
  }
  return vec4f(co_row(5u).rgb * ((sum + co_threads(id).x) * shown), 1.0 - shown);
}

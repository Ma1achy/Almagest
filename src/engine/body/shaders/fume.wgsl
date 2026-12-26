// Fire and smoke of made things (src/engine/surface/fume.ts): jets, puffs that were worked got as a net, the glow round a body that falls into air, the thin exhaust of a torch. The laws of
// the old maker (cloud/spacecraft, fire.rs), line by line, in single precision; suns, sky and warmth in the bands come from the engine. Only in the shaders of scenes that have some: with none
// neither this text nor its data is there. It lies along a ray by the nearest point where there is any of it, as the maker had it. Lengths in m, on the scene's own axes. Goes with mist.wgsl.
const FUME_ROWS = 16u;      // words of one in the list
const FUME_LIST = 16u;      // where the list begins
const FUME_HITS = 6u;
const FUME_KELVIN = 512u;   // ln of a black body's radiance in the bands, 256 steps
struct FumeHit { light: vec3f, near: f32, left: vec3f }
var<private> fume_hits: u32;
var<private> fume_list: array<FumeHit, FUME_HITS>;
// A word of its part of the air's open list, which begins behind the cloud's (engine/body/air-buffer.ts).
fn fume_w(i: u32) -> u32 { return air.store[u32(air.mist.w) + i]; }
fn fume_f(i: u32) -> f32 { return bitcast<f32>(fume_w(i)); }
fn fume_v(i: u32) -> vec3f { return vec3f(fume_f(i), fume_f(i + 1u), fume_f(i + 2u)); }
fn fume_count() -> u32 { return fume_w(0); }
struct FumeAt { at: vec3f, sort: u32, x: vec3f, data: u32, y: vec3f, reach: f32, z: vec3f, there: f32 }
fn fume_at(i: u32) -> FumeAt { let o = FUME_LIST + FUME_ROWS * i; return FumeAt(fume_v(o), fume_w(o + 3u), fume_v(o + 4u), fume_w(o + 7u), fume_v(o + 8u), fume_f(o + 11u), fume_v(o + 12u), fume_f(o + 15u)); }
fn fume_um() -> vec3f { return fume_v(4u); }
fn fume_scale() -> vec3f { return fume_v(8u); }     // of the maker's light: sunlight was 133 in each colour
fn fume_seen() -> bool { return fume_um().y < 0.8; }
fn fume_warm() -> bool { return fume_um().y > 3.0; }
fn fume_body(kelvin: f32) -> vec3f {
  let x = clamp(log(max(kelvin, 2.0) / 2.0) / log(1.5e8) * 255.0, 0.0, 254.999);
  let i = FUME_KELVIN + 4u * u32(x);
  return exp(mix(fume_v(i), fume_v(i + 4u), fract(x)));
}
fn fume_step(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn fume_grad(i: u32, j: u32, k: u32, s: u32) -> u32 {
  var h = (i * 0x8da6b343u) ^ (j * 0xd8163841u) ^ (k * 0xcb1ab31fu) ^ (s * 0x9e3779b1u);
  h ^= h >> 15u; h = (h * 0x85ebca6bu); h ^= h >> 13u; h = (h * 0xc2b2ae35u); return h ^ (h >> 16u);
}
fn fume_corner(c: vec3u, d: vec3f, s: u32) -> f32 {
  let h = fume_grad(c.x, c.y, c.z, s);
  let u = select(d.y, d.x, (h & 8u) == 0u);
  var w = select(select(d.z, d.x, (h & 2u) == 0u), d.y, (h & 4u) == 0u);
  if ((h & 12u) == 0u) { w = d.z; }
  return select(-u, u, (h & 1u) == 0u) + select(-w, w, (h & 16u) == 0u);
}
fn fume_noise_in(c: vec3u, t: vec3f, s: u32) -> f32 {
  let q = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  let a = mix(fume_corner(c, t, s), fume_corner(vec3u(c.x + 1u, c.y, c.z), t - vec3f(1.0, 0.0, 0.0), s), q.x);
  let b = mix(fume_corner(vec3u(c.x, c.y + 1u, c.z), t - vec3f(0.0, 1.0, 0.0), s), fume_corner(vec3u(c.x + 1u, c.y + 1u, c.z), t - vec3f(1.0, 1.0, 0.0), s), q.x);
  let e = mix(fume_corner(vec3u(c.x, c.y, c.z + 1u), t - vec3f(0.0, 0.0, 1.0), s), fume_corner(vec3u(c.x + 1u, c.y, c.z + 1u), t - vec3f(1.0, 0.0, 1.0), s), q.x);
  let f = mix(fume_corner(vec3u(c.x, c.y + 1u, c.z + 1u), t - vec3f(0.0, 1.0, 1.0), s), fume_corner(vec3u(c.x + 1u, c.y + 1u, c.z + 1u), t - vec3f(1.0, 1.0, 1.0), s), q.x);
  return mix(mix(a, b, q.y), mix(e, f, q.y), q.z);
}
fn fume_whole(x: f32) -> u32 { return bitcast<u32>(i32(floor(x))); }
fn fume_noise(p: vec3f, s: u32) -> f32 { return fume_noise_in(vec3u(fume_whole(p.x), fume_whole(p.y), fume_whole(p.z)), p - floor(p), s); }
fn fume_fbm(p: vec3f, oct: u32, gain: f32, foot: f32, s: u32) -> f32 {
  var a = 1.0; var f = 1.0; var r = 0.0;
  for (var o = 0u; o < oct; o++) {
    let k = 1.0 - fume_step(0.25, 0.6, foot * f);
    if (k <= 0.0) { break; }
    r += a * k * fume_noise(p * f + f32(o) * 17.13, s + o);
    a *= gain; f *= 2.03;
  }
  return r;
}
fn fume_sq(x: f32) -> f32 { return x * x; }

// ---- a jet, or several that run together (Jet). Its numbers behind the sort: p 0, dir 3, x 6, y 9, re 12, all 13, t0 14, rho 15, grit 16, mach 17, over 18, pa 19, speed 20, time 21, long 22, theta 23, film 24, on 25, wide 26, seed 27, burn 28, mouths 29, then their places.
struct FumeGas { take: vec3f, any: bool, toss: vec3f, kelvin: f32, own: vec3f }
fn fume_edge(j: u32, s: f32) -> f32 {
  let r = fume_f(j + 13u); let over = fume_f(j + 18u); let theta = fume_f(j + 23u);
  let big = r * clamp(0.62 * sqrt(over), 1.0, 60.0);
  let a = max(tan(theta), 0.0);
  let open = select(r * theta * (1.0 - exp(-s / r)), max(big - r, 0.0) * (1.0 - exp(-s * a / max(big - r, 1e-6))), a > 1e-3);
  return r + open + s * select(0.03, 0.075, fume_f(j + 19u) > 500.0);
}
fn fume_gas(j: u32, s: f32, u: f32, w: f32, foot: f32) -> FumeGas {
  var o = FumeGas(vec3f(0.0), false, vec3f(0.0), 0.0, vec3f(0.0));
  let long = fume_f(j + 22u);
  if (s < 0.0 || s > long) { return o; }
  let rr = sqrt(u * u + w * w); let env = fume_edge(j, s);
  if (rr > env * 1.35) { return o; }
  let re = fume_f(j + 12u); let all = fume_f(j + 13u); let pa = fume_f(j + 19u); let over = fume_f(j + 18u); let mach = fume_f(j + 17u); let burn = fume_w(j + 28u); let mouths = fume_w(j + 29u); let on = fume_f(j + 25u);
  let f = s / long; let vac = pa < 500.0;
  let cell = select(2.44 * re * sqrt(max(mach * mach - 1.0, 0.2)), 0.0, vac);
  // Turbulence rides with the gas and grows with the jet.
  let sc = max(env, re * 0.8); let adv = fume_f(j + 21u) * fume_f(j + 20u) * 0.45;
  let q = vec3f(u / sc * 1.5, w / sc * 1.5, (s - adv) / (max(all, re) * 3.6));
  let rough = fume_fbm(q, 6u, 0.62, foot / sc * 1.5, fume_w(j + 27u));
  let calm = fume_step(0.0, 7.0 * all, s); let wob = rough * mix(0.03, 0.42, calm);
  // Near the mouths every bell has its own core; farther on they are one.
  let own = 1.0 - fume_step(2.2 * all, 7.0 * all, s);
  var near = 9.0;
  if (own > 0.0 && mouths > 1u) { let rj = re + max(env - all, -0.1 * re) + s * 0.06; for (var i = 0u; i < mouths; i++) { near = min(near, length(vec2f(u - fume_f(j + 30u + 2u * i), w - fume_f(j + 31u + 2u * i))) / rj); } }
  let far = rr / env; let many = mouths > 1u;
  let x = select(far, select(far, near * own + far * (1.0 - own), near < 9.0), many) + wob;
  let body = 1.0 - fume_step(select(mix(0.72, 0.42, calm), 0.0, vac), 1.16, x);
  if (body <= 0.0) { return o; }
  let thin0 = f32(mouths) * re * re / (env * env); let thin = select(pow(thin0, 0.55), thin0, vac); let rho = fume_f(j + 15u); let grit = fume_f(j + 16u); let t0 = fume_f(j + 14u);
  let conc = rho * select(clamp(over, 0.6, 4.0) * min(thin, 1.0), thin * pow(max(1.0 - far * far, 0.0), 3.0) * 2.2, vac);
  // Burning goes on where air mixes in: the rim first, all of it farther down.
  let airy = fume_step(4e3, 6e4, pa); let rim = fume_step(0.45, 0.95, x) * calm; let mixd = clamp(rim + fume_step(0.05, 0.35, f), 0.0, 1.0);
  let more = array<f32, 8>(150.0, 500.0, 650.0, 480.0, 480.0, 480.0, 480.0, 480.0);
  let cool = mix(1.0, 0.42, fume_step(0.38, 1.05, f + 0.22 * rough));
  var t = (t0 + more[burn] * airy * mixd) * cool * (1.0 + 0.10 * rough * calm);
  if (vac) { t = t0 * max(pow(thin, 0.22), 0.05); }
  var dim = body * (1.0 - fume_step(0.55, 1.0, f + 0.25 * rough)); let k0 = select(far, near, many);
  // Standing shocks: gas squeezed and heated at each cell, fading as the rim eats inward.
  if (cell > 0.0) {
    let i = s / cell; let fade = exp(-i / 3.6); let ph = fract(i); let disc = exp(-fume_sq((ph - 0.93) / 0.10)) + exp(-fume_sq((ph + 0.07) / 0.10));
    let cone = 1.0 - fume_step(0.10, 0.75, k0 - 0.32 * (0.5 - abs(ph - 0.5))); let hit = disc * cone * fade * fume_step(0.02, 0.4, i);
    t += 900.0 * hit; dim *= 1.0 + 1.6 * hit;
    if (burn != 0u) { o.own += fume_v(12u) * (hit * rho * 60.0); }
  }
  let soot = conc * grit * dim * on * select(1.0, 1.0 - 0.5 * fume_step(0.55, 1.0, f), mixd > 0.0 && burn != 0u);
  if (burn == 0u) { let e = 3.0 * soot / (4.0 * 3900.0 * 1.6e-6) * 1.6; o.take = vec3f(e * 0.25); o.toss = vec3f(e * 0.75); } else { o.take = 4.9 * soot / 1800.0 / (fume_um() * 1e-6); }
  // A film of cool fuel along the wall leaves the bell dark and sooty and burns only when it meets air (kerosene engines cooled that way).
  if (fume_f(j + 24u) > 0.0) { let g = fume_step(0.70, 0.92, k0) * (1.0 - fume_step(1.6 * re, 4.5 * re, s + rough * 2.0 * re)); t = mix(t, 1150.0, g); o.take *= 1.0 + 2.0 * g; }
  // Light that is not heat: carbon and water bands of burning gas, weak, blue to violet.
  let gasl = conc * dim * on;
  if (fume_seen()) {
    var hue = vec3f(1.0, 0.75, 0.75); var much = 60.0;
    if (burn == 0u || burn > 6u) { hue = vec3f(0.0); } else if (burn == 1u) { hue = vec3f(0.55, 0.50, 1.0); much = 26.0; } else if (burn == 2u) { hue = vec3f(0.75, 0.55, 1.25); much = 110.0; } else if (burn == 5u) { hue = vec3f(1.0, 0.72, 0.55); much = 30.0; } else if (burn == 6u) { hue = vec3f(0.55, 0.50, 1.0); much = 3.0; }
    o.own += hue * fume_scale() * (gasl * much * (0.35 + airy * mixd + 0.4 * (1.0 - calm)));
  } else if (fume_warm()) { o.take += vec3f(gasl * 6.0); }
  if (vac) { o.toss += vec3f(conc * dim * select(1.6, 0.9, burn == 5u)); }
  o.any = true; o.kelvin = t;
  return o;
}
struct FumeSuns { count: u32, ways: array<vec3f, 4>, beams: array<vec3f, 4>, sky: vec3f }
fn fume_jet(j: u32, o: vec3f, d: vec3f, end: f32, angle: f32, dice: f32, suns: FumeSuns) -> FumeHit {
  let none = FumeHit(vec3f(0.0), -1.0, vec3f(1.0));
  let dir = fume_v(j + 3u); let q = o - fume_v(j); let long = fume_f(j + 22u); let qs = dot(q, dir); let ds = dot(d, dir); let qp = q - dir * qs; let dp = d - dir * ds; let r = fume_f(j + 26u);
  let a = dot(dp, dp); let bb = dot(qp, dp); let disc = bb * bb - a * (dot(qp, qp) - r * r);
  if (disc <= 0.0 && a > 1e-9) { return none; }
  var t0 = 0.0; var t1 = end;
  if (a > 1e-9) { t0 = max(t0, (-bb - sqrt(disc)) / a); t1 = min(t1, (-bb + sqrt(disc)) / a); }
  if (abs(ds) > 1e-7) { let x = -qs / ds; let y = (long - qs) / ds; t0 = max(t0, min(x, y)); t1 = min(t1, max(x, y)); } else if (qs < 0.0 || qs > long) { return none; }
  if (t1 <= t0) { return none; }
  // Walk coarsely to find where gas begins.
  let dt = (t1 - t0) / 48.0; var a0 = -1.0; var a1 = t0;
  for (var i = 0u; i <= 48u; i++) { let t = t0 + dt * f32(i); let p = q + d * t; let s = dot(p, dir); if (length(p - dir * s) < fume_edge(j, max(s, 0.0)) * 1.3) { if (a0 < 0.0) { a0 = max(t - dt, t0); } a1 = min(t + dt, t1); } }
  if (a0 < 0.0) { return none; }
  let h = (a1 - a0) / 44.0; var got = none; let X = fume_v(j + 6u); let Y = fume_v(j + 9u);
  for (var i = 0u; i < 44u; i++) {
    let t = a0 + h * (f32(i) + dice); let p = q + d * t; let s = dot(p, dir); let g = fume_gas(j, s, dot(p, X), dot(p, Y), angle * t);
    if (!g.any) { continue; }
    let e = g.take + g.toss;
    if (max(e.x, max(e.y, e.z)) <= 0.0 && max(g.own.x, max(g.own.y, g.own.z)) <= 0.0) { continue; }
    if (got.near < 0.0) { got.near = t; }
    var src = fume_body(g.kelvin) * g.take + g.own;
    if (g.toss.y > 0.0) { for (var k = 0u; k < suns.count; k++) { let gg = 0.55; src += g.toss * suns.beams[k] * ((1.0 - gg * gg) / (12.5663706 * pow(1.0 + gg * gg - 2.0 * gg * dot(d, suns.ways[k]), 1.5))); } }
    let x = e * h; let w = select(vec3f(1.0), (1.0 - exp(-x)) / max(x, vec3f(1e-9)), x > vec3f(1e-4));
    got.light += got.left * src * w * h; got.left *= exp(-x);
    if (max(got.left.x, max(got.left.y, got.left.z)) < 3e-3) { break; }
  }
  return got;
}

// ---- smoke, steam and dust as a net (Smoke): low corner 0, how many 3, cell 6, g 7, finest billow 8, drift 9, most 12, seed 13, then two words a place.
struct FumeNet { lo: vec3f, cell: f32, n: vec3u, at: u32, drift: vec3f, fine: f32, most: f32, g: f32, seed: u32 }
fn fume_net(j: u32) -> FumeNet { return FumeNet(fume_v(j), fume_f(j + 6u), vec3u(fume_w(j + 3u), fume_w(j + 4u), fume_w(j + 5u)), j + 14u, fume_v(j + 9u), fume_f(j + 8u), fume_f(j + 12u), fume_f(j + 7u), fume_w(j + 13u)); }
struct FumePlace { dens: f32, pale: f32, sun: f32, sky: f32, glow: vec3f }
fn fume_dens(w: u32, most: f32) -> f32 { let x = f32(w & 0xffffu) / 65535.0; return x * x * most; }
fn fume_glow(b: vec3u) -> vec3f { return select(exp2((vec3f(b) - 1.0) * 0.125 - 14.0), vec3f(0.0), b == vec3u(0u)); }
fn fume_corner_at(N: FumeNet, i: u32) -> FumePlace {
  let a = fume_w(N.at + 2u * i); let b = fume_w(N.at + 2u * i + 1u); let s = f32(a >> 24u) / 255.0; let k = f32(b & 255u) / 255.0;
  return FumePlace(fume_dens(a, N.most), f32((a >> 16u) & 255u) / 255.0, 42.0 * s * s, 42.0 * k * k, fume_glow(vec3u((b >> 8u) & 255u, (b >> 16u) & 255u, b >> 24u)));
}
struct FumeEight { i: u32, w: vec3f }
fn fume_eight(N: FumeNet, p: vec3f) -> FumeEight { let q = (p - N.lo) / N.cell; let c = min(vec3u(max(q, vec3f(0.0))), N.n - 2u); return FumeEight((c.z * N.n.y + c.y) * N.n.x + c.x, clamp(q - vec3f(c), vec3f(0.0), vec3f(1.0))); }
fn fume_coarse(N: FumeNet, p: vec3f) -> f32 {
  let e = fume_eight(N, p); let x = N.n.x; let xy = N.n.x * N.n.y; var v: array<f32, 8>;
  for (var k = 0u; k < 8u; k++) { v[k] = fume_dens(fume_w(N.at + 2u * (e.i + (k & 1u) + x * ((k >> 1u) & 1u) + xy * (k >> 2u))), N.most); }
  return mix(mix(mix(v[0], v[1], e.w.x), mix(v[2], v[3], e.w.x), e.w.y), mix(mix(v[4], v[5], e.w.x), mix(v[6], v[7], e.w.x), e.w.y), e.w.z);
}
fn fume_read(N: FumeNet, p: vec3f) -> FumePlace {
  let e = fume_eight(N, p); let x = N.n.x; let xy = N.n.x * N.n.y; var o = FumePlace(0.0, 0.0, 0.0, 0.0, vec3f(0.0));
  for (var k = 0u; k < 8u; k++) {
    let c = vec3f(f32(k & 1u), f32((k >> 1u) & 1u), f32(k >> 2u)); let m = mix(1.0 - e.w, e.w, c); let w = m.x * m.y * m.z; let q = fume_corner_at(N, e.i + (k & 1u) + x * ((k >> 1u) & 1u) + xy * (k >> 2u));
    o.dens += w * q.dens; o.pale += w * q.pale; o.sun += w * q.sun; o.sky += w * q.sky; o.glow += w * q.glow;
  }
  return o;
}
// Billows: the net is too coarse for them. x: how thick it is with them; y: the creases between them, which get less light than their backs.
fn fume_billow(N: FumeNet, p: vec3f, d: f32, foot: f32) -> vec2f {
  let q = (p - N.drift) / N.fine; var a = 0.0; var b = 0.0; var k = 1.0; var am = 0.55; var bm = 0.55;
  for (var o = 0u; o < 6u; o++) {
    let e = 1.0 - fume_step(0.3, 0.8, foot / N.fine * k);
    if (e <= 0.0) { break; }
    let n = e * (3.4 * abs(fume_noise(q * k + f32(o) * 9.1, N.seed + o)) - 0.75); a += am * n; if (o < 5u) { b += bm * n; }
    k *= 2.1; am *= 0.58; bm *= 0.62;
  }
  let peak = 1.0 - exp(-d * N.fine * 1.6); let x = peak * 1.7 - 0.80 + 0.85 * a * (1.0 - 0.45 * peak);
  return vec2f(d * fume_step(0.0, 0.30, x) * 1.5, mix(0.42, 1.22, fume_step(-0.75, 0.75, b)));
}
fn fume_box(N: FumeNet, o: vec3f, d: vec3f) -> vec2f {
  let hi = N.lo + vec3f(N.n - 1u) * (N.cell * 0.9999); let i = 1.0 / select(d, vec3f(1e-9), abs(d) < vec3f(1e-9)); let a = (N.lo - o) * i; let b = (hi - o) * i; let n = min(a, b); let f = max(a, b);
  return vec2f(max(max(n.x, n.y), max(n.z, 0.0)), min(f.x, min(f.y, f.z)));
}
// What the smoke of one net lets through of light that comes to a point from `d` (Smoke::shade).
fn fume_dimmed(j: u32, o: vec3f, d: vec3f) -> f32 {
  let N = fume_net(j); let span = fume_box(N, o, d);
  if (span.x >= span.y) { return 1.0; }
  let h = (span.y - span.x) / 14.0; var depth = 0.0;
  for (var i = 0u; i < 14u; i++) { depth += fume_coarse(N, o + d * (span.x + h * (f32(i) + 0.5))) * 0.62 * h; }
  return exp(-0.8 * depth);
}
fn fume_phase(g: f32, c: f32) -> f32 { return (1.0 - g * g) / (12.5663706 * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }
// A thick white cloud hands light on by 1 / (1 + k tau), the two-stream answer, and loses it by what it swallows.
fn fume_many(t: f32, lost: f32) -> f32 { return exp(-t * lost) / (1.0 + 0.28 * t); }
fn fume_smoke(j: u32, o: vec3f, d: vec3f, end: f32, angle: f32, dice: f32, suns: FumeSuns) -> FumeHit {
  var got = FumeHit(vec3f(0.0), -1.0, vec3f(1.0));
  let N = fume_net(j); var span = fume_box(N, o, d); span.y = min(span.y, end);
  if (span.x >= span.y) { return got; }
  let h = max((span.y - span.x) / 110.0, N.cell * 0.35); var t = span.x + h * dice; var left = 1.0; let seen = !fume_warm();
  for (var i = 0u; i < 400u && t < span.y; i++) {
    let p = o + d * t; let coarse = fume_coarse(N, p);
    if (coarse <= 1e-6) { t += h * 1.5; continue; }
    let b = fume_billow(N, p, coarse, angle * t);
    if (b.x > 1e-7) {
      if (got.near < 0.0) { got.near = t; }
      let q = fume_read(N, p); let al = min(q.pale, 0.998); var light = vec3f(0.0);
      if (seen) {
        let lost = sqrt(3.0 * (1.0 - al) * 0.4);
        // Its depth toward the sun was worked got for the strongest one.
        for (var k = 0u; k < min(suns.count, 1u); k++) { let c = dot(d, suns.ways[k]); light += suns.beams[k] * (al * fume_phase(N.g, c) * exp(-q.sun) + al * 0.215 * fume_many(q.sun, lost) * (0.75 + 3.14159265 * fume_phase(0.1, c))); }
        light += suns.sky * (al * 0.95 * fume_many(q.sky, lost) + 0.03) + q.glow * fume_scale() * (al / 12.5663706 * 2.2);
        light *= b.y;
      } else { light = fume_body(300.0) * (1.0 - al * 0.2); }
      let w = 1.0 - exp(-b.x * h); got.light += light * (left * w); left *= 1.0 - w;
      if (left < 4e-3) { left = 0.0; break; }
    }
    t += h;
  }
  got.left = vec3f(left);
  return got;
}

// ---- what stands between a blunt body and the air it falls through (Entry): p 0, the way it flies 3, x 6, y 9, r 12, speed 13, air 14, time 15, long 16, heat of the wall 17.
fn fume_entry(j: u32, o: vec3f, d: vec3f, end: f32, angle: f32, dice: f32) -> FumeHit {
  var got = FumeHit(vec3f(0.0), -1.0, vec3f(1.0));
  let at = fume_v(j); let dir = fume_v(j + 3u); let x = fume_v(j + 6u); let y = fume_v(j + 9u); let r = fume_f(j + 12u); let speed = fume_f(j + 13u); let rho = fume_f(j + 14u); let long = fume_f(j + 16u); let wall = fume_f(j + 17u); let q0 = o - (at - dir * (long * 0.45)); let R = long * 0.62;
  let b = dot(q0, d); let e2 = b * b - dot(q0, q0) + R * R;
  if (e2 <= 0.0) { return got; }
  let a = max(-b - sqrt(e2), 0.0); let e = min(-b + sqrt(e2), end);
  if (a >= e) { return got; }
  let h = (e - a) / 130.0; let stand = r * 0.10; let adv = fume_f(j + 15u) * speed * 0.02; let k = rho * 1.2e3 * pow(speed / 7600.0, 5.0);
  for (var i = 0u; i < 130u; i++) {
    let t = a + h * (f32(i) + dice); let q = o + d * t - at; let s = dot(q, dir); let u = dot(q, x); let w = dot(q, y); let rr = sqrt(u * u + w * w); let back = stand * 1.6 - s;
    if (back < 0.0) { continue; }
    let shock = r * 1.12 * min(sqrt(back / (r * 0.55)), 1.0 + 0.16 * pow(max(back / r, 0.0), 0.62));
    if (rr > shock * 1.15) { continue; }
    let nn = fume_fbm(vec3f(u / r * 2.2, w / r * 2.2, (s + adv) / r * 0.35), 6u, 0.62, angle * t / r * 2.2, 211u); let bow = s + rr * rr / (3.8 * r);
    let lay = max(0.75 + 0.9 * nn, 0.1) * exp(-fume_sq((rr - shock * 0.96) / (0.10 * r + 0.05 * back))) * exp(-back / (1.3 * r)) + 7.0 * exp(-abs(bow / (0.055 * r))) * fume_step(-0.32 * r, 0.02 * r, s) * (1.0 - fume_step(shock * 0.85, shock * 1.1, rr));
    let wake = fume_step(0.0, 0.4 * r, -s) * exp(-fume_sq(fume_sq((rr + 0.35 * r * nn) / (r * (0.62 + 0.03 * back / r))))) * exp(-back / (long * 0.30)) * pow(max(0.35 + 2.1 * nn, 0.0), 1.3) * 1.6;
    let take = vec3f(0.9, 1.0, 1.18) * (0.22 * k * wake / r); let kelvin = wall * 0.93 * exp(-back / (long * 0.8)); var own = vec3f(0.0);
    if (fume_seen()) { own = (vec3f(1.0, 0.42, 0.30) * lay + vec3f(1.0, 0.36, 0.20) * wake * 0.25) * (k * 90.0 / r) * fume_scale(); }
    if (got.near < 0.0 && (lay > 1e-3 || wake > 1e-3)) { got.near = t; }
    got.light += got.left * (fume_body(kelvin) * take + own) * h; got.left *= exp(-take * h);
  }
  return got;
}

// ---- the thin exhaust of a torch (Torch): p 0, dir 3, r 6, long 7, strength 8. It stands before nothing.
fn fume_torch(j: u32, o: vec3f, d: vec3f, end: f32, dice: f32) -> FumeHit {
  var got = FumeHit(vec3f(0.0), -1.0, vec3f(1.0));
  let q = o - fume_v(j); let ax = fume_v(j + 3u); let r = fume_f(j + 6u); let long = fume_f(j + 7u); let dd = dot(d, ax); let n0 = length(d - ax * dd);
  if (n0 < 1e-6) { return got; }
  let mid = (dot(q, ax) * dd - dot(q, d)) / (n0 * n0); let m = q + d * mid; let ms = dot(m, ax);
  if (length(m - ax * ms) / (r * (1.0 + 0.10 * max(ms, 0.0) / r)) > 4.0) { return got; }
  let a = max(mid - r * 8.0 / n0, 0.0); let e = min(mid + r * 8.0 / n0, end);
  if (a >= e) { return got; }
  let h = (e - a) / 40.0; var sum = 0.0; var hit = false;
  for (var i = 0u; i < 40u; i++) {
    let p = q + d * (a + h * (f32(i) + dice)); let s = dot(p, ax);
    if (s < -r || s > long) { continue; }
    let R = r * (1.0 + 0.10 * max(s, 0.0) / r); let x = length(p - ax * s) / R;
    let k = exp(-x * x * 2.6) * fume_sq(r / R) * exp(-max(s, 0.0) / (long * 0.28)) * fume_step(-r, r * 0.5, s); hit = hit || k > 1e-5; sum += k * h;
  }
  if (!hit) { return got; }
  got.near = a; got.light = fume_v(480u) * sum * fume_f(j + 8u);
  return got;
}

// The share of a sun's light that smoke leaves at a point: m from the eye, on its axes.
fn fume_shade(p: vec3f, d: vec3f) -> f32 {
  var left = 1.0;
  for (var i = 0u; i < fume_count(); i++) {
    let F = fume_at(i);
    if (F.sort != 5u) { continue; }
    let to = fume_v(400u + 4u * i) - p; let along = dot(to, d);
    if (along < -F.reach || dot(to, to) - along * along > F.reach * F.reach) { continue; }
    let off = p - F.at;
    left *= mix(1.0, fume_dimmed(F.data, vec3f(dot(off, F.x), dot(off, F.y), dot(off, F.z)), vec3f(dot(d, F.x), dot(d, F.y), dot(d, F.z))), F.there);
  }
  return left;
}
fn fume_dice(d: vec3f) -> f32 { return fract(sin(dot(floor(d * view.focal), vec3f(12.9898, 78.233, 37.719))) * 43758.547); }
// All of it on a ray, the nearest first; to `end`, km. eye: from the ball's middle, km.
fn fume_gather(b: Ball, eye: vec3f, d: vec3f, end: f32) {
  fume_hits = 0u;
  let from_ = (eye + b.dir * b.dist) * 1000.0; let last = min(end * 1000.0, 1e9);
  for (var i = 0u; i < fume_count() && fume_hits < FUME_HITS; i++) {
    let F = fume_at(i); let mid = fume_v(400u + 4u * i); let to = mid - from_; let along = dot(to, d);
    if (along < -F.reach || dot(to, to) - along * along > F.reach * F.reach || along - F.reach > last) { continue; }
    let off = from_ - F.at; let o = vec3f(dot(off, F.x), dot(off, F.y), dot(off, F.z)); let w = vec3f(dot(d, F.x), dot(d, F.y), dot(d, F.z));
    // Suns and sky at its middle: it is small beside the air.
    var S: FumeSuns; let place = mid / 1000.0 - b.dir * b.dist; let up = normalize(place); let h = max(length(place) - b.radius, 0.0); let dip = b.radius / (b.radius + h); let here = BodyPoint(b.id, up, -sqrt(max(1.0 - dip * dip, 0.0)), h);
    S.count = min(view.sources, 4u);
    for (var k = 0u; k < S.count; k++) { let l = light_at(here, k); let rise = dot(up, l.dir); S.beams[k] = l.light * air_beam(h, rise, b.radius); S.sky += (l.soft * air_sky(h, rise) * exp(-h / max(air.scale, 1e-3)) + b.albedo * S.beams[k] * max(rise, 0.0) * 0.5) / 3.14159265; S.ways[k] = vec3f(dot(l.dir, F.x), dot(l.dir, F.y), dot(l.dir, F.z)); }
    let angle = 1.0 / view.focal; let dice = fume_dice(d); var one: FumeHit;
    switch (F.sort) { case 4u: { one = fume_jet(F.data, o, w, last, angle, dice, S); } case 5u: { one = fume_smoke(F.data, o, w, last, angle, dice, S); } case 6u: { one = fume_entry(F.data, o, w, last, angle, dice); } default: { one = fume_torch(F.data, o, w, last, dice); } }
    if (one.near < 0.0) { continue; }
    one.light *= F.there; one.left = mix(vec3f(1.0), one.left, F.there); one.near /= 1000.0;
    var k = fume_hits; fume_hits++;
    while (k > 0u && fume_list[k - 1u].near > one.near) { fume_list[k] = fume_list[k - 1u]; k--; }
    fume_list[k] = one;
  }
}
// The air on a ray with fire and smoke in it: before each, it, and what lies behind.
fn air_on(b: Ball, eye: vec3f, d: vec3f, start: f32, end: f32) -> Haze {
  if (fume_count() == 0u || air.body != b.id) { return air_bare(b, eye, d, start, end); }
  fume_gather(b, eye, d, end);
  var o = Haze(vec3f(0.0), vec3f(1.0), vec3f(1.0)); var from_ = start;
  for (var i = 0u; i <= fume_hits; i++) {
    let last = i == fume_hits; let to = select(clamp(fume_list[min(i, FUME_HITS - 1u)].near, from_, end), end, last);
    if (to > from_) { let a = air_bare(b, eye, d, from_, to); o.light += o.soft * a.light; o.soft *= a.soft; o.sharp *= a.sharp; }
    if (!last) { let f = fume_list[i]; o.light += o.soft * f.light; o.soft *= f.left; o.sharp *= f.left; }
    from_ = to;
  }
  return o;
}
